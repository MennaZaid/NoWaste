// D-135 (Maryam, 2026-12-01): the mockup pages added on top of existing functions: the vendor's Orders tab, the
// Shop menu with the shop's name and rating, the Branches list, and the administrator's counts and Ramadan banner.
// Each only reads what the app already loads; the API is mocked.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, screen, within } from 'expo-router/testing-library';
import {
  getListingReservations,
  getMe,
  getModeratedAccounts,
  getMyListings,
  getMyShopRatings,
  getRamadan,
  getShop,
  listApplications,
  type Listing,
  type Shop,
} from '@/api/client';
import { TOKEN_KEY } from '@/auth/tokenStorage';
import { isOpenAt } from '@/listings/openNow';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  readNotifications: jest.fn().mockResolvedValue(true),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
  getAutoCharity: jest.fn().mockResolvedValue({ kind: 'ok', optIn: false }),
  isServerHealthy: jest.fn().mockResolvedValue(true),
  logout: jest.fn().mockResolvedValue(undefined),
  updateMyLanguage: jest.fn().mockResolvedValue(true),
  downloadListingPhoto: jest.fn().mockResolvedValue(null),
  getMe: jest.fn(),
  getNearbyOffers: jest.fn().mockResolvedValue({
    kind: 'ok',
    radius: { km: 10, defaultKm: 10, minKm: 1, maxKm: 50, stepKm: 1 },
    offers: [],
  }),
  getShop: jest.fn(),
  getMyShopRatings: jest.fn(),
  getMyListings: jest.fn(),
  getListingReservations: jest.fn(),
  listApplications: jest.fn(),
  getModeratedAccounts: jest.fn(),
  getRamadan: jest.fn(),
}));

const store = (SecureStore as unknown as { __secureStore: Map<string, string> }).__secureStore;
const mocked = {
  getMe: jest.mocked(getMe),
  shop: jest.mocked(getShop),
  ratings: jest.mocked(getMyShopRatings),
  listings: jest.mocked(getMyListings),
  reservations: jest.mocked(getListingReservations),
  applications: jest.mocked(listApplications),
  accounts: jest.mocked(getModeratedAccounts),
  ramadan: jest.mocked(getRamadan),
};

const HOUR = 3_600_000;

const SHOP: Shop = {
  shopName: 'Fatma Bakery',
  vendorType: 'formal',
  address: '12 Tahrir Street',
  latitude: 30.04,
  longitude: 31.21,
  opensAt: '09:00',
  closesAt: '23:00',
  branches: [
    {
      id: 'b1',
      name: 'Fatma Bakery',
      address: '12 Tahrir Street',
      latitude: 30.04,
      longitude: 31.21,
      opensAt: '09:00',
      closesAt: '23:00',
    },
    {
      id: 'b2',
      name: 'Fatma Bakery',
      address: '5 Nile Corniche',
      latitude: 30.01,
      longitude: 31.2,
      opensAt: null,
      closesAt: null,
    },
  ],
  pickupStartRule: { maxDaysAhead: 7, pastGraceMinutes: 5 },
};

function listing(id: string, name: string, endsInHours: number, counts: Listing['reservations']): Listing {
  const now = Date.now();
  return {
    id,
    status: 'Active',
    listingType: 'Discounted Surplus Bag',
    isQuickPost: false,
    foodType: null,
    foodCategory: 'bread_and_baked_goods',
    photoKey: 'p.jpg',
    nameAr: null,
    nameEn: name,
    descriptionAr: null,
    descriptionEn: null,
    sourceLanguage: 'en',
    branchId: 'b1',
    bagsTotal: 5,
    bagsAvailable: 2,
    originalValue: 100,
    price: 40,
    pickupStart: new Date(now - 2 * HOUR).toISOString(),
    pickupEnd: new Date(now + endsInHours * HOUR).toISOString(),
    storage: null,
    perishabilityCategory: null,
    urgency: null,
    unfitForPeople: false,
    latitude: 30.04,
    longitude: 31.21,
    reservations: counts,
  } as Listing;
}

function signIn(role: 'vendor' | 'admin') {
  store.set(TOKEN_KEY, `${role}-token`);
  mocked.getMe.mockResolvedValue({
    kind: 'ok',
    user: { id: 'u1', role, status: role === 'vendor' ? 'Approved' : 'Active', language: 'en' },
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  store.clear();
  for (const fn of Object.values(mocked)) fn.mockReset();
  mocked.shop.mockResolvedValue({ kind: 'ok', shop: SHOP });
  mocked.ratings.mockResolvedValue({ kind: 'ok', reviews: { average: 4.8, count: 32, reviews: [] } });
  mocked.reservations.mockResolvedValue({
    kind: 'ok',
    view: {
      summary: { taken: 3, collected: 0, waiting: 3, notCollected: 0, bagsTotal: 5, available: 2 },
      reservations: [],
    },
  });
  mocked.listings.mockResolvedValue({
    kind: 'ok',
    listings: [
      listing('l1', 'Bread bag', 2, { taken: 3, collected: 0, waiting: 3, notCollected: 0 }),
      listing('l2', 'Pastry box', -1, { taken: 4, collected: 3, waiting: 0, notCollected: 1 }),
    ],
  });
  mocked.applications.mockResolvedValue({ kind: 'ok', applications: [] });
  mocked.accounts.mockResolvedValue({
    kind: 'ok',
    accounts: [
      { id: 'a', role: 'vendor', status: 'Approved', name: 'Fatma Bakery', contact: 'f@example.com' },
      { id: 'b', role: 'vendor', status: 'Suspended', name: 'Old Shop', contact: 'o@example.com' },
      { id: 'c', role: 'charity', status: 'Approved', name: 'Giza Food Bank', contact: 'g@example.com' },
      { id: 'd', role: 'consumer', status: 'Suspended', name: null, contact: 'm@example.com' },
    ],
  });
  mocked.ramadan.mockResolvedValue({
    kind: 'ok',
    ramadan: { set: true, iftar: '17:02', suhoor: '04:31', leadMinutes: 120, iftarAt: '', suhoorAt: '' },
  });
});

describe('D-135 FR-RES-09 the vendor Orders tab', () => {
  test('FR-RES-09 Upcoming shows the listings still in their pickup time with the pickup-code box', async () => {
    signIn('vendor');
    await renderApp('/home');
    await fireEvent.press(await screen.findByTestId('tab-orders'));

    const card = await screen.findByTestId('vendor-order-l1');
    expect(within(card).getByText('Bread bag')).toBeOnTheScreen();
    expect(screen.queryByTestId('vendor-order-l2')).toBeNull();
    expect(mocked.reservations).toHaveBeenCalledWith('vendor-token', 'l1');
  });

  test('FR-RES-09 FR-RES-13 Completed and Missed show the finished listings', async () => {
    signIn('vendor');
    await renderApp('/vendor/orders');
    await screen.findByTestId('vendor-order-l1');

    await fireEvent.press(screen.getByRole('button', { name: 'Completed' }));
    expect(await screen.findByTestId('vendor-order-l2')).toBeOnTheScreen();
    expect(screen.queryByTestId('vendor-order-l1')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Missed' }));
    expect(await screen.findByTestId('vendor-order-l2')).toBeOnTheScreen();
  });
});

describe('D-135 the vendor Shop menu and Branches', () => {
  test('FR-TGI-02 the Shop tab shows the shop name, its rating, the branch count and the hours', async () => {
    signIn('vendor');
    await renderApp('/home');
    await fireEvent.press(await screen.findByTestId('tab-shop'));

    const header = await screen.findByTestId('shop-header');
    expect(within(header).getByText('Fatma Bakery')).toBeOnTheScreen();
    expect(within(header).getByText(/4\.8/)).toBeOnTheScreen();
    expect(screen.getByTestId('shop-menu-branches')).toHaveProp('accessibilityLabel', 'Branches, 2');
    expect(screen.getByTestId('shop-menu-hours')).toHaveProp(
      'accessibilityLabel',
      'Opening hours, 09:00–23:00',
    );
  });

  test('D-62 D-64 Branches lists each branch with its hours; Edit opens the opening hours screen', async () => {
    signIn('vendor');
    const app = await renderApp('/vendor/branches');

    const first = await screen.findByTestId('branch-b1');
    expect(within(first).getByText('Every day · 09:00 – 23:00')).toBeOnTheScreen();
    expect(within(screen.getByTestId('branch-b2')).getByText('No opening hours yet')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('branch-edit-b1'));
    expect(app.getPathname()).toBe('/vendor/hours');
  });

  test('D-62 a branch is open inside its hours, also when they pass midnight', () => {
    expect(isOpenAt({ opensAt: '09:00', closesAt: '23:00' }, '12:30')).toBe(true);
    expect(isOpenAt({ opensAt: '09:00', closesAt: '23:00' }, '23:00')).toBe(false);
    expect(isOpenAt({ opensAt: '22:00', closesAt: '02:00' }, '01:00')).toBe(true);
    expect(isOpenAt({ opensAt: '22:00', closesAt: '02:00' }, '12:00')).toBe(false);
    expect(isOpenAt({ opensAt: null, closesAt: null }, '12:00')).toBeNull();
  });
});

describe('D-135 FR-ACC-07 the administrator Review counts', () => {
  test('FR-ACC-07 the counts show pending applications and approved vendors and partners, with the Ramadan times', async () => {
    signIn('admin');
    const app = await renderApp('/home');

    expect(within(await screen.findByTestId('admin-stat-vendors')).getByText('1')).toBeOnTheScreen();
    expect(within(screen.getByTestId('admin-stat-partners')).getByText('1')).toBeOnTheScreen();
    expect(within(screen.getByTestId('admin-stat-pending')).getByText('0')).toBeOnTheScreen();
    expect(await screen.findByText('Iftar 17:02 · Suhoor 04:31')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('admin-ramadan-banner'));
    expect(app.getPathname()).toBe('/admin/ramadan');
  });
});

describe('D-135 FR-ACC-06 the customer name', () => {
  test('FR-ACC-06 the profile shows the full name given at sign-up', async () => {
    store.set(TOKEN_KEY, 'consumer-token');
    mocked.getMe.mockResolvedValue({
      kind: 'ok',
      user: { id: 'u1', role: 'consumer', status: 'Active', language: 'en', fullName: 'Mona Ali' },
    });
    await renderApp('/home');
    await fireEvent.press(await screen.findByTestId('tab-profile'));
    await fireEvent.press(await screen.findByTestId('profile-menu-edit'));

    expect(await screen.findByTestId('profile-name')).toHaveTextContent('Mona Ali');
  });
});
