// US-42 Automatic flag for the administrator (FR-TGI-04, BR-08), decision D-133 (Maryam, 2026-11-30). A customer who
// reaches the settings row BR-08 number of no-shows (3) within its days (30) is flagged for the administrators, who are
// told; one open flag at a time, and a new flag only after a new no-show. The administrator takes no action, warns the
// customer (an in-app notification with an optional note) or suspends the account: the customer loses access and
// their open reservations are cancelled, card payments refunded in full. Vendor no-show flags (US-41) are not built,
// so the no-shows counted are those of FR-RES-13 (a hold that ran out, a late cancel). Runs against nowaste_test.
import { createApp } from '../src/api/app.js';
import { closePool } from '../src/data/db.js';
import { clock } from '../src/domain/clock.js';
import { createAccount, tokenFor } from './helpers/accounts.js';
import {
  deleteAllUsers,
  insertNoShow,
  readNotifications,
  readPayments,
  readReservationRow,
  readUserStatus,
  resetMockBank,
} from './helpers/database.js';
import { createDraft, createVendor, get, post, readyToPublish } from './helpers/listings.js';

const app = createApp();
const NOW = new Date('2026-11-20T10:00:00.000Z');
const realNow = clock.now;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 3_600_000);
const GOOD = { number: '40000000', expiry: '12/30', cvv: '123' };

interface Account {
  id: string;
  token: string;
}

let admin: Account;
let vendor: Account;
let consumer: Account & { email: string };
let listingId: string;

interface FlagView {
  id: string;
  userId: string;
  contact: string;
  noShows: number;
  status: string;
}

const openFlags = async () =>
  ((await get(app, '/admin/flags', admin.token)).body as { flags: FlagView[] }).flags;

const decide = (flagId: string, body: Record<string, unknown>) =>
  post(app, `/admin/flags/${flagId}/decide`, admin.token, body);

/** Missed pickups at the given days ago, then the same check the server runs after every missed pickup. */
async function missed(...days: number[]): Promise<void> {
  for (const d of days) await insertNoShow(listingId, consumer.id, daysAgo(d));
  // GET /reservations runs releaseExpiredHolds, which flags unreliable customers.
  await get(app, '/reservations?scope=active', consumer.token);
}

beforeEach(async () => {
  clock.now = () => NOW;
  await deleteAllUsers();
  await resetMockBank();
  const adminAccount = await createAccount(app, 'admin');
  admin = { id: adminAccount.id, token: await tokenFor(app, adminAccount.email) };
  vendor = await createVendor(app);
  const account = await createAccount(app, 'consumer');
  consumer = { id: account.id, email: account.email, token: await tokenFor(app, account.email) };
  listingId = await createDraft(app, vendor.token, iso);
  await readyToPublish(app, vendor.token, listingId);
  await post(app, `/listings/${listingId}/publish`, vendor.token);
});

afterEach(() => {
  clock.now = realNow;
});

afterAll(async () => {
  await deleteAllUsers();
  await resetMockBank();
  await closePool();
});

describe('FR-TGI-04 a customer with 3 no-shows in 30 days is flagged for the administrator', () => {
  test('FR-TGI-04 the third no-show within 30 days flags the customer and tells the administrators', async () => {
    await missed(20, 10, 1);

    const flags = await openFlags();

    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({
      userId: consumer.id,
      contact: consumer.email,
      noShows: 3,
      status: 'Open',
    });
    expect((await readNotifications(admin.id))[0]).toMatchObject({
      kind: 'account_flagged',
      data: { userId: consumer.id, contact: consumer.email, noShows: '3' },
    });
  });

  test('FR-TGI-04 two no-shows, or a third older than 30 days, do not flag', async () => {
    await missed(40, 10, 1);

    expect(await openFlags()).toEqual([]);
  });

  test('FR-TGI-04 D-133 one open flag at a time; after a decision only a new no-show flags again', async () => {
    await missed(20, 10, 1);
    await missed();
    expect(await openFlags()).toHaveLength(1);
    const [flag] = await openFlags();
    await decide(flag?.id ?? '', { action: 'no_action' });

    await missed();
    expect(await openFlags()).toEqual([]);
    await missed(0);
    const again = await openFlags();

    expect(again).toHaveLength(1);
    expect(again[0]?.noShows).toBe(4);
  });

  test('FR-TGI-04 a hold that runs out is the third no-show and flags the customer', async () => {
    await insertNoShow(listingId, consumer.id, daysAgo(5));
    await insertNoShow(listingId, consumer.id, daysAgo(2));
    clock.now = () => at(10);
    const reserved = await post(app, '/reservations', consumer.token, {
      listingId,
      method: 'no-card',
      slotStart: at(10).toISOString(),
    });
    expect(reserved.status).toBe(201);

    clock.now = () => at(10 + 60);
    await get(app, '/reservations?scope=active', consumer.token);

    expect(await openFlags()).toMatchObject([{ userId: consumer.id, noShows: 3 }]);
  });
});

describe('FR-TGI-04 D-133 the administrator reviews a flagged customer', () => {
  test('FR-TGI-04 D-133 no action closes the flag and the customer is not told', async () => {
    await missed(20, 10, 1);
    const [flag] = await openFlags();

    const response = await decide(flag?.id ?? '', { action: 'no_action' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'No action' });
    expect((await readNotifications(consumer.id)).map((n) => n.kind)).not.toContain('account_warned');
  });

  test('FR-TGI-04 D-133 a warning reaches the customer with the note', async () => {
    await missed(20, 10, 1);
    const [flag] = await openFlags();

    await decide(flag?.id ?? '', { action: 'warn', note: 'Please cancel if you cannot come' });

    expect((await readNotifications(consumer.id))[0]).toMatchObject({
      kind: 'account_warned',
      data: { about: 'no_shows', note: 'Please cancel if you cannot come' },
    });
    expect(await readUserStatus(consumer.id)).toBe('Active');
  });

  test('FR-TGI-04 E-ACC-06 D-133 suspending the customer revokes access and cancels their bags with a full refund', async () => {
    await missed(20, 10, 1);
    clock.now = () => at(30);
    const card = await post(app, '/mock-bank/tokens', consumer.token, GOOD);
    const reserved = await post(app, '/reservations', consumer.token, {
      listingId,
      method: 'card',
      paymentToken: (card.body as { token: string }).token,
    });
    const reservationId = (reserved.body as { id: string }).id;
    const [flag] = await openFlags();

    const response = await decide(flag?.id ?? '', { action: 'suspend' });

    expect(response.body).toMatchObject({ status: 'Suspended' });
    expect(await readUserStatus(consumer.id)).toBe('Suspended');
    // The old session ended (401); logging in again gives 403 E-ACC-06.
    expect((await get(app, '/reservations?scope=active', consumer.token)).status).toBe(401);
    const again = await get(app, '/reservations?scope=active', await tokenFor(app, consumer.email));
    expect(again.status).toBe(403);
    expect(again.body).toEqual({ error: 'E-ACC-06' });
    expect((await readReservationRow(reservationId))?.status).toBe('Cancelled');
    expect((await readPayments(reservationId))[0]?.status).toBe('Refunded');
  });

  test('E-ACC-06 FR-TGI-04 a customer suspended from a no-show flag can read why: the missed pickups, the days and the note', async () => {
    await missed(20, 10, 1);
    const [flag] = await openFlags();
    await decide(flag?.id ?? '', { action: 'suspend', note: 'You missed three pickups this month' });

    const response = await get(app, '/auth/suspension', await tokenFor(app, consumer.email));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      since: NOW.toISOString(),
      note: 'You missed three pickups this month',
      cause: 'no_shows',
      noShows: 3,
      withinDays: 30,
    });
  });

  test('E-ACC-06 an account that is not suspended gets 404 not_suspended; without a login 401', async () => {
    const response = await get(app, '/auth/suspension', consumer.token);
    const anonymous = await get(app, '/auth/suspension', '');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'not_suspended' });
    expect(anonymous.status).toBe(401);
  });

  test('FR-TGI-04 D-133 a suspended customer can be reinstated from the accounts list', async () => {
    await missed(20, 10, 1);
    const [flag] = await openFlags();
    await decide(flag?.id ?? '', { action: 'suspend' });

    const listed = (await get(app, '/admin/accounts', admin.token)).body as { accounts: { id: string }[] };
    const response = await post(app, `/admin/accounts/${consumer.id}/reinstate`, admin.token);

    expect(listed.accounts.map((a) => a.id)).toContain(consumer.id);
    expect(response.body).toMatchObject({ status: 'Active' });
    expect((await get(app, '/reservations?scope=active', await tokenFor(app, consumer.email))).status).toBe(
      200,
    );
  });
});
