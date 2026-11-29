// US-40 Ratings and reviews (FR-TGI-01, FR-TGI-02), decision D-129 (Maryam, 2026-11-29). The consumer rates the
// vendor (not the product) 1 to 5 stars with an optional review, once for each Completed reservation; the vendor's
// average and its written reviews are shown on its offers; the map can keep only vendors rated at least N stars; the
// consumer is asked to rate when the bag is handed over (a notification); the vendor sees its own ratings.
// Runs against nowaste_test with a fixed clock.
import request from 'supertest';
import { createApp } from '../src/api/app.js';
import { closePool } from '../src/data/db.js';
import { clock } from '../src/domain/clock.js';
import { createAccount, tokenFor } from './helpers/accounts.js';
import {
  deleteAllUsers,
  insertReservationWithStatus,
  readPickupCode,
  resetMockBank,
} from './helpers/database.js';
import { SHOP, createDraft, createVendor, get, post, readyToPublish } from './helpers/listings.js';

const app = createApp();
const NOW = new Date('2026-11-01T10:00:00.000Z');
const realNow = clock.now;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();
// createDraft: 3 bags at 40 EGP, pickup from at(10) to at(130).
const GOOD = { number: '40000000', expiry: '12/30', cvv: '123' };

interface Account {
  id: string;
  token: string;
}

interface Summary {
  average: number | null;
  count: number;
  reviews: { stars: number; review: string; createdAt: string }[];
}

let vendor: Account;
let consumer: Account;

async function newConsumer(): Promise<Account> {
  const account = await createAccount(app, 'consumer');
  return { id: account.id, token: await tokenFor(app, account.email) };
}

async function publishedOffer(owner: Account = vendor): Promise<string> {
  const id = await createDraft(app, owner.token, iso);
  await readyToPublish(app, owner.token, id);
  const published = await post(app, `/listings/${id}/publish`, owner.token);
  if (published.status !== 200) throw new Error(`publish failed: ${JSON.stringify(published.body)}`);
  return id;
}

const rate = (who: Account, reservationId: string, body: Record<string, unknown>) =>
  post(app, `/reservations/${reservationId}/rating`, who.token, body);

/** A Completed reservation of `who` on a new offer of `owner`. */
async function completedBag(who: Account = consumer, owner: Account = vendor): Promise<string> {
  return insertReservationWithStatus(await publishedOffer(owner), who.id, 'Completed');
}

const nearby = async (query = '') =>
  (
    (
      await get(
        app,
        `/listings/nearby?latitude=${String(SHOP.latitude)}&longitude=${String(SHOP.longitude)}${query}`,
        consumer.token,
      )
    ).body as { offers: { id: string; vendorRating: { average: number; count: number } | null }[] }
  ).offers;

beforeEach(async () => {
  clock.now = () => NOW;
  await deleteAllUsers();
  await resetMockBank();
  vendor = await createVendor(app);
  consumer = await newConsumer();
});

afterEach(() => {
  clock.now = realNow;
});

afterAll(async () => {
  await deleteAllUsers();
  await resetMockBank();
  await closePool();
});

describe('FR-TGI-01 a consumer rates the vendor once for each Completed reservation', () => {
  test('FR-TGI-01 a Completed reservation is rated 1 to 5 stars with an optional review', async () => {
    const id = await completedBag();

    const response = await rate(consumer, id, { stars: 4, review: '  Lovely bread, friendly staff  ' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ stars: 4, review: 'Lovely bread, friendly staff' });
    const reservation = await get(app, `/reservations/${id}`, consumer.token);
    expect((reservation.body as { rating: unknown }).rating).toEqual({
      stars: 4,
      review: 'Lovely bread, friendly staff',
    });
  });

  test('FR-TGI-01 the review is optional; a blank review is saved as none', async () => {
    const id = await completedBag();

    const response = await rate(consumer, id, { stars: 5, review: '   ' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ stars: 5, review: null });
  });

  test('FR-TGI-01 a reservation not yet rated has no rating', async () => {
    const id = await completedBag();

    const reservation = await get(app, `/reservations/${id}`, consumer.token);

    expect((reservation.body as { rating: unknown }).rating).toBeNull();
  });

  test('FR-TGI-01 the same reservation cannot be rated a second time', async () => {
    const id = await completedBag();
    await rate(consumer, id, { stars: 4 });

    const again = await rate(consumer, id, { stars: 1 });

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'already_rated' });
    expect((await get(app, `/reservations/${id}`, consumer.token)).body).toMatchObject({ rating: { stars: 4 } });
  });

  test('FR-TGI-01 a reservation that is not Completed cannot be rated', async () => {
    const listingId = await publishedOffer();
    for (const status of ['Confirmed', 'Cancelled', 'No-show', 'Released']) {
      const id = await insertReservationWithStatus(listingId, consumer.id, status);

      const response = await rate(consumer, id, { stars: 3 });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({ error: 'not_completed' });
    }
  });

  test('FR-TGI-01 another consumer cannot rate the reservation', async () => {
    const id = await completedBag();
    const other = await newConsumer();

    const response = await rate(other, id, { stars: 1 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'not_found' });
  });

  test('FR-TGI-01 stars must be a whole number from 1 to 5', async () => {
    const id = await completedBag();
    for (const stars of [0, 6, 3.5, '4', null, undefined]) {
      const response = await rate(consumer, id, { stars });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: 'invalid_input', fields: ['stars'] });
    }
  });

  test('FR-TGI-01 a review longer than 300 characters is refused', async () => {
    const id = await completedBag();

    const tooLong = await rate(consumer, id, { stars: 4, review: 'a'.repeat(301) });
    const longest = await rate(consumer, id, { stars: 4, review: 'ب'.repeat(300) });

    expect(tooLong.status).toBe(400);
    expect(tooLong.body).toEqual({ error: 'invalid_input', fields: ['review'] });
    expect(longest.status).toBe(201);
  });

  test('FR-TGI-01 the consumer is asked to rate the vendor when the bag is handed over', async () => {
    const listingId = await publishedOffer();
    const card = await post(app, '/mock-bank/tokens', consumer.token, GOOD);
    const reserved = await post(app, '/reservations', consumer.token, {
      listingId,
      method: 'card',
      paymentToken: (card.body as { token: string }).token,
    });
    const reservationId = (reserved.body as { id: string }).id;
    clock.now = () => at(20);
    const code = (await readPickupCode(reservationId))?.code;

    const done = await post(app, `/listings/${listingId}/pickups/complete`, vendor.token, { code });

    expect(done.status).toBe(200);
    const notifications = (
      (await get(app, '/notifications', consumer.token)).body as {
        notifications: { kind: string; data: Record<string, string> }[];
      }
    ).notifications;
    expect(notifications[0]).toMatchObject({
      kind: 'rate_vendor',
      data: { reservationId, listingId, shopName: 'Fatma Bakery' },
    });
  });

  test('FR-TGI-01 only a consumer may rate', async () => {
    const id = await completedBag();

    const response = await request(app)
      .post(`/reservations/${id}/rating`)
      .set('Authorization', `Bearer ${vendor.token}`)
      .send({ stars: 5 });

    expect(response.status).toBe(403);
  });
});

describe('FR-TGI-02 the vendor average rating and reviews are shown on its listings', () => {
  test('FR-TGI-02 every offer of the vendor shows its average and number of ratings', async () => {
    for (const stars of [4, 4, 5]) await rate(consumer, await completedBag(), { stars });
    const open = await publishedOffer();

    const offers = await nearby();

    expect(offers.map((offer) => offer.id)).toContain(open);
    for (const offer of offers) expect(offer.vendorRating).toEqual({ average: 4.3, count: 3 });
    const page = await get(app, `/listings/nearby/${open}`, consumer.token);
    expect((page.body as { vendorRating: unknown }).vendorRating).toEqual({ average: 4.3, count: 3 });
  });

  test('FR-TGI-02 a vendor with no ratings yet has none', async () => {
    await publishedOffer();

    const offers = await nearby();

    expect(offers[0]?.vendorRating).toBeNull();
  });

  test('FR-TGI-02 the offer page lists the written reviews of the vendor, newest first, with no names', async () => {
    clock.now = () => at(0);
    await rate(consumer, await completedBag(), { stars: 3, review: 'Good value' });
    clock.now = () => at(1);
    await rate(consumer, await completedBag(), { stars: 5 });
    clock.now = () => at(2);
    await rate(consumer, await completedBag(), { stars: 4, review: 'كان لذيذ' });
    const open = await publishedOffer();

    const response = await get(app, `/listings/nearby/${open}/reviews`, consumer.token);

    expect(response.status).toBe(200);
    const body = response.body as Summary;
    expect(body).toMatchObject({ average: 4, count: 3 });
    expect(body.reviews.map((r) => [r.stars, r.review])).toEqual([
      [4, 'كان لذيذ'],
      [3, 'Good value'],
    ]);
    expect(JSON.stringify(body)).not.toContain(consumer.id);
  });

  test('FR-TGI-02 the reviews of an offer that cannot be bought are not found', async () => {
    const response = await get(app, '/listings/nearby/00000000-0000-0000-0000-000000000000/reviews', consumer.token);

    expect(response.status).toBe(404);
  });

  test('FR-TGI-02 the ratings of one vendor do not count for another', async () => {
    const other = await createVendor(app);
    await rate(consumer, await completedBag(consumer, other), { stars: 1 });
    await rate(consumer, await completedBag(), { stars: 5 });

    const offers = await nearby();

    expect(new Set(offers.map((offer) => offer.vendorRating?.average))).toEqual(new Set([1, 5]));
  });

  test('FR-TGI-02 D-129 the vendor rating filter keeps only vendors rated at least that many stars', async () => {
    const low = await createVendor(app);
    const unrated = await createVendor(app);
    await rate(consumer, await completedBag(consumer, low), { stars: 2 });
    await rate(consumer, await completedBag(), { stars: 5 });
    const good = await publishedOffer();
    const poor = await publishedOffer(low);
    const fresh = await publishedOffer(unrated);

    const all = (await nearby()).map((offer) => offer.id);
    const rated = (await nearby('&minRating=4')).map((offer) => offer.id);

    expect(all).toEqual(expect.arrayContaining([good, poor, fresh]));
    expect(rated).toContain(good);
    expect(rated).not.toContain(poor);
    expect(rated).not.toContain(fresh);
  });

  test('FR-TGI-02 D-129 a vendor rating filter outside 1 to 5 is refused', async () => {
    for (const minRating of ['0', '6', 'x']) {
      const response = await get(
        app,
        `/listings/nearby?latitude=${String(SHOP.latitude)}&longitude=${String(SHOP.longitude)}&minRating=${minRating}`,
        consumer.token,
      );

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ error: 'invalid_search', fields: ['minRating'] });
    }
  });

  test('FR-TGI-02 D-129 the vendor sees its own average and reviews', async () => {
    await rate(consumer, await completedBag(), { stars: 2, review: 'Bread was hard' });
    await rate(consumer, await completedBag(), { stars: 4 });

    const response = await get(app, '/vendors/me/ratings', vendor.token);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ average: 3, count: 2, reviews: [{ stars: 2, review: 'Bread was hard' }] });
  });

  test('FR-TGI-02 D-129 a vendor with no ratings sees none', async () => {
    const response = await get(app, '/vendors/me/ratings', vendor.token);

    expect(response.body).toEqual({ average: null, count: 0, reviews: [] });
  });
});
