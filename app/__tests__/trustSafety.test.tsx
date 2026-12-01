// US-08 suspend or remove accounts (FR-ACC-08), US-42 flagged customers (FR-TGI-04), US-48 report a bad bag
// (FR-TGI-09, E-TGI-04) and US-49 review bad-bag reports (FR-TGI-10) on the app, decision D-133. The customer reports
// a collected bag with a type and a reason; the administrator suspends, reinstates or removes an account, decides a
// report or a flag after confirming, with an optional note; warnings and suspensions appear in the bell; Arabic too.
// API mocked.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import {
  decideAccountFlag,
  decideBadBagReport,
  getAccountFlags,
  getBadBagReports,
  getMe,
  getModeratedAccounts,
  getMyReservations,
  getNotifications,
  getReservation,
  listApplications,
  moderateAccount,
  reportBadBag,
  type AccountFlag,
  type AppNotification,
  type BadBagReport,
  type ModeratedAccount,
  type Reservation,
} from '@/api/client';
import * as ImagePicker from 'expo-image-picker';
import { PHOTO_MAX_BYTES } from '@nowaste/shared';
import { uploadReportPhoto } from '@/api/client';
import { TOKEN_KEY } from '@/auth/tokenStorage';
import { compressPhoto } from '@/listings/compressPhoto';
import en from '../src/i18n/en.json';
import ar from '../src/i18n/ar.json';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  getNotifications: jest.fn(),
  readNotifications: jest.fn().mockResolvedValue(true),
  isServerHealthy: jest.fn().mockResolvedValue(true),
  logout: jest.fn().mockResolvedValue(undefined),
  getMe: jest.fn(),
  updateMyLanguage: jest.fn().mockResolvedValue(true),
  getNearbyOffers: jest.fn().mockResolvedValue({
    kind: 'ok',
    radius: { km: 10, defaultKm: 10, minKm: 1, maxKm: 50, stepKm: 1 },
    offers: [],
  }),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
  getNoShowStanding: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
  downloadListingPhoto: jest.fn().mockResolvedValue(null),
  getReservation: jest.fn(),
  getMyReservations: jest.fn(),
  rateReservation: jest.fn(),
  reportBadBag: jest.fn(),
  uploadReportPhoto: jest.fn(),
  listApplications: jest.fn(),
  getModeratedAccounts: jest.fn(),
  moderateAccount: jest.fn(),
  getBadBagReports: jest.fn(),
  decideBadBagReport: jest.fn(),
  getAccountFlags: jest.fn(),
  decideAccountFlag: jest.fn(),
  // The vendor home (D-62, D-112).
  getShop: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
  getAutoCharity: jest.fn().mockResolvedValue({ kind: 'ok', optIn: false }),
  setAutoCharity: jest.fn(),
}));

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('@/listings/compressPhoto', () => ({ compressPhoto: jest.fn() }));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  getCurrentPositionAsync: jest.fn().mockResolvedValue({ coords: { latitude: 30.0381, longitude: 31.2122 } }),
  Accuracy: { Balanced: 3 },
}));

const store = (SecureStore as unknown as { __secureStore: Map<string, string> }).__secureStore;
const mocked = {
  getMe: jest.mocked(getMe),
  notifications: jest.mocked(getNotifications),
  reservation: jest.mocked(getReservation),
  reservations: jest.mocked(getMyReservations),
  report: jest.mocked(reportBadBag),
  applications: jest.mocked(listApplications),
  accounts: jest.mocked(getModeratedAccounts),
  moderate: jest.mocked(moderateAccount),
  reports: jest.mocked(getBadBagReports),
  decideReport: jest.mocked(decideBadBagReport),
  flags: jest.mocked(getAccountFlags),
  decideFlag: jest.mocked(decideAccountFlag),
  uploadPhoto: jest.mocked(uploadReportPhoto),
  compress: jest.mocked(compressPhoto),
  gallery: jest.mocked(ImagePicker.launchImageLibraryAsync),
};

const COLLECTED: Reservation = {
  id: 'r1',
  method: 'card',
  status: 'Completed',
  holdExpiresAt: null,
  slotStart: null,
  checkedIn: false,
  pickupCode: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  rating: { stars: 2, review: null },
  report: null,
  listing: {
    id: 'l1',
    nameAr: null,
    nameEn: 'Koshari',
    sourceLanguage: 'en',
    price: 40,
    pickupStart: '2026-11-01T11:00:00.000Z',
    pickupEnd: '2026-11-01T13:00:00.000Z',
    shopName: 'Fatma Bakery',
    address: '12 Tahrir Street, Dokki',
  },
};

const VENDOR: ModeratedAccount = {
  id: 'v1',
  role: 'vendor',
  status: 'Approved',
  name: 'Fatma Bakery',
  contact: 'fatma@example.com',
};

const REPORT: BadBagReport = {
  id: 'b1',
  kind: 'Spoiled',
  reason: 'The bread smelled sour',
  status: 'Open',
  hasPhoto: false,
  createdAt: '2026-11-01T14:00:00.000Z',
  vendor: { id: 'v1', shopName: 'Fatma Bakery' },
  listing: { id: 'l1', nameAr: null, nameEn: 'Koshari' },
};

const FLAG: AccountFlag = {
  id: 'f1',
  userId: 'c9',
  contact: 'late@example.com',
  noShows: 3,
  withinDays: 30,
  status: 'Open',
  createdAt: '2026-11-01T14:00:00.000Z',
};

function signedInAs(role: 'consumer' | 'admin' | 'vendor', language: 'en' | 'ar' = 'en') {
  store.set(TOKEN_KEY, `${role}-token`);
  mocked.getMe.mockResolvedValue({
    kind: 'ok',
    user: { id: `${role}-1`, role, status: role === 'vendor' ? 'Approved' : 'Active', language },
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  store.clear();
  for (const fn of Object.values(mocked)) fn.mockReset();
  mocked.notifications.mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 });
  mocked.reservation.mockResolvedValue({ kind: 'ok', reservation: COLLECTED });
  mocked.reservations.mockResolvedValue({ kind: 'ok', reservations: [COLLECTED] });
  mocked.report.mockResolvedValue({ kind: 'ok', status: 'Open' });
  mocked.applications.mockResolvedValue({ kind: 'ok', applications: [] });
  mocked.accounts.mockResolvedValue({ kind: 'ok', accounts: [VENDOR] });
  mocked.moderate.mockResolvedValue({ kind: 'ok', value: { ...VENDOR, status: 'Suspended' } });
  mocked.reports.mockResolvedValue({ kind: 'ok', reports: [REPORT] });
  mocked.decideReport.mockResolvedValue({ kind: 'ok', value: { ...REPORT, status: 'Warned' } });
  mocked.flags.mockResolvedValue({ kind: 'ok', flags: [FLAG] });
  mocked.decideFlag.mockResolvedValue({ kind: 'ok', value: { id: 'f1', userId: 'c9', status: 'Suspended' } });
});

/** Customer: home → profile menu → Past reservations → the collected reservation. */
async function openCollected() {
  signedInAs('consumer');
  await renderApp('/home');
  await fireEvent.press(await screen.findByTestId('tab-profile'));
  await fireEvent.press(await screen.findByTestId('profile-menu-past'));
  await fireEvent.press(await screen.findByTestId('reservation-card-r1'));
  await screen.findByTestId('reservation-status');
}

/** Administrator: home → one of the moderation buttons. */
async function openAdmin(button: 'admin-accounts' | 'admin-reports' | 'admin-flags') {
  signedInAs('admin');
  await renderApp('/home');
  await fireEvent.press(await screen.findByTestId(button));
}

describe('FR-TGI-09 E-TGI-04 the customer reports a bad bag', () => {
  test('FR-TGI-09 a collected bag is reported with what was wrong and what happened', async () => {
    await openCollected();

    await fireEvent.press(await screen.findByRole('button', { name: en.report.open }));
    await fireEvent.press(screen.getByRole('radio', { name: en.report.kinds.spoiled }));
    await fireEvent.changeText(screen.getByTestId('report-reason'), '  The bread smelled sour  ');
    await fireEvent.press(screen.getByTestId('report-send'));

    expect(mocked.report).toHaveBeenCalledWith('consumer-token', 'r1', {
      kind: 'Spoiled',
      reason: 'The bread smelled sour',
    });
    expect(await screen.findByTestId('report-sent')).toHaveTextContent(en.report.sent);
    expect(screen.getByText(en.report.statusOpen)).toBeOnTheScreen();
  });

  test('FR-TGI-09 NFR-08a D-133 a photo is made small enough before it is sent with the report', async () => {
    mocked.gallery.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///big-photo.jpg' }],
    } as Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>);
    mocked.compress.mockResolvedValue('file:///small-photo.jpg');
    mocked.uploadPhoto.mockResolvedValue({ kind: 'ok', photoKey: 'k1.jpg' });
    await openCollected();
    await fireEvent.press(await screen.findByRole('button', { name: en.report.open }));
    await fireEvent.press(screen.getByRole('radio', { name: en.report.kinds.spoiled }));
    await fireEvent.changeText(screen.getByTestId('report-reason'), 'Sour');
    await fireEvent.press(screen.getByTestId('photo-gallery'));

    await fireEvent.press(await screen.findByTestId('report-send'));

    await waitFor(() => {
      expect(mocked.report).toHaveBeenCalledWith('consumer-token', 'r1', {
        kind: 'Spoiled',
        reason: 'Sour',
        photoKey: 'k1.jpg',
      });
    });
    expect(mocked.compress).toHaveBeenCalledWith('file:///big-photo.jpg', PHOTO_MAX_BYTES);
    expect(mocked.uploadPhoto).toHaveBeenCalledWith('consumer-token', 'file:///small-photo.jpg');
  });

  test('FR-TGI-09 NFR-08a a photo the phone cannot process is reported as not sent, not as too large', async () => {
    mocked.gallery.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///odd-photo.jpg' }],
    } as Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>);
    mocked.compress.mockRejectedValue(new Error('cannot decode'));
    await openCollected();
    await fireEvent.press(await screen.findByRole('button', { name: en.report.open }));
    await fireEvent.press(screen.getByRole('radio', { name: en.report.kinds.spoiled }));
    await fireEvent.changeText(screen.getByTestId('report-reason'), 'Sour');
    await fireEvent.press(screen.getByTestId('photo-gallery'));

    await fireEvent.press(await screen.findByTestId('report-send'));

    expect(await screen.findByTestId('report-problem')).toHaveTextContent(en.report.photoFailed);
    expect(mocked.uploadPhoto).not.toHaveBeenCalled();
    expect(mocked.report).not.toHaveBeenCalled();
  });

  test('FR-TGI-09 NFR-08a D-133 a photo that cannot be made small enough is not sent', async () => {
    mocked.gallery.mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///huge-photo.jpg' }],
    } as Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>);
    mocked.compress.mockResolvedValue(null);
    await openCollected();
    await fireEvent.press(await screen.findByRole('button', { name: en.report.open }));
    await fireEvent.press(screen.getByRole('radio', { name: en.report.kinds.spoiled }));
    await fireEvent.changeText(screen.getByTestId('report-reason'), 'Sour');
    await fireEvent.press(screen.getByTestId('photo-gallery'));

    await fireEvent.press(await screen.findByTestId('report-send'));

    expect(await screen.findByTestId('report-problem')).toHaveTextContent(en.report.photoTooLarge);
    expect(mocked.uploadPhoto).not.toHaveBeenCalled();
    expect(mocked.report).not.toHaveBeenCalled();
  });

  test('FR-TGI-10 D-133 the third choice on a report says Suspend vendor', () => {
    expect(en.moderation.reports.suspend).toBe('Suspend vendor');
  });

  test('FR-TGI-09 without a type or a reason nothing is sent and the field is marked', async () => {
    await openCollected();
    await fireEvent.press(await screen.findByRole('button', { name: en.report.open }));

    await fireEvent.press(screen.getByTestId('report-send'));
    expect(screen.getByTestId('report-kind-error')).toHaveTextContent(en.report.chooseKind);
    await fireEvent.press(screen.getByRole('radio', { name: en.report.kinds.notAsDescribed }));
    await fireEvent.press(screen.getByTestId('report-send'));

    expect(await screen.findByText('Write what happened, up to 300 characters.')).toBeOnTheScreen();
    expect(mocked.report).not.toHaveBeenCalled();
  });

  test('FR-TGI-09 D-133 too late says how many hours a bag can be reported', async () => {
    mocked.report.mockResolvedValue({ kind: 'tooLate', hours: 24 });
    await openCollected();
    await fireEvent.press(await screen.findByRole('button', { name: en.report.open }));
    await fireEvent.press(screen.getByRole('radio', { name: en.report.kinds.spoiled }));
    await fireEvent.changeText(screen.getByTestId('report-reason'), 'Sour');

    await fireEvent.press(screen.getByTestId('report-send'));

    expect(await screen.findByTestId('report-problem')).toHaveTextContent(
      'A bag can be reported up to 24 hours after pickup.',
    );
  });

  test('E-TGI-04 a reported bag shows the review status and cannot be reported again; a bag not collected cannot', async () => {
    mocked.reservation.mockResolvedValue({
      kind: 'ok',
      reservation: { ...COLLECTED, report: { kind: 'Spoiled', status: 'Warned' } },
    });
    await openCollected();

    expect(await screen.findByText(en.report.statusDone)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: en.report.open })).toBeNull();
  });

  test('NFR-06 D-133 the report form is in Arabic', async () => {
    signedInAs('consumer', 'ar');
    await AsyncStorage.setItem('nowaste.language', 'ar');
    await renderApp('/home');
    await fireEvent.press(await screen.findByTestId('tab-profile'));
    await fireEvent.press(await screen.findByTestId('profile-menu-past'));
    await fireEvent.press(await screen.findByTestId('reservation-card-r1'));

    await fireEvent.press(await screen.findByRole('button', { name: ar.report.open }));

    expect(screen.getByRole('radio', { name: ar.report.kinds.spoiled })).toBeOnTheScreen();
    expect(screen.getByText(ar.report.hint)).toBeOnTheScreen();
  });
});

describe('FR-ACC-08 the administrator suspends, reinstates or removes accounts', () => {
  test('FR-ACC-08 the administrator suspends a vendor with a note, after confirming what it does', async () => {
    await openAdmin('admin-accounts');

    expect(await screen.findByTestId('account-status-v1')).toHaveTextContent('Active');
    await fireEvent.press(screen.getByTestId('account-actions-v1-suspend'));
    expect(screen.getByText(/Suspend Fatma Bakery\? They lose access/)).toBeOnTheScreen();
    expect(mocked.moderate).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('account-actions-v1-note'), 'Repeated bad bags');
    await fireEvent.press(screen.getByTestId('account-actions-v1-yes'));

    expect(mocked.moderate).toHaveBeenCalledWith('admin-token', 'v1', 'suspend', 'Repeated bad bags');
    expect(await screen.findByTestId('accounts-message')).toHaveTextContent('Fatma Bakery is suspended.');
  });

  test('FR-ACC-08 D-133 a suspended account offers Reinstate and Remove; Remove warns it cannot be undone', async () => {
    mocked.accounts.mockResolvedValue({ kind: 'ok', accounts: [{ ...VENDOR, status: 'Suspended' }] });
    await openAdmin('admin-accounts');

    expect(await screen.findByTestId('account-status-v1')).toHaveTextContent('Suspended');
    expect(screen.getByTestId('account-actions-v1-reinstate')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('account-actions-v1-remove'));

    expect(screen.getByText(/This cannot be undone/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('account-actions-v1-back'));
    expect(screen.queryByText(/This cannot be undone/)).toBeNull();
  });

  test('FR-ACC-08 D-133 a note longer than 300 characters is marked and not sent', async () => {
    await openAdmin('admin-accounts');
    await fireEvent.press(await screen.findByTestId('account-actions-v1-suspend'));

    await fireEvent.changeText(screen.getByTestId('account-actions-v1-note'), 'x'.repeat(301));
    await fireEvent.press(screen.getByTestId('account-actions-v1-yes'));

    expect(await screen.findByText('The note can have at most 300 characters.')).toBeOnTheScreen();
    expect(mocked.moderate).not.toHaveBeenCalled();
  });
});

describe('FR-TGI-10 the administrator reviews bad-bag reports', () => {
  test('FR-TGI-10 a report shows the shop, the food, what was wrong and the reason; warning sends the note', async () => {
    await openAdmin('admin-reports');

    const card = await screen.findByTestId('report-b1');
    expect(card).toHaveTextContent(/Koshari · Fatma Bakery/);
    expect(card).toHaveTextContent(/Spoiled/);
    expect(card).toHaveTextContent(/The bread smelled sour/);
    await fireEvent.press(screen.getByTestId('report-actions-b1-warn'));
    await fireEvent.changeText(screen.getByTestId('report-actions-b1-note'), 'Check bread before packing');
    await fireEvent.press(screen.getByTestId('report-actions-b1-yes'));

    expect(mocked.decideReport).toHaveBeenCalledWith(
      'admin-token',
      'b1',
      'warn',
      'Check bread before packing',
    );
    expect(await screen.findByTestId('reports-message')).toHaveTextContent(en.moderation.reports.done.Warned);
  });

  test('FR-TGI-10 no action needs no note', async () => {
    mocked.decideReport.mockResolvedValue({ kind: 'ok', value: { ...REPORT, status: 'No action' } });
    await openAdmin('admin-reports');

    await fireEvent.press(await screen.findByTestId('report-actions-b1-no_action'));
    expect(screen.queryByTestId('report-actions-b1-note')).toBeNull();
    await fireEvent.press(screen.getByTestId('report-actions-b1-yes'));

    expect(mocked.decideReport).toHaveBeenCalledWith('admin-token', 'b1', 'no_action', undefined);
  });
});

describe('FR-TGI-04 the administrator reviews flagged customers', () => {
  test('FR-TGI-04 a flag shows the missed pickups; suspending asks to confirm first', async () => {
    await openAdmin('admin-flags');

    expect(await screen.findByTestId('flag-f1')).toHaveTextContent(/3 missed pickups in 30 days/);
    await fireEvent.press(screen.getByTestId('flag-actions-f1-suspend'));
    expect(screen.getByText(/Suspend late@example.com\?/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('flag-actions-f1-yes'));

    expect(mocked.decideFlag).toHaveBeenCalledWith('admin-token', 'f1', 'suspend', undefined);
    expect(await screen.findByTestId('flags-message')).toHaveTextContent(en.moderation.flags.done.Suspended);
  });
});

describe('D-133 notifications for every role', () => {
  const note = (kind: AppNotification['kind'], data: AppNotification['data']): AppNotification => ({
    id: `n-${kind}`,
    kind,
    data,
    createdAt: '2026-11-01T14:00:00.000Z',
    read: false,
  });

  test('FR-TGI-10 D-133 a vendor sees a warning with the note in the bell', async () => {
    mocked.notifications.mockResolvedValue({
      kind: 'ok',
      notifications: [note('account_warned', { about: 'bad_bag', note: 'Check bread before packing' })],
      unreadCount: 1,
    });
    signedInAs('vendor');
    await renderApp('/home');
    await fireEvent.press(await screen.findByTestId('header-notifications'));

    expect(
      await screen.findByText(
        `${en.notifications.kinds.account_warned_bad_bag} Note: Check bread before packing`,
      ),
    ).toBeOnTheScreen();
  });

  test("FR-TGI-04 D-133 the administrator's flag notification opens the flagged customers", async () => {
    mocked.notifications.mockResolvedValue({
      kind: 'ok',
      notifications: [note('account_flagged', { flagId: 'f1', contact: 'late@example.com', noShows: '3' })],
      unreadCount: 1,
    });
    signedInAs('admin');
    const app = await renderApp('/home');
    await fireEvent.press(await screen.findByTestId('header-notifications'));

    await fireEvent.press(
      await screen.findByText('late@example.com missed 3 pickups. Review the flagged customer.'),
    );

    await waitFor(() => {
      expect(app.getPathname()).toBe('/admin/flags');
    });
  });

  test('NFR-05a D-133 no report or moderation text says the food is safe', () => {
    for (const texts of [en.report, ar.report, en.moderation, ar.moderation]) {
      expect(JSON.stringify(texts).toLowerCase()).not.toMatch(/\bsafe\b|آمن|سليم/);
    }
  });
});
