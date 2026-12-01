// US-08 Suspend or remove accounts (FR-ACC-08, E-ACC-06), decision D-133 (Maryam, 2026-11-30). The administrator
// suspends or removes a vendor or partner that breaks the platform's policies: access is revoked (every session ends;
// a suspended account gets E-ACC-06, a removed one can no longer log in), the vendor's active listings are hidden,
// the open reservations on them are cancelled with card payments refunded in full and each customer told, Paid Zakat
// donations from them are refunded, a partner's accepted pickups are given up, and the owner is told. A suspension
// can be lifted (Reinstate; the hidden listings stay hidden); a removal is final. Runs against nowaste_test.
import request from 'supertest';
import { createApp } from '../src/api/app.js';
import { closePool } from '../src/data/db.js';
import { clock } from '../src/domain/clock.js';
import { createAccount, tokenFor, PASSWORD } from './helpers/accounts.js';
import {
  deleteAllUsers,
  insertPartnerPickup,
  readListingRow,
  readNotifications,
  readPartnerOffers,
  readPayments,
  readReservationRow,
  readUserStatus,
  resetMockBank,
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

const app = createApp();
const NOW = new Date('2026-11-01T10:00:00.000Z');
const realNow = clock.now;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();
const GOOD = { number: '40000000', expiry: '12/30', cvv: '123' };

interface Account {
  id: string;
  token: string;
}

let admin: Account;
let vendor: Account & { email: string };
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

async function payByCard(who: Account, listingId: string): Promise<string> {
  const card = await post(app, '/mock-bank/tokens', who.token, GOOD);
  const reserved = await post(app, '/reservations', who.token, {
    listingId,
    method: 'card',
    paymentToken: (card.body as { token: string }).token,
  });
  if (reserved.status !== 201) throw new Error(`reserve failed: ${JSON.stringify(reserved.body)}`);
  return (reserved.body as { id: string }).id;
}

const act = (
  action: 'suspend' | 'reinstate' | 'remove',
  userId: string,
  body: Record<string, unknown> = {},
) => post(app, `/admin/accounts/${userId}/${action}`, admin.token, body);

const nearbyIds = async (who: Account = consumer) =>
  (
    (
      await get(
        app,
        `/listings/nearby?latitude=${String(SHOP.latitude)}&longitude=${String(SHOP.longitude)}`,
        who.token,
      )
    ).body as { offers: { id: string }[] }
  ).offers.map((offer) => offer.id);

beforeEach(async () => {
  clock.now = () => NOW;
  await deleteAllUsers();
  await resetMockBank();
  const adminAccount = await createAccount(app, 'admin');
  admin = { id: adminAccount.id, token: await tokenFor(app, adminAccount.email) };
  const made = await createVendor(app);
  const email = (await get(app, '/users/me', made.token)).body as { email: string };
  vendor = { ...made, email: email.email };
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

describe('FR-ACC-08 E-ACC-06 the administrator suspends a vendor', () => {
  test('FR-ACC-08 E-ACC-06 a suspended vendor loses access and its offers are hidden from customers', async () => {
    const offer = await publishedOffer();
    expect(await nearbyIds()).toContain(offer);

    const response = await act('suspend', vendor.id, { note: 'Repeated bad bags' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: vendor.id, status: 'Suspended' });
    expect(await readUserStatus(vendor.id)).toBe('Suspended');
    const refused = await get(app, '/vendors/me', vendor.token);
    expect([401, 403]).toContain(refused.status);
    expect(await nearbyIds()).not.toContain(offer);
    expect((await readListingRow(offer))?.status).toBe('Cancelled');
  });

  test('FR-ACC-08 D-133 the open reservations are cancelled, a card payment refunded in full, and the customer told', async () => {
    const offer = await publishedOffer();
    clock.now = () => at(30);
    const reservationId = await payByCard(consumer, offer);

    await act('suspend', vendor.id);

    expect((await readReservationRow(reservationId))?.status).toBe('Cancelled');
    expect((await readPayments(reservationId))[0]?.status).toBe('Refunded');
    expect((await readNotifications(consumer.id)).find((n) => n.kind === 'reservation_cancelled')).toMatchObject({
      data: { reservationId, listingId: offer, shopName: 'Fatma Bakery' },
    });
  });

  test('FR-ACC-08 D-133 a Paid Zakat donation from the suspended vendor is refunded', async () => {
    const offer = await publishedOffer();
    const charity = await createPartnerAccount(app, 'charity', {
      latitude: SHOP.latitude,
      longitude: SHOP.longitude,
    });
    const card = await post(app, '/mock-bank/tokens', consumer.token, GOOD);
    const zakat = await post(app, `/listings/nearby/${offer}/zakat`, consumer.token, {
      charityId: charity.id,
      bags: 1,
      paymentToken: (card.body as { token: string }).token,
    });
    expect(zakat.status).toBe(201);

    await act('suspend', vendor.id);

    const receipt = await get(app, `/zakat/${(zakat.body as { id: string }).id}`, consumer.token);
    expect(receipt.body).toMatchObject({ status: 'Refunded' });
  });

  test("FR-ACC-08 D-133 the owner is told, with the administrator's note", async () => {
    await act('suspend', vendor.id, { note: 'Repeated bad bags' });

    expect((await readNotifications(vendor.id))[0]).toMatchObject({
      kind: 'account_suspended',
      data: { note: 'Repeated bad bags' },
    });
  });

  test('FR-ACC-08 D-133 a note longer than 300 characters is refused and nothing changes', async () => {
    const response = await act('suspend', vendor.id, { note: 'x'.repeat(301) });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'invalid_input', fields: ['note'] });
    expect(await readUserStatus(vendor.id)).toBe('Approved');
  });
});

describe('FR-ACC-08 D-133 reinstate and remove', () => {
  test('FR-ACC-08 D-133 a suspension can be lifted: the vendor works again, its hidden offers stay hidden', async () => {
    const offer = await publishedOffer();
    await act('suspend', vendor.id);

    const response = await act('reinstate', vendor.id);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'Approved' });
    const token = await tokenFor(app, vendor.email);
    expect((await get(app, '/vendors/me', token)).status).toBe(200);
    expect(await nearbyIds()).not.toContain(offer);
    expect((await readNotifications(vendor.id)).map((n) => n.kind)).toContain('account_reinstated');
  });

  test('FR-ACC-08 E-ACC-06 a removed vendor can no longer log in, and a removal cannot be undone', async () => {
    const response = await act('remove', vendor.id, { note: 'Fraud' });

    expect(response.status).toBe(200);
    expect(await readUserStatus(vendor.id)).toBe('Removed');
    const login = await request(app).post('/auth/login').send({ email: vendor.email, password: PASSWORD });
    expect(login.status).toBe(401);
    expect((await get(app, '/vendors/me', vendor.token)).status).toBe(401);
    const again = await act('reinstate', vendor.id);
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'not_allowed', status: 'Removed' });
  });

  test('FR-ACC-08 D-133 an account that is not suspended cannot be reinstated, and an unknown one is not found', async () => {
    const notSuspended = await act('reinstate', vendor.id);
    const unknown = await act('suspend', '00000000-0000-0000-0000-000000000000');

    expect(notSuspended.status).toBe(409);
    expect(notSuspended.body).toEqual({ error: 'not_allowed', status: 'Approved' });
    expect(unknown.status).toBe(404);
  });

  test('FR-ACC-08 D-133 only vendors and partners are suspended or removed from the accounts list', async () => {
    const otherAdmin = await createAccount(app, 'admin');

    const customer = await act('suspend', consumer.id);
    const anAdmin = await act('remove', otherAdmin.id);

    expect(customer.status).toBe(409);
    expect(anAdmin.status).toBe(404);
  });
});

describe('FR-ACC-08 D-133 partners and the accounts list', () => {
  test('FR-ACC-08 D-133 a suspended charity gives up its accepted pickups; the food is offered again', async () => {
    const charity = await createPartnerAccount(app, 'charity');
    const listing = await publishedOffer();
    await insertPartnerPickup(listing, charity.id, 'Donation', 'Accepted');

    await act('suspend', charity.id);

    expect(await readPartnerOffers(listing)).toEqual([{ partnerId: charity.id, status: 'Cancelled' }]);
    expect((await readListingRow(listing))?.status).toBe('Active');
  });

  test('FR-ACC-08 D-133 the accounts list shows approved and suspended vendors and partners, suspended first', async () => {
    const charity = await createPartnerAccount(app, 'charity');
    await act('suspend', charity.id);

    const response = await get(app, '/admin/accounts', admin.token);

    expect(response.status).toBe(200);
    const accounts = (
      response.body as { accounts: { id: string; role: string; status: string; name: string }[] }
    ).accounts;
    expect(accounts.map((a) => [a.id, a.status])).toEqual([
      [charity.id, 'Suspended'],
      [vendor.id, 'Approved'],
    ]);
    expect(accounts[1]).toMatchObject({ role: 'vendor', name: 'Fatma Bakery' });
  });
});
