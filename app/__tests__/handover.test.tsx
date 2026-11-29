// D-125, D-126 (option A; Maryam with Menna, 2026-11-29): one card per food. A Donation made from an offer
// (automatically or as Zakat) is not its own card on My listings; the offer's card and page say where those bags went
// and how it ended (✓ collected, ⏳ still to come, ✗ not collected, with the Zakat refund), and the offer's code box
// takes the charity's code. A Donation the vendor posted as one keeps its own card with its charity. The API is
// mocked.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import {
  completePickup,
  getListing,
  getMe,
  getMyListings,
  getShop,
  verifyPickup,
  type Handover,
  type Listing,
  type Shop,
} from '@/api/client';
import { TOKEN_KEY } from '@/auth/tokenStorage';
import en from '../src/i18n/en.json';
import ar from '../src/i18n/ar.json';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
  getAutoCharity: jest.fn().mockResolvedValue({ kind: 'ok', optIn: true }),
  setAutoCharity: jest.fn().mockResolvedValue({ kind: 'ok', optIn: true }),
  getListingAutoOffer: jest.fn().mockResolvedValue({ kind: 'ok', offer: null }),
  getListingPartnerPickup: jest.fn().mockResolvedValue({ kind: 'ok', pickup: null }),
  getListingReservations: jest.fn().mockResolvedValue({
    kind: 'ok',
    view: {
      summary: { bagsTotal: 3, available: 0, taken: 0, collected: 0, waiting: 0, notCollected: 0 },
      reservations: [],
    },
  }),
  verifyPickup: jest.fn(),
  completePickup: jest.fn(),
  isServerHealthy: jest.fn().mockResolvedValue(true),
  logout: jest.fn().mockResolvedValue(undefined),
  getMe: jest.fn(),
  updateMyLanguage: jest.fn().mockResolvedValue(true),
  getShop: jest.fn(),
  getListing: jest.fn(),
  getMyListings: jest.fn(),
  downloadListingPhoto: jest.fn().mockResolvedValue(null),
  getCategoryHours: jest.fn().mockResolvedValue({
    kind: 'ok',
    hours: { highlyPerishableMaxHours: 6, shortLifeMaxHours: 48 },
  }),
}));

const store = (SecureStore as unknown as { __secureStore: Map<string, string> }).__secureStore;
const mocked = {
  getMe: jest.mocked(getMe),
  getShop: jest.mocked(getShop),
  get: jest.mocked(getListing),
  mine: jest.mocked(getMyListings),
  verify: jest.mocked(verifyPickup),
  complete: jest.mocked(completePickup),
};

const SHOP: Shop = {
  shopName: 'Maryam Bakery',
  vendorType: 'formal',
  address: '12 Tahrir Street, Dokki',
  latitude: 30.0381,
  longitude: 31.2122,
  opensAt: '00:00',
  closesAt: '23:59',
  branches: [],
  pickupStartRule: { maxDaysAhead: 7, pastGraceMinutes: 5 },
};

type Sent = Handover['sentToCharity'][number];
const COLLECTED = {
  organisationName: 'Egyptian Food Bank',
  status: 'Completed' as const,
  pickupTime: '2026-11-01T11:30:00.000Z',
};
const SCHEDULED = { ...COLLECTED, status: 'Accepted' as const, pickupTime: '2026-11-01T13:30:00.000Z' };

/** An automatic Donation of `bags` bags, with its pickup. */
const automatic = (bags: number, pickup: Sent['pickup']): Sent => ({
  donationListingId: 'donation',
  bags,
  how: 'automatic',
  receiptNumber: null,
  zakatStatus: null,
  charityName: pickup?.organisationName ?? null,
  pickup,
});

// It is 12:00; the pickup runs from 11:00 to 14:00, so nothing has ended yet.
const BASE: Listing = {
  id: 'offer',
  status: 'Fully reserved',
  listingType: 'Discounted Surplus Bag',
  isQuickPost: false,
  foodType: 'Salad',
  foodCategory: 'cooked_meals',
  photoKey: 'k.jpg',
  nameAr: null,
  nameEn: 'Arugula salad',
  descriptionAr: null,
  descriptionEn: 'Fresh salad',
  sourceLanguage: 'en',
  branchId: null,
  bagsTotal: 3,
  bagsAvailable: 0,
  originalValue: 100,
  price: 40,
  pickupStart: '2026-11-01T11:00:00.000Z',
  pickupEnd: '2026-11-01T14:00:00.000Z',
  storage: 'room_temperature',
  perishabilityCategory: 'Highly perishable',
  urgency: null,
  unfitForPeople: false,
  latitude: SHOP.latitude,
  longitude: SHOP.longitude,
  landfill: null,
  reservations: { taken: 0, collected: 0, waiting: 0, notCollected: 0 },
};

const offer = (handover: Partial<Handover>, overrides: Partial<Listing> = {}): Listing => ({
  ...BASE,
  ...overrides,
  handover: {
    customersCanGetBag: false,
    sentToCharity: [],
    madeFrom: null,
    partnerPickup: null,
    ...handover,
  },
});

/** The automatic Donation made from the offer (folded into the offer's card). */
const DONATION: Listing = {
  ...BASE,
  id: 'donation',
  status: 'Closed',
  listingType: 'Donation',
  bagsAvailable: 3,
  handover: {
    customersCanGetBag: false,
    sentToCharity: [],
    madeFrom: { listingId: 'offer', how: 'automatic', receiptNumber: null },
    partnerPickup: COLLECTED,
  },
};

let nowSpy: jest.SpyInstance<number, []>;

beforeEach(async () => {
  nowSpy = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-01T12:00:00.000Z'));
  await AsyncStorage.clear();
  store.clear();
  store.set(TOKEN_KEY, 'vendor-token');
  for (const fn of Object.values(mocked)) fn.mockReset();
  mocked.getMe.mockResolvedValue({
    kind: 'ok',
    user: { id: 'v1', role: 'vendor', status: 'Approved', language: 'en' },
  });
  mocked.getShop.mockResolvedValue({ kind: 'ok', shop: SHOP });
});

afterEach(() => {
  nowSpy.mockRestore();
});

function serve(...listings: Listing[]) {
  mocked.mine.mockResolvedValue({ kind: 'ok', listings });
  mocked.get.mockImplementation((_token, id) => {
    const listing = listings.find((item) => item.id === id);
    return Promise.resolve(listing === undefined ? { kind: 'notFound' } : { kind: 'ok', listing });
  });
}

async function openMyListings() {
  await renderApp('/home');
  await fireEvent.press(await screen.findByTestId('home-my-listings'));
  await screen.findByTestId('my-listings');
}

describe('FR-RTE-11 FR-TGI-06 D-126 one card per food on My listings', () => {
  test('FR-RTE-11 D-126 the Donation is not its own card; the offer card says the charity collected the bags', async () => {
    serve(offer({ sentToCharity: [automatic(3, COLLECTED)] }), DONATION);
    await openMyListings();

    // Nothing for the vendor to do any more: under Past, and only one card.
    expect(screen.getByRole('button', { name: 'Active · 0' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Past · 1' }));
    expect(screen.queryByTestId('my-listing-donation')).toBeNull();
    expect(screen.getByTestId('my-listing-charity-offer-0')).toHaveTextContent(
      '✓ 3 collected by Egyptian Food Bank (unsold, sent to charity automatically)',
    );
    expect(screen.queryByText(en.myListings.countsNone)).toBeNull();
  });

  test('FR-TGI-06 D-126 Zakat bags the charity did not collect say so, with the customer refunded', async () => {
    serve(
      offer(
        {
          sentToCharity: [
            {
              donationListingId: 'zakat',
              bags: 2,
              how: 'zakat',
              receiptNumber: 'ZK-2026-000001',
              zakatStatus: 'Refunded',
              charityName: 'Egyptian Food Bank',
              pickup: null,
            },
          ],
        },
        { status: 'Closed', bagsTotal: 2 },
      ),
    );
    await openMyListings();
    await fireEvent.press(screen.getByRole('button', { name: /^Past/ }));

    expect(screen.getByTestId('my-listing-charity-offer-0')).toHaveTextContent(
      '✗ 2 not collected by Egyptian Food Bank (Zakat, receipt ZK-2026-000001) · customer refunded',
    );
  });

  test('FR-RTE-10 D-126 while the charity still has to come, the offer stays under Active with its time', async () => {
    serve(offer({ sentToCharity: [automatic(3, SCHEDULED)] }));
    await openMyListings();

    expect(screen.getByRole('button', { name: 'Active · 1' })).toBeSelected();
    expect(screen.getByTestId('my-listing-charity-offer-0')).toHaveTextContent(
      /^⏳ 3 for Egyptian Food Bank at .+ \(unsold, sent to charity automatically\)$/,
    );
    expect(screen.queryByText(en.myListings.allHandled)).toBeNull();
  });

  test('FR-TGI-05 D-126 with some bags given as Zakat, the card shows what is still on sale and the charity to come', async () => {
    serve(
      offer(
        {
          customersCanGetBag: true,
          sentToCharity: [
            {
              donationListingId: 'zakat',
              bags: 2,
              how: 'zakat',
              receiptNumber: 'ZK-2026-000002',
              zakatStatus: 'Paid',
              charityName: 'Giza Food Bank',
              pickup: null,
            },
          ],
        },
        { status: 'Active', bagsTotal: 5, bagsAvailable: 3 },
      ),
    );
    await openMyListings();

    expect(screen.getByTestId('my-listing-charity-offer-0')).toHaveTextContent('⏳ 3 still on sale');
    expect(screen.getByTestId('my-listing-charity-offer-1')).toHaveTextContent(
      '⏳ 2 for Giza Food Bank, not scheduled yet (Zakat, receipt ZK-2026-000002)',
    );
    // No customer reserved yet, so the charity lines say it all.
    expect(screen.queryByTestId('my-listing-reserved-offer')).toBeNull();
  });

  test('FR-RES-09 D-126 customer reservations and charity bags are both shown', async () => {
    serve(
      offer(
        { customersCanGetBag: true, sentToCharity: [automatic(2, null)] },
        { reservations: { taken: 1, collected: 0, waiting: 1, notCollected: 0 } },
      ),
    );
    await openMyListings();

    expect(screen.getByTestId('my-listing-reserved-offer')).toHaveTextContent(
      '1 of 3 bags reserved · 1 waiting for pickup',
    );
    expect(screen.getByTestId('my-listing-charity-offer-0')).toHaveTextContent(
      '⏳ 2 waiting for a charity to accept (unsold, sent to charity automatically)',
    );
  });

  test('FR-RTE-10 D-125 a Donation the vendor posted as one keeps its own card with its charity', async () => {
    serve({
      ...DONATION,
      id: 'own',
      status: 'Active',
      handover: { ...(DONATION.handover as Handover), madeFrom: null, partnerPickup: SCHEDULED },
    });
    await openMyListings();

    expect(screen.getByTestId('my-listing-partner-own')).toHaveTextContent(
      /^Egyptian Food Bank collects at /,
    );
    expect(screen.queryByTestId('my-listing-reserved-own')).toBeNull();
  });
});

describe('FR-RES-10 D-126 the offer page', () => {
  test('FR-RES-10 D-126 the page says where the bags went and takes the charity code; then it is read again', async () => {
    serve(offer({ sentToCharity: [automatic(3, SCHEDULED)] }));
    const partner = {
      kind: 'partner',
      pickup: { organisationName: 'Egyptian Food Bank', pickupTime: SCHEDULED.pickupTime },
    } as Awaited<ReturnType<typeof verifyPickup>>;
    mocked.verify.mockResolvedValue(partner);
    mocked.complete.mockResolvedValue(partner);
    await openMyListings();
    await fireEvent.press(screen.getByTestId('my-listing-offer'));

    expect(await screen.findByTestId('charity-bags-0')).toHaveTextContent(/^⏳ 3 for Egyptian Food Bank at /);
    serve(offer({ sentToCharity: [automatic(3, COLLECTED)] }));
    await fireEvent.changeText(screen.getByTestId('vendor-code'), '123456');
    await fireEvent.press(screen.getByTestId('vendor-code-check'));
    await fireEvent.press(await screen.findByTestId('vendor-code-handover'));

    await waitFor(() =>
      expect(screen.getByTestId('charity-bags-0')).toHaveTextContent(/^✓ 3 collected by Egyptian Food Bank/),
    );
    expect(mocked.complete).toHaveBeenCalledWith('vendor-token', 'offer', '123456');
  });
});

describe('NFR-06 D-126 in Arabic', () => {
  test('NFR-06 D-126 the charity lines are in Arabic', async () => {
    mocked.getMe.mockResolvedValue({
      kind: 'ok',
      user: { id: 'v1', role: 'vendor', status: 'Approved', language: 'ar' },
    });
    await AsyncStorage.setItem('nowaste.language', 'ar');
    serve(offer({ sentToCharity: [automatic(3, COLLECTED)] }), DONATION);
    await openMyListings();
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${ar.myListings.tabPast}`) }));

    expect(screen.getByTestId('my-listing-charity-offer-0')).toHaveTextContent(
      /^✓ .+ استلمها Egyptian Food Bank \(غير مباعة، أُرسلت إلى جمعية خيرية تلقائيًا\)$/,
    );
  });
});
