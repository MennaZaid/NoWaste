// D-124 the AI assistant on the app (US-36 FR-AST-01, US-37 FR-AST-02, E-AST-01, E-AST-02, NFR-06) and the food-type
// filter on the map (FR-RES-01). The consumer types or taps an example; the server's data is worded from the i18n texts;
// results are the same offer rows as the map; read aloud speaks only the summary with the phone's voice when switched
// on. The API, the location and expo-speech are mocked.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import {
  askAssistant,
  getMe,
  getNearbyOffers,
  getOffer,
  type AssistantReply,
  type Offer,
  type Reservation,
} from '@/api/client';
import { TOKEN_KEY } from '@/auth/tokenStorage';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  isServerHealthy: jest.fn().mockResolvedValue(true),
  logout: jest.fn().mockResolvedValue(undefined),
  getMe: jest.fn(),
  updateMyLanguage: jest.fn().mockResolvedValue(true),
  getNearbyOffers: jest.fn(),
  getOffer: jest.fn(),
  askAssistant: jest.fn(),
  getNoShowStanding: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
  downloadListingPhoto: jest.fn().mockResolvedValue(null),
  // D-121 / D-117 (Menna, US-34, US-29): the consumer home now shows the bell and the waitlist banner.
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));

jest.mock('expo-speech', () => ({
  speak: jest.fn(),
  stop: jest.fn().mockResolvedValue(undefined),
}));

const store = (SecureStore as unknown as { __secureStore: Map<string, string> }).__secureStore;
const mocked = {
  getMe: jest.mocked(getMe),
  nearby: jest.mocked(getNearbyOffers),
  offer: jest.mocked(getOffer),
  ask: jest.mocked(askAssistant),
  speak: jest.mocked(Speech.speak),
  permission: jest.mocked(Location.requestForegroundPermissionsAsync),
  position: jest.mocked(Location.getCurrentPositionAsync),
};

const HERE = { latitude: 30.0381, longitude: 31.2122 };
const RADIUS = { km: 10, defaultKm: 10, minKm: 1, maxKm: 50, stepKm: 1 };

function offer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: 'o1',
    nameAr: null,
    nameEn: 'Baladi bread',
    descriptionAr: null,
    descriptionEn: 'Fresh bread',
    sourceLanguage: 'en',
    foodType: 'Bread',
    foodCategory: 'bread_and_baked_goods',
    isQuickPost: false,
    bagsAvailable: 3,
    originalValue: 60,
    price: 30,
    pickupStart: '2026-11-01T11:00:00.000Z',
    pickupEnd: '2026-11-01T13:00:00.000Z',
    distanceMeters: 800,
    place: {
      key: 'b1',
      branchId: 'b1',
      shopName: 'Fatma Bakery',
      branchName: 'Fatma Bakery',
      address: '12 Tahrir Street, Dokki',
      latitude: 30.04,
      longitude: 31.21,
    },
    ...overrides,
  };
}

const BREAD = offer();
const CAKE = offer({ id: 'o2', nameEn: 'Cake', price: 45, bagsAvailable: 1 });

const RESULTS: AssistantReply = {
  kind: 'results',
  filters: { foodCategory: 'bread_and_baked_goods', maxPrice: 50, pickupBy: null, radiusKm: 10 },
  offers: [BREAD, CAKE],
};

function reply(value: AssistantReply) {
  return { kind: 'ok' as const, reply: value };
}

function signedIn(language: 'en' | 'ar' = 'en') {
  store.set(TOKEN_KEY, 'consumer-token');
  mocked.getMe.mockResolvedValue({
    kind: 'ok',
    user: { id: 'c1', role: 'consumer', status: 'Active', language },
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  store.clear();
  for (const fn of Object.values(mocked)) fn.mockReset();
  signedIn();
  mocked.permission.mockResolvedValue({ status: 'granted' } as Location.LocationPermissionResponse);
  mocked.position.mockResolvedValue({ coords: HERE } as Location.LocationObject);
  mocked.nearby.mockImplementation((_token, query) =>
    Promise.resolve({ kind: 'ok', radius: { ...RADIUS, km: query.radiusKm ?? 10 }, offers: [BREAD] }),
  );
  mocked.offer.mockResolvedValue({ kind: 'ok', offer: { ...BREAD, distanceMeters: null } });
  mocked.ask.mockResolvedValue(reply(RESULTS));
});

/** Opens the assistant from the consumer home, as a consumer does. */
async function openAssistant() {
  const app = await renderApp('/home');
  await screen.findByTestId('home-consumer');
  await fireEvent.press(await screen.findByRole('button', { name: AskLabel() }));
  await screen.findByTestId('assistant');
  return app;
}

const AskLabel = () => (screen.queryByText('اسأل المساعد') === null ? 'Ask the assistant' : 'اسأل المساعد');

async function type(words: string) {
  await fireEvent.changeText(screen.getByLabelText('Your request'), words);
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
}

const lastAsk = () => mocked.ask.mock.calls.at(-1)?.[1];

describe('FR-AST-01 D-124 typed search', () => {
  test('FR-AST-01 D-124 the map has an "Ask the assistant" button that opens the assistant with examples', async () => {
    const app = await renderApp('/home');
    await screen.findByTestId('home-consumer');

    await fireEvent.press(await screen.findByRole('button', { name: 'Ask the assistant' }));

    await waitFor(() => {
      expect(app.getPathname()).toBe('/assistant');
    });
    expect(await screen.findByRole('button', { name: 'Food near me' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'What is my pickup code?' })).toBeOnTheScreen();
  });

  test('FR-AST-01 D-124 an example sends its words with the location, and the results are offer rows with what was understood', async () => {
    const app = await openAssistant();

    await fireEvent.press(screen.getByRole('button', { name: 'Food under 50 pounds' }));

    expect(lastAsk()).toEqual({ text: 'Food under 50 pounds', ...HERE, recentOfferIds: [] });
    expect(
      await screen.findByText('Offers found: 2, within 10 km. First: Baladi bread, 30 EGP.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Searching for: Bread and baked goods · Up to 50 EGP · Within 10 km'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cake, 45 EGP' }));
    await waitFor(() => {
      expect(app.getPathname()).toBe('/offers/o2');
    });
  });

  test('FR-AST-01 D-124 typed words are sent trimmed; empty text is not sent', async () => {
    await openAssistant();

    await type('   ');
    expect(await screen.findByText('Type a request of up to 200 characters.')).toBeOnTheScreen();
    expect(mocked.ask).not.toHaveBeenCalled();

    await type('  bread near me  ');
    expect(lastAsk()).toMatchObject({ text: 'bread near me' });
    expect(await screen.findByText('bread near me')).toBeOnTheScreen();
  });

  test('FR-AST-01 D-124 no offers found says so', async () => {
    mocked.ask.mockResolvedValue(reply({ ...RESULTS, offers: [] } as AssistantReply));
    await openAssistant();

    await type('sushi');

    expect(
      await screen.findByText('No offers found within 10 km. Try another request or open the map.'),
    ).toBeOnTheScreen();
  });

  test('FR-AST-01 D-124 a request that is not understood asks to say it another way', async () => {
    mocked.ask.mockResolvedValue(reply({ kind: 'not_understood' }));
    await openAssistant();

    await type('tell me a joke');

    expect(
      await screen.findByText('Sorry, I did not understand. Try saying it another way, or tap an example.'),
    ).toBeOnTheScreen();
  });

  test('E-AST-02 D-124 when the assistant is unavailable it says so and opens the map', async () => {
    mocked.ask.mockResolvedValue({ kind: 'unavailable' });
    const app = await openAssistant();

    await type('bread');

    expect(await screen.findByTestId('assistant-unavailable')).toHaveTextContent(
      'The assistant is not available right now. You can still find food on the map.',
      { exact: false },
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Open the map' }));
    await waitFor(() => {
      expect(app.getPathname()).toBe('/home');
    });
  });
});

describe('FR-AST-02 D-124 questions about the offers shown and my reservations', () => {
  test('FR-AST-02 D-124 a question after a search sends the offers shown and words the answer', async () => {
    await openAssistant();
    await type('bread under 50');
    await screen.findByText('Offers found: 2, within 10 km. First: Baladi bread, 30 EGP.');
    mocked.ask.mockResolvedValue(reply({ kind: 'answer', about: 'bags_left', offer: CAKE }));

    await type('how many bags are left in the second one?');

    expect(lastAsk()).toMatchObject({ recentOfferIds: ['o1', 'o2'] });
    expect(await screen.findByText('Cake: bags left: 1.')).toBeOnTheScreen();
  });

  test('E-AST-01 D-124 when several offers could be meant, tapping one asks about that one', async () => {
    await openAssistant();
    await type('bread under 50');
    await screen.findByText('Offers found: 2, within 10 km. First: Baladi bread, 30 EGP.');
    mocked.ask.mockResolvedValueOnce(reply({ kind: 'choose', about: 'price', offers: [BREAD, CAKE] }));
    mocked.ask.mockResolvedValueOnce(reply({ kind: 'answer', about: 'price', offer: CAKE }));

    await type('how much is it?');
    const choice = await screen.findByTestId('assistant-reply-3');
    expect(within(choice).getByText('Which offer do you mean? Tap one.')).toBeOnTheScreen();
    await fireEvent.press(within(choice).getByRole('button', { name: 'Cake, 45 EGP' }));

    expect(lastAsk()).toMatchObject({ text: 'how much is it?', recentOfferIds: ['o2'] });
    expect(await screen.findByText('Cake: 45 EGP per bag.')).toBeOnTheScreen();
  });

  test('FR-AST-02 D-124 "my pickup code" shows the code, or when it will appear', async () => {
    const listing = {
      id: 'o1',
      nameAr: null,
      nameEn: 'Baladi bread',
      sourceLanguage: 'en' as const,
      price: 30,
      pickupStart: BREAD.pickupStart,
      pickupEnd: BREAD.pickupEnd,
      shopName: 'Fatma Bakery',
      address: '12 Tahrir Street, Dokki',
    };
    const reservation = (id: string, pickupCode: string | null, name: string): Reservation => ({
      id,
      method: 'no-card',
      status: 'Held',
      holdExpiresAt: null,
      slotStart: null,
      checkedIn: false,
      pickupCode,
      createdAt: '2026-11-01T10:00:00.000Z',
      listing: { ...listing, nameEn: name },
    });
    mocked.ask.mockResolvedValue(
      reply({
        kind: 'reservations',
        reservations: [reservation('r1', '123456', 'Baladi bread'), reservation('r2', null, 'Cake')],
      }),
    );
    await openAssistant();

    await fireEvent.press(screen.getByRole('button', { name: 'What is my pickup code?' }));

    expect(
      await screen.findByText(
        'Baladi bread: your pickup code is 123456. Cake: your pickup code appears when your pickup time starts.',
      ),
    ).toBeOnTheScreen();
  });

  test('FR-AST-02 D-124 a question before any search asks to search first', async () => {
    mocked.ask.mockResolvedValue(reply({ kind: 'needs_offer' }));
    await openAssistant();

    await type('how much is it?');

    expect(
      await screen.findByText('Search for food first, then ask about one of the offers.'),
    ).toBeOnTheScreen();
  });
});

describe('FR-AST-02 D-124 read aloud when the consumer chooses', () => {
  test('FR-AST-02 D-124 answers are not read aloud until the switch is on', async () => {
    await openAssistant();

    await type('bread');
    await screen.findByText('Offers found: 2, within 10 km. First: Baladi bread, 30 EGP.');

    expect(screen.getByLabelText('Read answers aloud')).toHaveProp('value', false);
    expect(mocked.speak).not.toHaveBeenCalled();
  });

  test('FR-AST-02 D-124 with the switch on, only the summary is spoken, in English; the choice is saved', async () => {
    await openAssistant();

    await fireEvent(screen.getByLabelText('Read answers aloud'), 'valueChange', true);
    await type('bread');

    await waitFor(() => {
      expect(mocked.speak).toHaveBeenCalledWith(
        'Offers found: 2, within 10 km. First: Baladi bread, 30 EGP.',
        { language: 'en-US' },
      );
    });
    expect(await AsyncStorage.getItem('nowaste.readAloud')).toBe('on');
  });
});

describe('NFR-06 D-124 the assistant in Arabic', () => {
  test('NFR-06 D-124 Arabic examples, an Arabic answer read in Arabic, right-to-left', async () => {
    await AsyncStorage.setItem('nowaste.language', 'ar');
    await AsyncStorage.setItem('nowaste.readAloud', 'on');
    signedIn('ar');
    await openAssistant();

    await fireEvent.press(await screen.findByRole('button', { name: 'أكل بأقل من ٥٠ جنيه' }));

    expect(lastAsk()).toMatchObject({ text: 'أكل بأقل من ٥٠ جنيه' });
    await waitFor(() => {
      expect(mocked.speak).toHaveBeenCalledWith(expect.stringContaining('العروض الموجودة: ٢'), {
        language: 'ar-EG',
      });
    });
    expect(screen.getByTestId('assistant-reply-1')).toHaveTextContent('العروض الموجودة: ٢، في نطاق ١٠ كم.', {
      exact: false,
    });
    expect(screen.getByTestId('assistant')).toHaveStyle({ direction: 'rtl' });
  });
});

describe('FR-RES-01 D-124 the food type filter on the map', () => {
  test('FR-RES-01 D-124 choosing a food type and Apply loads only that type', async () => {
    await renderApp('/home');
    await screen.findByTestId('home-consumer');
    await screen.findByTestId('offer-o1');

    await fireEvent.press(screen.getByTestId('offers-chip-food'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Bread and baked goods' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => {
      expect(mocked.nearby.mock.calls.at(-1)?.[1]).toEqual({
        ...HERE,
        radiusKm: 10,
        foodCategory: 'bread_and_baked_goods',
      });
    });
    expect(screen.getByTestId('offers-chip-food')).toHaveTextContent('Bread and baked goods', {
      exact: false,
    });
  });
});
