// US-40 Ratings and reviews on the app (FR-TGI-01, FR-TGI-02, NFR-05, NFR-06; decision D-129). A collected bag asks
// the consumer to rate the shop: 1 to 5 stars and an optional review, once, checked with the shared rules; the shop's
// average shows on its offers and offer page with its reviews (no names); the map filters by vendor rating; the vendor
// sees its own ratings; everything in Arabic too. API mocked.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import {
  getMe,
  getMyReservations,
  getMyShopRatings,
  getNearbyOffers,
  getOffer,
  getOfferReviews,
  getReservation,
  rateReservation,
  type Offer,
  type Reservation,
  type VendorReviews,
} from '@/api/client';
import { TOKEN_KEY } from '@/auth/tokenStorage';
import en from '../src/i18n/en.json';
import ar from '../src/i18n/ar.json';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  readNotifications: jest.fn().mockResolvedValue(true),
  isServerHealthy: jest.fn().mockResolvedValue(true),
  logout: jest.fn().mockResolvedValue(undefined),
  getMe: jest.fn(),
  updateMyLanguage: jest.fn().mockResolvedValue(true),
  getNearbyOffers: jest.fn(),
  getOffer: jest.fn(),
  getOfferReviews: jest.fn(),
  getCategoryHours: jest.fn().mockResolvedValue({
    kind: 'ok',
    hours: { highlyPerishableMaxHours: 6, shortLifeMaxHours: 48 },
  }),
  downloadListingPhoto: jest.fn().mockResolvedValue(null),
  getNoShowStanding: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
  getReservation: jest.fn(),
  getMyReservations: jest.fn(),
  rateReservation: jest.fn(),
  getMyShopRatings: jest.fn(),
  getShop: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
  getAutoCharity: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted' }),
  getCurrentPositionAsync: jest.fn().mockResolvedValue({ coords: { latitude: 30.0381, longitude: 31.2122 } }),
  Accuracy: { Balanced: 3 },
}));

const store = (SecureStore as unknown as { __secureStore: Map<string, string> }).__secureStore;
const mocked = {
  getMe: jest.mocked(getMe),
  nearby: jest.mocked(getNearbyOffers),
  offer: jest.mocked(getOffer),
  reviews: jest.mocked(getOfferReviews),
  reservation: jest.mocked(getReservation),
  reservations: jest.mocked(getMyReservations),
  rate: jest.mocked(rateReservation),
  shopRatings: jest.mocked(getMyShopRatings),
};

const OFFER: Offer = {
  id: 'l1',
  nameAr: null,
  nameEn: 'Koshari',
  descriptionAr: null,
  descriptionEn: 'Fresh koshari',
  sourceLanguage: 'en',
  foodType: 'Koshari',
  foodCategory: 'cooked_meals',
  isQuickPost: false,
  bagsAvailable: 2,
  originalValue: 100,
  price: 40,
  pickupStart: '2026-11-01T11:00:00.000Z',
  pickupEnd: '2026-11-01T13:00:00.000Z',
  distanceMeters: null,
  pickupSlots: ['2026-11-01T11:00:00.000Z'],
  place: {
    key: 'b1',
    branchId: 'b1',
    shopName: 'Fatma Bakery',
    branchName: 'Fatma Bakery',
    address: '12 Tahrir Street, Dokki',
    latitude: 30.04,
    longitude: 31.21,
  },
  vendorRating: { average: 4.3, count: 12 },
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
  rating: null,
  listing: {
    id: 'l1',
    nameAr: null,
    nameEn: 'Koshari',
    sourceLanguage: 'en',
    price: 40,
    pickupStart: OFFER.pickupStart,
    pickupEnd: OFFER.pickupEnd,
    shopName: 'Fatma Bakery',
    address: '12 Tahrir Street, Dokki',
  },
};

const review = (stars: number, text: string, day: number) => ({
  stars,
  review: text,
  createdAt: `2026-10-${String(day).padStart(2, '0')}T10:00:00.000Z`,
});

const REVIEWS: VendorReviews = {
  average: 4.3,
  count: 12,
  reviews: [
    review(5, 'Great value', 30),
    review(4, 'كان لذيذ', 29),
    review(3, 'A bit late', 28),
    review(5, 'Friendly staff', 27),
  ],
};

let nowSpy: jest.SpyInstance<number, []>;

function signedInAs(role: 'consumer' | 'vendor') {
  store.set(TOKEN_KEY, `${role}-token`);
  mocked.getMe.mockResolvedValue({
    kind: 'ok',
    user: {
      id: role === 'consumer' ? 'c1' : 'v1',
      role,
      status: role === 'vendor' ? 'Approved' : 'Active',
      language: 'en',
    },
  });
}

beforeEach(async () => {
  nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T12:00:00.000Z'));
  await AsyncStorage.clear();
  store.clear();
  for (const fn of Object.values(mocked)) fn.mockReset();
  signedInAs('consumer');
  mocked.nearby.mockResolvedValue({
    kind: 'ok',
    radius: { km: 10, defaultKm: 10, minKm: 1, maxKm: 50, stepKm: 1 },
    offers: [{ ...OFFER, distanceMeters: 800 }],
  });
  mocked.offer.mockResolvedValue({ kind: 'ok', offer: OFFER });
  mocked.reviews.mockResolvedValue({ kind: 'ok', reviews: REVIEWS });
  mocked.reservation.mockResolvedValue({ kind: 'ok', reservation: COLLECTED });
  mocked.reservations.mockResolvedValue({ kind: 'ok', reservations: [COLLECTED] });
  mocked.rate.mockResolvedValue({ kind: 'ok', rating: { stars: 4, review: 'Tasty' } });
});

afterEach(() => {
  nowSpy.mockRestore();
});

/** Home → profile menu → Past reservations (the way a customer gets there). */
async function openPastReservations() {
  await renderApp('/home');
  await fireEvent.press(await screen.findByTestId('header-profile'));
  await fireEvent.press(await screen.findByTestId('profile-menu-past'));
}

/** Past reservations → the collected reservation r1. */
async function openCollected() {
  await openPastReservations();
  await fireEvent.press(await screen.findByTestId('reservation-card-r1'));
  await screen.findByTestId('reservation-status');
}

/** Home → the offer l1. */
async function openOffer() {
  await renderApp('/home');
  await fireEvent.press(await screen.findByTestId('offer-l1'));
  await screen.findByTestId('offer-details');
}

/** The vendor's home → My shop's ratings. */
async function openMyRatings() {
  signedInAs('vendor');
  await renderApp('/home');
  await fireEvent.press(await screen.findByTestId('home-my-ratings'));
}

async function inArabic() {
  mocked.getMe.mockResolvedValue({
    kind: 'ok',
    user: { id: 'c1', role: 'consumer', status: 'Active', language: 'ar' },
  });
  await AsyncStorage.setItem('nowaste.language', 'ar');
}

describe('FR-TGI-01 the consumer rates the shop of a collected bag, once', () => {
  test('FR-TGI-01 a collected reservation asks to rate the shop; stars and a review are sent', async () => {
    await openCollected();

    expect(await screen.findByText('How was your bag from Fatma Bakery?')).toBeOnTheScreen();
    expect(screen.getByText(en.rating.about)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: '4 out of 5 stars' }));
    await fireEvent.changeText(screen.getByTestId('rating-review'), '  Tasty  ');
    await fireEvent.press(screen.getByTestId('rating-send'));

    expect(mocked.rate).toHaveBeenCalledWith('consumer-token', 'r1', { stars: 4, review: 'Tasty' });
    expect(await screen.findByTestId('rating-given')).toHaveTextContent(/You rated the shop 4 of 5/);
    expect(screen.getByTestId('rating-thanks')).toHaveTextContent(en.rating.thanks);
    expect(screen.queryByTestId('rating-send')).toBeNull();
  });

  test('FR-TGI-01 the review is optional', async () => {
    mocked.rate.mockResolvedValue({ kind: 'ok', rating: { stars: 5, review: null } });
    await openCollected();

    await fireEvent.press(await screen.findByRole('radio', { name: '5 out of 5 stars' }));
    await fireEvent.press(screen.getByTestId('rating-send'));

    expect(mocked.rate).toHaveBeenCalledWith('consumer-token', 'r1', { stars: 5 });
  });

  test('FR-TGI-01 without stars nothing is sent and the stars are marked', async () => {
    await openCollected();

    await fireEvent.press(await screen.findByTestId('rating-send'));

    expect(screen.getByTestId('rating-stars-error')).toHaveTextContent(en.rating.chooseStars);
    expect(mocked.rate).not.toHaveBeenCalled();
  });

  test('FR-TGI-01 a review over 300 characters is marked and not sent', async () => {
    await openCollected();

    await fireEvent.press(await screen.findByRole('radio', { name: '3 out of 5 stars' }));
    await fireEvent.changeText(screen.getByTestId('rating-review'), 'a'.repeat(301));
    await fireEvent.press(screen.getByTestId('rating-send'));

    expect(await screen.findByText('The review can have at most 300 characters.')).toBeOnTheScreen();
    expect(mocked.rate).not.toHaveBeenCalled();
  });

  test('FR-TGI-01 a rated reservation shows the rating given and no form', async () => {
    mocked.reservation.mockResolvedValue({
      kind: 'ok',
      reservation: { ...COLLECTED, rating: { stars: 2, review: 'Bread was hard' } },
    });
    await openCollected();

    expect(await screen.findByTestId('rating-given')).toHaveTextContent(/You rated the shop 2 of 5/);
    expect(screen.getByTestId('rating-given-review')).toHaveTextContent('Bread was hard');
    expect(screen.queryByTestId('rating-form')).toBeNull();
  });

  test('FR-TGI-01 a reservation that was not collected cannot be rated', async () => {
    mocked.reservation.mockResolvedValue({ kind: 'ok', reservation: { ...COLLECTED, status: 'Cancelled' } });
    await openCollected();

    expect(screen.queryByTestId('rating-form')).toBeNull();
  });

  test('FR-TGI-01 a failed send says so and keeps the form', async () => {
    mocked.rate.mockResolvedValue({ kind: 'unreachable' });
    await openCollected();

    await fireEvent.press(await screen.findByRole('radio', { name: '4 out of 5 stars' }));
    await fireEvent.press(screen.getByTestId('rating-send'));

    expect(await screen.findByTestId('rating-problem')).toHaveTextContent(en.rating.failed);
    expect(screen.getByTestId('rating-send')).toBeOnTheScreen();
  });

  test('FR-TGI-01 past reservations show "Rate the shop" or the rating given', async () => {
    mocked.reservations.mockResolvedValue({
      kind: 'ok',
      reservations: [COLLECTED, { ...COLLECTED, id: 'r2', rating: { stars: 5, review: null } }],
    });
    await openPastReservations();

    expect(await screen.findByTestId('reservation-rating-r1')).toHaveTextContent(en.rating.rateNow);
    expect(screen.getByTestId('reservation-rating-r2')).toHaveTextContent('You rated the shop 5 of 5');
  });
});

describe('FR-TGI-02 the shop rating and reviews on its offers', () => {
  test('FR-TGI-02 the offer card and the offer page show the shop average and number of ratings', async () => {
    await renderApp('/home');

    expect(await screen.findByTestId('offer-rating-l1')).toHaveTextContent('★ 4.3 (12)');
    await fireEvent.press(screen.getByTestId('offer-l1'));
    expect(await screen.findByTestId('offer-rating')).toHaveTextContent('★ 4.3 (12)');
    expect(screen.getAllByLabelText('Shop rated 4.3 out of 5 by 12 customers').length).toBeGreaterThan(0);
  });

  test('FR-TGI-02 a shop with no ratings yet is marked New', async () => {
    mocked.offer.mockResolvedValue({ kind: 'ok', offer: { ...OFFER, vendorRating: null } });
    mocked.reviews.mockResolvedValue({ kind: 'ok', reviews: { average: null, count: 0, reviews: [] } });
    await openOffer();

    expect(await screen.findByTestId('offer-rating')).toHaveTextContent(en.rating.new);
    expect(await screen.findByTestId('shop-reviews-none')).toHaveTextContent(en.rating.noReviews);
  });

  test('FR-TGI-02 the offer page lists the shop reviews, newest first, 3 then all', async () => {
    await openOffer();

    expect(await screen.findAllByTestId('shop-reviews-item')).toHaveLength(3);
    expect(screen.getByText('Great value')).toBeOnTheScreen();
    expect(screen.getByText(en.rating.opinionNote)).toBeOnTheScreen();
    expect(screen.queryByText('Friendly staff')).toBeNull();
    await fireEvent.press(screen.getByTestId('shop-reviews-toggle'));
    expect(screen.getAllByTestId('shop-reviews-item')).toHaveLength(4);
    expect(screen.getByText('Friendly staff')).toBeOnTheScreen();
  });

  test('FR-TGI-02 D-129 the map filters by shop rating', async () => {
    await renderApp('/home');

    await fireEvent.press(await screen.findByTestId('offers-chip-rating'));
    await fireEvent.press(screen.getByText('4★ and up'));
    await fireEvent.press(screen.getAllByText(en.offers.filters.apply).at(-1) as never);

    await waitFor(() => {
      expect(mocked.nearby).toHaveBeenLastCalledWith(
        'consumer-token',
        expect.objectContaining({ minRating: 4 }),
      );
    });
    expect(screen.getByTestId('offers-chip-rating')).toHaveTextContent(/4★ and up/);
  });

  test('FR-TGI-02 D-129 the vendor sees its own average and reviews', async () => {
    mocked.shopRatings.mockResolvedValue({ kind: 'ok', reviews: REVIEWS });
    await openMyRatings();

    expect(await screen.findByTestId('my-ratings-reviews-average')).toHaveTextContent('★ 4.3 (12)');
    expect(screen.getByText('Great value')).toBeOnTheScreen();
  });

  test('FR-TGI-02 D-129 a vendor with no ratings is told when customers can rate', async () => {
    mocked.shopRatings.mockResolvedValue({ kind: 'ok', reviews: { average: null, count: 0, reviews: [] } });
    await openMyRatings();

    expect(await screen.findByTestId('my-ratings-empty')).toHaveTextContent(en.rating.myEmpty);
  });
});

describe('NFR-06 D-129 ratings in Arabic', () => {
  test('NFR-06 D-129 the rating form and the shop average are in Arabic with Arabic digits', async () => {
    await inArabic();
    await openCollected();

    expect(await screen.findByText('كيف كانت حقيبتك من Fatma Bakery؟')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '٤ من ٥ نجوم' })).toBeOnTheScreen();
    expect(screen.getByText(ar.rating.send)).toBeOnTheScreen();
  });

  test('NFR-06 D-129 the average on the offer page uses Arabic digits', async () => {
    await inArabic();
    await openOffer();

    expect(await screen.findByTestId('offer-rating')).toHaveTextContent('★ ٤٫٣ (١٢)');
  });

  test('NFR-05a D-129 no rating text says the food is safe', () => {
    for (const texts of [en.rating, ar.rating]) {
      expect(JSON.stringify(texts).toLowerCase()).not.toMatch(/\bsafe\b|آمن|سليم/);
    }
  });
});
