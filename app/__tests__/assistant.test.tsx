// The AI assistant on the app as a grounded chat (decision D-127, replacing the D-124 screen; US-36 FR-AST-01, US-37
// FR-AST-02, E-AST-02, NFR-05a, NFR-06) and the food-type filter on the map (FR-RES-01, D-124). The consumer types or
// taps an example; the app sends the conversation so far and the offers already shown; the model's words are labelled
// an AI answer, with "check the details", and the offers it is about are the same offer rows as the map. D-130: no
// read aloud; the text box is lifted above the keyboard; New chat; Try again. The API and the location are mocked.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as Location from 'expo-location';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import {
  chatWithAssistant,
  getMe,
  getNearbyOffers,
  getOffer,
  type ChatReply,
  type Offer,
} from '@/api/client';
import { TOKEN_KEY } from '@/auth/tokenStorage';
import { keyboardOverlap, useKeyboardOverlap } from '@/components/useKeyboardOverlap';
import en from '../src/i18n/en.json';
import ar from '../src/i18n/ar.json';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  isServerHealthy: jest.fn().mockResolvedValue(true),
  logout: jest.fn().mockResolvedValue(undefined),
  getMe: jest.fn(),
  updateMyLanguage: jest.fn().mockResolvedValue(true),
  getNearbyOffers: jest.fn(),
  getOffer: jest.fn(),
  // D-129: the offer page also loads the shop's reviews.
  getOfferReviews: jest
    .fn()
    .mockResolvedValue({ kind: 'ok', reviews: { average: null, count: 0, reviews: [] } }),
  chatWithAssistant: jest.fn(),
  getNoShowStanding: jest.fn().mockResolvedValue({ kind: 'unexpected' }),
  downloadListingPhoto: jest.fn().mockResolvedValue(null),
  // D-121 / D-117 (Menna, US-34, US-29): the consumer home shows the bell and the waitlist banner.
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));

// D-130: the keyboard's overlap is measured on the phone; here the test says how much the keyboard covers.
jest.mock('@/components/useKeyboardOverlap', () => ({
  ...jest.requireActual<typeof import('@/components/useKeyboardOverlap')>('@/components/useKeyboardOverlap'),
  useKeyboardOverlap: jest.fn(() => 0),
}));

const store = (SecureStore as unknown as { __secureStore: Map<string, string> }).__secureStore;
const mocked = {
  getMe: jest.mocked(getMe),
  nearby: jest.mocked(getNearbyOffers),
  offer: jest.mocked(getOffer),
  chat: jest.mocked(chatWithAssistant),
  keyboard: jest.mocked(useKeyboardOverlap),
  permission: jest.mocked(Location.requestForegroundPermissionsAsync),
  position: jest.mocked(Location.getCurrentPositionAsync),
};

const HERE = { latitude: 30.0381, longitude: 31.2122 };
const RADIUS = { km: 10, defaultKm: 10, minKm: 1, maxKm: 50, stepKm: 1 };

function offer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: 'o1',
    nameAr: null,
    nameEn: 'Cinnamon Roll',
    descriptionAr: null,
    descriptionEn: 'Fresh rolls',
    sourceLanguage: 'en',
    foodType: 'Bread',
    foodCategory: 'bread_and_baked_goods',
    isQuickPost: false,
    bagsAvailable: 3,
    originalValue: 60,
    price: 25,
    pickupStart: '2026-11-01T11:00:00.000Z',
    pickupEnd: '2026-11-01T13:00:00.000Z',
    distanceMeters: 800,
    place: {
      key: 'b1',
      branchId: 'b1',
      shopName: 'Maryam Bakery',
      branchName: 'Maryam Bakery',
      address: 'New Cairo',
      latitude: 30.04,
      longitude: 31.21,
    },
    ...overrides,
  };
}

const ROLL = offer();
const SALAD = offer({ id: 'o2', nameEn: 'Grilled Chicken Salad', price: 60, bagsAvailable: 2 });

const answer = (text: string, offers: Offer[] = []): { kind: 'ok'; reply: ChatReply } => ({
  kind: 'ok',
  reply: { kind: 'answer', text, offers },
});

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
    Promise.resolve({ kind: 'ok', radius: { ...RADIUS, km: query.radiusKm ?? 10 }, offers: [ROLL] }),
  );
  mocked.offer.mockResolvedValue({ kind: 'ok', offer: { ...ROLL, distanceMeters: null } });
  mocked.chat.mockResolvedValue(answer('Cinnamon Roll is 25 EGP, pickup until 13:00.', [ROLL]));
  mocked.keyboard.mockReturnValue(0);
});

/** Opens the assistant from the consumer home, as a consumer does. */
async function openAssistant() {
  const app = await renderApp('/home');
  await screen.findByTestId('home-consumer');
  await fireEvent.press(await screen.findByRole('button', { name: askLabel() }));
  await screen.findByTestId('assistant');
  return app;
}

const askLabel = () =>
  screen.queryByText(ar.assistant.open) === null ? en.assistant.open : ar.assistant.open;

async function type(words: string) {
  await fireEvent.changeText(screen.getByLabelText(en.assistant.textLabel), words);
  await fireEvent.press(screen.getByRole('button', { name: en.assistant.send }));
}

const lastChat = () => mocked.chat.mock.calls.at(-1)?.[1];

describe('FR-AST-01 D-127 the chat', () => {
  test('FR-AST-01 D-127 the map has an "Ask the assistant" button that opens the chat with examples', async () => {
    const app = await renderApp('/home');
    await screen.findByTestId('home-consumer');

    await fireEvent.press(await screen.findByRole('button', { name: en.assistant.open }));

    await waitFor(() => {
      expect(app.getPathname()).toBe('/assistant');
    });
    expect(await screen.findByRole('button', { name: en.assistant.starters.nearMe })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: en.assistant.starters.myCode })).toBeOnTheScreen();
  });

  test('FR-AST-01 NFR-05a D-127 a message is answered in the AI’s words, labelled, with the real offer cards', async () => {
    const app = await openAssistant();

    await type('Cinnamon');

    expect(lastChat()).toEqual({
      messages: [{ role: 'user', text: 'Cinnamon' }],
      ...HERE,
      shownOfferIds: [],
    });
    expect(await screen.findByText('Cinnamon Roll is 25 EGP, pickup until 13:00.')).toBeOnTheScreen();
    expect(screen.getByTestId('assistant-ai-label-1')).toHaveTextContent(en.assistant.aiLabel);
    expect(screen.getByText(en.assistant.checkDetails)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cinnamon Roll, 25 EGP' }));
    await waitFor(() => {
      expect(app.getPathname()).toBe('/offers/o1');
    });
  });

  test('FR-AST-02 D-127 the next message sends the conversation so far and the offers already shown', async () => {
    await openAssistant();
    await type('Cinnamon');
    await screen.findByText('Cinnamon Roll is 25 EGP, pickup until 13:00.');
    mocked.chat.mockResolvedValue(answer('The salad is 60 EGP, the roll 25 EGP.', [SALAD, ROLL]));

    await type('What is the difference with the salad?');

    expect(lastChat()).toEqual({
      messages: [
        { role: 'user', text: 'Cinnamon' },
        { role: 'assistant', text: 'Cinnamon Roll is 25 EGP, pickup until 13:00.' },
        { role: 'user', text: 'What is the difference with the salad?' },
      ],
      ...HERE,
      shownOfferIds: ['o1'],
    });
    expect(await screen.findByText('The salad is 60 EGP, the roll 25 EGP.')).toBeOnTheScreen();
  });

  test('FR-AST-01 D-127 an example is sent as a message; empty text is not sent', async () => {
    await openAssistant();

    await type('   ');
    expect(mocked.chat).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: en.assistant.starters.cheap }));
    expect(lastChat()).toMatchObject({ messages: [{ role: 'user', text: en.assistant.starters.cheap }] });
  });

  test('NFR-05 D-127 an answer the server did not show is replaced by a fixed text, with the offer cards', async () => {
    mocked.chat.mockResolvedValue({ kind: 'ok', reply: { kind: 'filtered', offers: [ROLL] } });
    await openAssistant();

    await type('Is it ok to eat?');

    expect(await screen.findByText(en.assistant.filtered)).toBeOnTheScreen();
    expect(screen.queryByTestId('assistant-ai-label-1')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cinnamon Roll, 25 EGP' })).toBeOnTheScreen();
  });

  test('FR-AST-01 D-127 no words from the AI asks to say it another way', async () => {
    mocked.chat.mockResolvedValue({ kind: 'ok', reply: { kind: 'not_understood', offers: [] } });
    await openAssistant();

    await type('hmm');

    expect(await screen.findByText(en.assistant.notUnderstood)).toBeOnTheScreen();
  });

  test('E-AST-02 D-127 when the assistant is unavailable it says so and opens the map', async () => {
    mocked.chat.mockResolvedValue({ kind: 'unavailable' });
    const app = await openAssistant();

    await type('bread');

    expect(await screen.findByText(en.assistant.unavailable)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: en.assistant.openMap }));
    await waitFor(() => {
      expect(app.getPathname()).toBe('/home');
    });
  });
});

describe('FR-AST-01 D-130 the chat screen', () => {
  test('FR-AST-02 D-130 there is no read-aloud switch', async () => {
    await openAssistant();
    await type('Cinnamon');
    await screen.findByText('Cinnamon Roll is 25 EGP, pickup until 13:00.');

    expect(screen.queryByRole('switch')).toBeNull();
    expect(JSON.stringify(en.assistant)).not.toMatch(/aloud|hear/i);
  });

  test('FR-AST-01 D-130 the text box is lifted above the keyboard by the part the keyboard covers', async () => {
    mocked.keyboard.mockReturnValue(320);
    await openAssistant();

    expect(screen.getByTestId('assistant')).toHaveStyle({ paddingBottom: 320 });
    expect(screen.getByLabelText(en.assistant.textLabel)).toBeOnTheScreen();
  });

  test('FR-AST-01 D-130 only the covered part counts, and nothing when the keyboard is below the screen', () => {
    expect(keyboardOverlap(800, 500)).toBe(300);
    expect(keyboardOverlap(480, 500)).toBe(0);
  });

  test('FR-AST-01 D-130 "Thinking…" shows while the answer comes', async () => {
    let finish: (value: Awaited<ReturnType<typeof chatWithAssistant>>) => void = () => undefined;
    mocked.chat.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await openAssistant();

    await type('Cinnamon');

    expect(await screen.findByText(en.assistant.thinking)).toBeOnTheScreen();
    finish(answer('Cinnamon Roll is 25 EGP.', [ROLL]));
    expect(await screen.findByText('Cinnamon Roll is 25 EGP.')).toBeOnTheScreen();
    expect(screen.queryByText(en.assistant.thinking)).toBeNull();
  });

  test('FR-AST-02 D-130 New chat forgets the conversation and the offers shown', async () => {
    await openAssistant();
    await type('Cinnamon');
    await screen.findByText('Cinnamon Roll is 25 EGP, pickup until 13:00.');

    await fireEvent.press(screen.getByRole('button', { name: en.assistant.newChat }));

    expect(screen.queryByText('Cinnamon Roll is 25 EGP, pickup until 13:00.')).toBeNull();
    expect(screen.getByRole('button', { name: en.assistant.starters.nearMe })).toBeOnTheScreen();
    await type('Bread?');
    expect(lastChat()).toEqual({ messages: [{ role: 'user', text: 'Bread?' }], ...HERE, shownOfferIds: [] });
  });

  test('E-AST-02 D-131 when the AI is only busy, it says how long to wait, and Try again sends it again', async () => {
    mocked.chat.mockResolvedValueOnce({ kind: 'busy', retryAfterSeconds: 12 });
    await openAssistant();
    await type('Cinnamon');

    await screen.findByTestId('assistant-busy-notice');
    expect(screen.getByText('The assistant is busy right now. Try again in 12 seconds.')).toBeOnTheScreen();
    expect(screen.queryByText(en.assistant.unavailable)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: en.assistant.tryAgain }));
    expect(await screen.findByText('Cinnamon Roll is 25 EGP, pickup until 13:00.')).toBeOnTheScreen();
  });

  test('E-AST-02 D-130 a message that failed is sent again with Try again, and shown once', async () => {
    mocked.chat.mockResolvedValueOnce({ kind: 'unreachable' });
    await openAssistant();
    await type('Cinnamon');

    await fireEvent.press(await screen.findByRole('button', { name: en.assistant.tryAgain }));

    expect(await screen.findByText('Cinnamon Roll is 25 EGP, pickup until 13:00.')).toBeOnTheScreen();
    expect(mocked.chat).toHaveBeenCalledTimes(2);
    expect(lastChat()).toMatchObject({ messages: [{ role: 'user', text: 'Cinnamon' }] });
    expect(screen.getAllByText('Cinnamon')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: en.assistant.tryAgain })).toBeNull();
  });
});

describe('NFR-06 D-127 the assistant in Arabic', () => {
  test('NFR-06 D-127 Arabic examples, an Arabic answer, right-to-left', async () => {
    await AsyncStorage.setItem('nowaste.language', 'ar');
    signedIn('ar');
    mocked.chat.mockResolvedValue(answer('السينابون بـ ٢٥ جنيه.', [ROLL]));
    await openAssistant();

    await fireEvent.press(await screen.findByRole('button', { name: ar.assistant.starters.cheap }));

    expect(lastChat()).toMatchObject({ messages: [{ role: 'user', text: ar.assistant.starters.cheap }] });
    expect(await screen.findByText('السينابون بـ ٢٥ جنيه.')).toBeOnTheScreen();
    expect(screen.getByTestId('assistant-ai-label-1')).toHaveTextContent(ar.assistant.aiLabel);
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
