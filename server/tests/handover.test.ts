// D-125 (Maryam with Menna, 2026-11-29, after the Sprint 3 phone test): clearer views of where the bags of a listing
// went, without changing what happens to them.
// (4) Customers see a consumer offer only while a bag can still reach them: bags left, an open reservation that could
//     free one, or a bag set aside from the waitlist (refines D-122). An offer whose bags all went to charity
//     (automatic, D-112) or Zakat (D-113), or whose customers all collected, is no longer shown.
// (1) The vendor's consumer listing names the Donations its bags went to; a Donation names the offer it came from.
// (2) The same rule tells the app when a consumer listing has nothing left for customers (Past).
// (3) A Donation carries its partner pickup, so My listings shows the charity, not customer reservations.
// D-126 (option A, Maryam with Menna): each Donation made from an offer also carries its charity, its pickup and the
// Zakat receipt status, so the offer's card tells how it ended; the charity's code works on the offer's page.
// Runs against nowaste_test with a fixed clock; the worker job is called directly.
import { closePool } from '../src/data/db.js';
import { createApp } from '../src/api/app.js';
import { clock } from '../src/domain/clock.js';
import { makeAutomaticCharityOffers } from '../src/services/partner-offer/autoCharityOfferService.js';
import { createAccount, tokenFor } from './helpers/accounts.js';
import {
  deleteAllUsers,
  insertCompletedReservation,
  insertOfferedWaitlistEntry,
  insertOpenReservation,
  resetMockBank,
  setBagsAvailable,
} from './helpers/database.js';
import {
  SHOP,
  createDraft,
  createPartnerAccount,
  createVendor,
  get,
  post,
  readyToPublish,
} from './helpers/listings.js';
import request from 'supertest';

const app = createApp();
const NOW = new Date('2026-11-01T10:00:00.000Z');
const realNow = clock.now;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();
// createDraft: 3 bags at 40 EGP, cooked meals, pickup from at(10) to at(130); BR-10 (60 min) is due at at(70).
const GOOD = { number: '40000000', expiry: '12/30', cvv: '123' };

interface SentEntry {
  donationListingId: string;
  bags: number;
  how: string;
  receiptNumber: string | null;
  zakatStatus: string | null;
  charityName: string | null;
  pickup: { organisationName: string; status: string; pickupTime: string } | null;
}

interface Handover {
  customersCanGetBag: boolean;
  sentToCharity: SentEntry[];
  madeFrom: { listingId: string; how: string; receiptNumber: string | null } | null;
  partnerPickup: { organisationName: string; status: string; pickupTime: string } | null;
}

let vendor: { id: string; token: string };
let consumer: { id: string; token: string };
let charity: { id: string; token: string };

async function publishedOffer(): Promise<string> {
  const id = await createDraft(app, vendor.token, iso);
  await readyToPublish(app, vendor.token, id);
  const published = await post(app, `/listings/${id}/publish`, vendor.token);
  if (published.status !== 200) throw new Error(`publish failed: ${JSON.stringify(published.body)}`);
  return id;
}

const nearbyIds = async () =>
  (
    (
      await get(
        app,
        `/listings/nearby?latitude=${String(SHOP.latitude)}&longitude=${String(SHOP.longitude)}`,
        consumer.token,
      )
    ).body as { offers: { id: string }[] }
  ).offers.map((offer) => offer.id);

const productPage = (id: string) => get(app, `/listings/nearby/${id}`, consumer.token);

const handoverOf = async (id: string) =>
  ((await get(app, `/listings/${id}`, vendor.token)).body as { handover: Handover }).handover;

const myListing = async (id: string) =>
  ((await get(app, '/listings', vendor.token)).body as { id: string; handover: Handover }[]).find(
    (listing) => listing.id === id,
  );

/** The automatic charity offer at the BR-10 time; returns the new Donation's id. */
async function sendUnsoldToCharity(): Promise<void> {
  await request(app)
    .patch('/vendors/me/auto-charity')
    .set('Authorization', `Bearer ${vendor.token}`)
    .send({ optIn: true });
  clock.now = () => at(70);
  if ((await makeAutomaticCharityOffers(at(70))) !== 1) throw new Error('no automatic offer made');
}

async function giveAsZakat(listingId: string, bags: number): Promise<{ receiptNumber: string }> {
  const card = await post(app, '/mock-bank/tokens', consumer.token, GOOD);
  const paymentToken = (card.body as { token: string }).token;
  const response = await post(app, `/listings/nearby/${listingId}/zakat`, consumer.token, {
    charityId: charity.id,
    bags,
    paymentToken,
  });
  if (response.status !== 201) throw new Error(`zakat failed: ${JSON.stringify(response.body)}`);
  return response.body as { receiptNumber: string };
}

beforeEach(async () => {
  clock.now = () => NOW;
  await deleteAllUsers();
  await resetMockBank();
  vendor = await createVendor(app, 'formal');
  const account = await createAccount(app, 'consumer');
  consumer = { id: account.id, token: await tokenFor(app, account.email) };
  charity = await createPartnerAccount(app, 'charity');
});

afterEach(() => {
  clock.now = realNow;
});

afterAll(async () => {
  await deleteAllUsers();
  await resetMockBank();
  await closePool();
});

describe('FR-RES-06 D-125 customers see an offer only while a bag can still reach them', () => {
  test('FR-RES-06 D-125 a sold-out offer with an open customer reservation is still shown, for the waitlist', async () => {
    const id = await publishedOffer();
    await setBagsAvailable(id, 0);
    await insertOpenReservation(id, consumer.id);

    expect(await nearbyIds()).toEqual([id]);
    expect((await productPage(id)).status).toBe(200);
    expect((await handoverOf(id)).customersCanGetBag).toBe(true);
  });

  test('FR-RES-06 D-125 a sold-out offer whose bag is set aside from the waitlist is still shown', async () => {
    const id = await publishedOffer();
    await setBagsAvailable(id, 0);
    await insertOfferedWaitlistEntry(id, consumer.id, at(20));

    expect(await nearbyIds()).toEqual([id]);
  });

  test('FR-RES-06 FR-RTE-11 D-125 an offer whose unsold bags all went to charity automatically is no longer shown', async () => {
    const id = await publishedOffer();
    await sendUnsoldToCharity();

    expect(await nearbyIds()).toEqual([]);
    expect((await productPage(id)).status).toBe(404);
    expect((await handoverOf(id)).customersCanGetBag).toBe(false);
  });

  test('FR-RES-06 FR-TGI-05 D-125 an offer whose bags were all given as Zakat is no longer shown', async () => {
    const id = await publishedOffer();
    await giveAsZakat(id, 3);

    expect(await nearbyIds()).toEqual([]);
    expect((await handoverOf(id)).customersCanGetBag).toBe(false);
  });

  test('FR-RES-06 D-125 an offer whose customers have all collected their bags is no longer shown', async () => {
    const id = await publishedOffer();
    for (let bag = 0; bag < 3; bag += 1) await insertCompletedReservation(id, consumer.id, 40);

    expect(await nearbyIds()).toEqual([]);
    expect((await handoverOf(id)).customersCanGetBag).toBe(false);
  });

  test('FR-RES-06 D-128 the waitlist of an offer whose bags all went to charity automatically cannot be joined', async () => {
    const id = await publishedOffer();
    await sendUnsoldToCharity();

    const joined = await post(app, `/listings/nearby/${id}/waitlist`, consumer.token);
    expect(joined.status).toBe(404);
  });

  test('FR-RES-06 D-128 the waitlist of an offer whose bags were all given as Zakat cannot be joined', async () => {
    const id = await publishedOffer();
    await giveAsZakat(id, 3);

    const joined = await post(app, `/listings/nearby/${id}/waitlist`, consumer.token);
    expect(joined.status).toBe(404);
  });

  test('FR-RES-06 D-128 the waitlist of a sold-out offer with an open customer reservation can still be joined', async () => {
    const id = await publishedOffer();
    await setBagsAvailable(id, 0);
    await insertOpenReservation(id, consumer.id);
    const other = await createAccount(app, 'consumer');

    const joined = await post(app, `/listings/nearby/${id}/waitlist`, await tokenFor(app, other.email));
    expect(joined.status).toBe(201);
  });

  test('FR-RES-06 D-125 with some bags given as Zakat, the rest stay on sale', async () => {
    const id = await publishedOffer();
    await giveAsZakat(id, 2);

    expect(await nearbyIds()).toEqual([id]);
    expect((await handoverOf(id)).customersCanGetBag).toBe(true);
  });
});

describe('FR-RTE-11 FR-TGI-05 D-125 the vendor sees where the bags went', () => {
  test('FR-RTE-11 D-125 the offer names the Donation its unsold bags went to, and the Donation names the offer', async () => {
    const id = await publishedOffer();
    await setBagsAvailable(id, 2); // one bag reserved by a customer earlier
    await insertOpenReservation(id, consumer.id);
    await sendUnsoldToCharity();

    const offer = await handoverOf(id);
    expect(offer.sentToCharity).toEqual([
      {
        donationListingId: expect.any(String) as unknown,
        bags: 2,
        how: 'automatic',
        receiptNumber: null,
        zakatStatus: null,
        charityName: null,
        pickup: null,
      },
    ]);
    expect(offer.madeFrom).toBeNull();
    // The customer's reservation can still free a bag, so customers still see the offer (sold out).
    expect(offer.customersCanGetBag).toBe(true);

    const donationId = offer.sentToCharity[0]?.donationListingId ?? '';
    const donation = await handoverOf(donationId);
    expect(donation).toMatchObject({
      customersCanGetBag: false,
      sentToCharity: [],
      madeFrom: { listingId: id, how: 'automatic', receiptNumber: null },
      partnerPickup: null,
    });
    // My listings carries the same.
    expect((await myListing(id))?.handover.sentToCharity).toHaveLength(1);
  });

  test('FR-TGI-05 D-125 bags given as Zakat name the Donation and the receipt, both ways', async () => {
    const id = await publishedOffer();
    const receipt = await giveAsZakat(id, 2);

    const offer = await handoverOf(id);
    expect(offer.sentToCharity).toEqual([
      {
        donationListingId: expect.any(String) as unknown,
        bags: 2,
        how: 'zakat',
        receiptNumber: receipt.receiptNumber,
        zakatStatus: 'Paid',
        charityName: 'Giza Food Bank',
        pickup: null,
      },
    ]);
    const donation = await handoverOf(offer.sentToCharity[0]?.donationListingId ?? '');
    expect(donation.madeFrom).toEqual({ listingId: id, how: 'zakat', receiptNumber: receipt.receiptNumber });
  });

  test('FR-RTE-10 D-125 a Donation in My listings carries its charity pickup: none, scheduled, then collected', async () => {
    const id = await publishedOffer();
    await sendUnsoldToCharity();
    const donationId = (await handoverOf(id)).sentToCharity[0]?.donationListingId ?? '';
    expect((await myListing(donationId))?.handover.partnerPickup).toBeNull();

    const accepted = await post(app, `/partner/offers/${donationId}/accept`, charity.token, {
      pickupTime: iso(80),
    });
    expect(accepted.status).toBe(201);
    expect((await myListing(donationId))?.handover.partnerPickup).toEqual({
      organisationName: 'Giza Food Bank',
      status: 'Accepted',
      pickupTime: iso(80),
    });

    clock.now = () => at(80);
    await post(app, `/listings/${donationId}/pickups/complete`, vendor.token, {
      code: (accepted.body as { pickupCode: string }).pickupCode,
    });
    expect((await myListing(donationId))?.handover.partnerPickup).toMatchObject({ status: 'Completed' });
  });

  test('FR-RES-09 D-125 an offer with bags left has nothing sent to charity and is open to customers', async () => {
    const id = await publishedOffer();

    expect(await handoverOf(id)).toEqual({
      customersCanGetBag: true,
      sentToCharity: [],
      madeFrom: null,
      partnerPickup: null,
    });
  });
});

describe('FR-RES-10 FR-TGI-06 D-126 the offer page tells how each Donation ended, and takes the charity code', () => {
  /** The charity accepts the Donation made from `offerId`; returns its pickup code. */
  async function charityAccepts(offerId: string): Promise<{ donationId: string; code: string }> {
    const donationId = (await handoverOf(offerId)).sentToCharity[0]?.donationListingId ?? '';
    const accepted = await post(app, `/partner/offers/${donationId}/accept`, charity.token, {
      pickupTime: iso(80),
    });
    if (accepted.status !== 201) throw new Error(`accept failed: ${JSON.stringify(accepted.body)}`);
    return { donationId, code: (accepted.body as { pickupCode: string }).pickupCode };
  }

  test('FR-RES-10 D-126 the charity code of an automatic Donation is checked and handed over on the offer page', async () => {
    const id = await publishedOffer();
    await sendUnsoldToCharity();
    const { donationId, code } = await charityAccepts(id);
    expect((await handoverOf(id)).sentToCharity[0]).toMatchObject({
      charityName: 'Giza Food Bank',
      pickup: { organisationName: 'Giza Food Bank', status: 'Accepted', pickupTime: iso(80) },
    });
    clock.now = () => at(80);

    const verified = await post(app, `/listings/${id}/pickups/verify`, vendor.token, { code });
    expect(verified.status).toBe(200);
    expect(verified.body).toMatchObject({ partnerPickup: { listingId: donationId, status: 'Accepted' } });

    const completed = await post(app, `/listings/${id}/pickups/complete`, vendor.token, { code });
    expect(completed.status).toBe(200);
    expect(completed.body).toMatchObject({ partnerPickup: { listingId: donationId, status: 'Completed' } });
    expect((await handoverOf(id)).sentToCharity[0]?.pickup).toMatchObject({ status: 'Completed' });
  });

  test('FR-TGI-06 D-126 the charity code of a Zakat Donation works on the offer page and the receipt is Delivered', async () => {
    const id = await publishedOffer();
    await giveAsZakat(id, 2);
    const { code } = await charityAccepts(id);
    clock.now = () => at(80);

    const completed = await post(app, `/listings/${id}/pickups/complete`, vendor.token, { code });

    expect(completed.status).toBe(200);
    expect((await handoverOf(id)).sentToCharity[0]).toMatchObject({
      zakatStatus: 'Delivered',
      pickup: { status: 'Completed' },
    });
  });

  test('E-RES-03 D-126 a code of another vendor Donation is still a wrong code on this offer', async () => {
    const id = await publishedOffer();
    const other = await createVendor(app, 'formal');
    const otherOffer = await createDraft(app, other.token, iso);
    await readyToPublish(app, other.token, otherOffer);
    await post(app, `/listings/${otherOffer}/publish`, other.token);
    await request(app)
      .patch('/vendors/me/auto-charity')
      .set('Authorization', `Bearer ${other.token}`)
      .send({ optIn: true });
    clock.now = () => at(70);
    await makeAutomaticCharityOffers(at(70));
    const donationId =
      ((await get(app, `/listings/${otherOffer}`, other.token)).body as { handover: Handover }).handover
        .sentToCharity[0]?.donationListingId ?? '';
    const accepted = await post(app, `/partner/offers/${donationId}/accept`, charity.token, {
      pickupTime: iso(80),
    });
    clock.now = () => at(80);

    const response = await post(app, `/listings/${id}/pickups/verify`, vendor.token, {
      code: (accepted.body as { pickupCode: string }).pickupCode,
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'E-RES-03', reason: 'wrong_code' });
  });
});
