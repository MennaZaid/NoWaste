// US-48 Report a bad bag (FR-TGI-09, E-TGI-04) and US-49 Review bad-bag reports (FR-TGI-10), decision D-133 (Maryam,
// 2026-11-30). The customer reports a Completed bag once, within the settings row FR-TGI-09 hours of the handover
// (24): "Spoiled" or "Not as described", a required short reason (the D-29 300 characters) and an optional photo;
// the administrators are told. An administrator sees the open reports with the vendor, listing, reason and photo and
// takes no action, warns the vendor (an in-app notification with an optional note) or suspends the vendor (US-08).
// Runs against nowaste_test with a fixed clock.
import request from 'supertest';
import { createApp } from '../src/api/app.js';
import { closePool } from '../src/data/db.js';
import { clock } from '../src/domain/clock.js';
import { findUserById } from '../src/data/userRepository.js';
import { createAccount, tokenFor } from './helpers/accounts.js';
import {
  deleteAllUsers,
  insertReservationWithStatus,
  readNotifications,
  readSettingValue,
  readUserStatus,
  resetMockBank,
  setHandedOverAt,
  setSettingValue,
} from './helpers/database.js';
import { createDraft, createVendor, get, post, readyToPublish } from './helpers/listings.js';

const app = createApp();
const NOW = new Date('2026-11-01T10:00:00.000Z');
const realNow = clock.now;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();
// The smallest valid JPEG start, enough for the photo check.
const JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);

interface Account {
  id: string;
  token: string;
}

let admin: Account;
let vendor: Account;
let consumer: Account;
let savedReportRule: unknown;

async function newConsumer(): Promise<Account> {
  const account = await createAccount(app, 'consumer');
  return { id: account.id, token: await tokenFor(app, account.email) };
}

async function publishedOffer(): Promise<string> {
  const id = await createDraft(app, vendor.token, iso);
  await readyToPublish(app, vendor.token, id);
  const published = await post(app, `/listings/${id}/publish`, vendor.token);
  if (published.status !== 200) throw new Error(`publish failed: ${JSON.stringify(published.body)}`);
  return id;
}

/** A bag of `who` handed over at `handedOver` minutes; returns the reservation id. */
async function collectedBag(who: Account = consumer, handedOver = 0): Promise<string> {
  const id = await insertReservationWithStatus(await publishedOffer(), who.id, 'Completed');
  await setHandedOverAt(id, at(handedOver));
  return id;
}

const report = (who: Account, reservationId: string, body: Record<string, unknown>) =>
  post(app, `/reservations/${reservationId}/report`, who.token, body);

const SPOILED = { kind: 'Spoiled', reason: 'The bread smelled sour' };

async function uploadPhoto(who: Account): Promise<string> {
  const response = await request(app)
    .post('/reports/photo')
    .set('Authorization', `Bearer ${who.token}`)
    .set('Content-Type', 'image/jpeg')
    .send(JPEG);
  if (response.status !== 201) throw new Error(`photo failed: ${JSON.stringify(response.body)}`);
  return (response.body as { photoKey: string }).photoKey;
}

interface ReportView {
  id: string;
  kind: string;
  reason: string;
  status: string;
  hasPhoto: boolean;
  vendor: { id: string; shopName: string };
  listing: { id: string; nameEn: string | null };
}

const openReports = async () =>
  ((await get(app, '/admin/reports', admin.token)).body as { reports: ReportView[] }).reports;

const decide = (reportId: string, body: Record<string, unknown>) =>
  post(app, `/admin/reports/${reportId}/decide`, admin.token, body);

beforeAll(async () => {
  savedReportRule = await readSettingValue('FR-TGI-09');
});

beforeEach(async () => {
  clock.now = () => NOW;
  await deleteAllUsers();
  await resetMockBank();
  const adminAccount = await createAccount(app, 'admin');
  admin = { id: adminAccount.id, token: await tokenFor(app, adminAccount.email) };
  vendor = await createVendor(app);
  consumer = await newConsumer();
});

afterEach(async () => {
  clock.now = realNow;
  await setSettingValue('FR-TGI-09', savedReportRule);
});

afterAll(async () => {
  await deleteAllUsers();
  await resetMockBank();
  await closePool();
});

describe('FR-TGI-09 E-TGI-04 the customer reports a bad bag', () => {
  test('FR-TGI-09 a Completed bag is reported with its type, reason and photo; the administrators are told', async () => {
    const reservationId = await collectedBag();
    const photoKey = await uploadPhoto(consumer);

    const response = await report(consumer, reservationId, {
      ...SPOILED,
      reason: '  The bread smelled sour  ',
      photoKey,
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      kind: 'Spoiled',
      reason: 'The bread smelled sour',
      status: 'Open',
    });
    const reservation = await get(app, `/reservations/${reservationId}`, consumer.token);
    expect((reservation.body as { report: unknown }).report).toMatchObject({
      kind: 'Spoiled',
      status: 'Open',
    });
    expect((await readNotifications(admin.id))[0]).toMatchObject({
      kind: 'bad_bag_report',
      data: { shopName: 'Fatma Bakery' },
    });
  });

  test('FR-TGI-09 the photo is optional; "Not as described" is the other type', async () => {
    const response = await report(consumer, await collectedBag(), {
      kind: 'Not as described',
      reason: 'Only one small roll',
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ kind: 'Not as described', status: 'Open' });
  });

  test('E-TGI-04 a reservation that is not Completed cannot be reported', async () => {
    const reservationId = await insertReservationWithStatus(await publishedOffer(), consumer.id, 'Confirmed');

    const response = await report(consumer, reservationId, SPOILED);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: 'E-TGI-04', reason: 'not_completed' });
  });

  test('E-TGI-04 the same reservation cannot be reported a second time', async () => {
    const reservationId = await collectedBag();
    await report(consumer, reservationId, SPOILED);

    const again = await report(consumer, reservationId, { kind: 'Not as described', reason: 'Also small' });

    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'E-TGI-04', reason: 'already_reported' });
  });

  test('FR-TGI-09 D-133 a report is accepted up to 24 hours after the handover (settings row FR-TGI-09), not after', async () => {
    const reservationId = await collectedBag(consumer, 0);
    clock.now = () => at(24 * 60 + 1);

    const late = await report(consumer, reservationId, SPOILED);
    await setSettingValue('FR-TGI-09', { report_hours: 48 });
    const inTime = await report(consumer, reservationId, SPOILED);

    expect(late.status).toBe(409);
    expect(late.body).toEqual({ error: 'report_too_late', hours: 24 });
    expect(inTime.status).toBe(201);
  });

  test('FR-TGI-09 a type, a reason of up to 300 characters and an uploaded photo are required as said', async () => {
    const reservationId = await collectedBag();

    const noKind = await report(consumer, reservationId, { kind: 'Smelly', reason: 'x' });
    const noReason = await report(consumer, reservationId, { kind: 'Spoiled', reason: '   ' });
    const tooLong = await report(consumer, reservationId, { kind: 'Spoiled', reason: 'x'.repeat(301) });
    const strangePhoto = await report(consumer, reservationId, { ...SPOILED, photoKey: 'not-a-photo.jpg' });

    expect(noKind.body).toEqual({ error: 'invalid_input', fields: ['kind'] });
    expect(noReason.body).toEqual({ error: 'invalid_input', fields: ['reason'] });
    expect(tooLong.body).toEqual({ error: 'invalid_input', fields: ['reason'] });
    expect(strangePhoto.body).toEqual({ error: 'invalid_input', fields: ['photoKey'] });
    expect(noKind.status).toBe(400);
  });

  test('FR-TGI-09 another customer cannot report the reservation', async () => {
    const reservationId = await collectedBag();
    const other = await newConsumer();

    const response = await report(other, reservationId, SPOILED);

    expect(response.status).toBe(404);
  });
});

describe('FR-TGI-10 the administrator reviews the bad-bag reports', () => {
  test('FR-TGI-10 the open reports show the vendor, the listing, the type, the reason and the photo', async () => {
    const photoKey = await uploadPhoto(consumer);
    await report(consumer, await collectedBag(), { ...SPOILED, photoKey });

    const reports = await openReports();

    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      kind: 'Spoiled',
      reason: 'The bread smelled sour',
      status: 'Open',
      hasPhoto: true,
      vendor: { id: vendor.id, shopName: 'Fatma Bakery' },
      listing: { nameEn: 'Koshari' },
    });
    const photo = await request(app)
      .get(`/admin/reports/${reports[0]?.id ?? ''}/photo`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(photo.status).toBe(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');
  });

  test('FR-TGI-10 no action closes the report and the vendor is not told', async () => {
    await report(consumer, await collectedBag(), SPOILED);
    const [open] = await openReports();

    const response = await decide(open?.id ?? '', { action: 'no_action' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'No action' });
    expect(await openReports()).toEqual([]);
    expect(await readNotifications(vendor.id)).toEqual([]);
  });

  test('FR-TGI-10 D-133 a warning reaches the vendor as a notification with the note', async () => {
    await report(consumer, await collectedBag(), SPOILED);
    const [open] = await openReports();

    const response = await decide(open?.id ?? '', {
      action: 'warn',
      note: 'Please check bread before packing',
    });

    expect(response.body).toMatchObject({ status: 'Warned' });
    expect((await readNotifications(vendor.id))[0]).toMatchObject({
      kind: 'account_warned',
      data: { about: 'bad_bag', note: 'Please check bread before packing' },
    });
    expect(await readUserStatus(vendor.id)).toBe('Approved');
  });

  test('FR-TGI-10 FR-ACC-08 suspending from a report suspends the vendor', async () => {
    await report(consumer, await collectedBag(), SPOILED);
    const [open] = await openReports();

    const response = await decide(open?.id ?? '', { action: 'suspend', note: 'Third spoiled bag' });

    expect(response.body).toMatchObject({ status: 'Suspended' });
    expect(await readUserStatus(vendor.id)).toBe('Suspended');
  });

  test('E-ACC-06 FR-TGI-10 a vendor suspended from a bad-bag report can read why, with the note', async () => {
    await report(consumer, await collectedBag(), SPOILED);
    const [open] = await openReports();
    await decide(open?.id ?? '', { action: 'suspend', note: 'Third spoiled bag' });
    const email = (await findUserById(vendor.id))?.email ?? '';

    const response = await get(app, '/auth/suspension', await tokenFor(app, email));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ cause: 'bad_bag', note: 'Third spoiled bag', noShows: null });
  });

  test('FR-TGI-10 a report already decided cannot be decided again; an unknown action is refused', async () => {
    await report(consumer, await collectedBag(), SPOILED);
    const [open] = await openReports();
    const wrong = await decide(open?.id ?? '', { action: 'ban' });
    await decide(open?.id ?? '', { action: 'no_action' });

    const again = await decide(open?.id ?? '', { action: 'warn' });

    expect(wrong.status).toBe(400);
    expect(wrong.body).toEqual({ error: 'invalid_input', fields: ['action'] });
    expect(again.status).toBe(409);
    expect(again.body).toEqual({ error: 'not_allowed', status: 'No action' });
  });
});
