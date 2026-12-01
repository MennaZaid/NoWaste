// Screens above the keyboard (Maryam, 2026-12-01): while typing, a form screen ends right above the keyboard and the
// field being typed in is scrolled into sight, on Android too (Expo draws the app edge to edge, so the window does not
// shrink). The keyboard's overlap is measured on the phone (D-130); here the test says how much it covers.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { screen } from 'expo-router/testing-library';
import { scrollToShowField } from '@/components/Screen';
import { useKeyboardOverlap } from '@/components/useKeyboardOverlap';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  readNotifications: jest.fn().mockResolvedValue(true),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
  isServerHealthy: jest.fn().mockResolvedValue(true),
  registerConsumer: jest.fn(),
  login: jest.fn(),
}));

jest.mock('@/components/useKeyboardOverlap', () => ({
  ...jest.requireActual<typeof import('@/components/useKeyboardOverlap')>('@/components/useKeyboardOverlap'),
  useKeyboardOverlap: jest.fn(() => 0),
}));

const keyboard = jest.mocked(useKeyboardOverlap);

beforeEach(async () => {
  await AsyncStorage.clear();
  keyboard.mockReturnValue(0);
});

describe('NFR-06 IF-UI-06 form screens stay above the keyboard', () => {
  test('NFR-06 with the keyboard open, the Register form ends right above it', async () => {
    keyboard.mockReturnValue(310);
    await renderApp('/register');
    await screen.findByText('Sign up with your email address or your mobile number.');

    expect(screen.getByTestId('screen-keyboard-area')).toHaveStyle({ paddingBottom: 310 });
  });

  test('NFR-06 with the keyboard open, the Log in form (green top) ends right above it', async () => {
    keyboard.mockReturnValue(280);
    await renderApp('/login');
    await screen.findByLabelText('Email address or mobile number');

    expect(screen.getByTestId('screen-keyboard-area')).toHaveStyle({ paddingBottom: 280 });
  });

  test('NFR-06 with the keyboard closed, nothing is added', async () => {
    await renderApp('/register');
    await screen.findByText('Sign up with your email address or your mobile number.');

    expect(screen.getByTestId('screen-keyboard-area')).toHaveStyle({ paddingBottom: 0 });
  });

  test('NFR-06 a field under the keyboard is scrolled up to just above it; a field in sight is not moved', () => {
    // Field bottom 700, keyboard top 500: scroll 200 plus the 24-point margin.
    expect(scrollToShowField(700, 500)).toBe(224);
    expect(scrollToShowField(400, 500)).toBe(0);
    expect(scrollToShowField(480, 500)).toBe(4);
  });
});
