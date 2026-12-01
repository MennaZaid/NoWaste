// Welcome and Sign up as (D-135, the mockups' order; the role selection of D-30 moved from Welcome to Sign up as):
// Welcome has Log in and Sign up; Sign up opens Sign up as, where the user chooses Consumer, Vendor, Partner or
// Administrator, then Continue opens the matching form. Administrators only log in (SRS 2.7). Log in opens the
// Log in screen (US-04), whose "Create an account" opens Sign up as.
// Covers FR-ACC-01, FR-ACC-02, FR-ACC-03, FR-ACC-09, IF-UI-02, IF-UI-03 and NFR-07a.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { fireEvent, screen } from 'expo-router/testing-library';
import { renderApp } from './helpers/renderApp';

jest.mock('@/api/client', () => ({
  getNotifications: jest.fn().mockResolvedValue({ kind: 'ok', notifications: [], unreadCount: 0 }),
  readNotifications: jest.fn().mockResolvedValue(true),
  getMyWaitlist: jest.fn().mockResolvedValue({ kind: 'ok', entries: [] }),
  getAutoCharity: jest.fn().mockResolvedValue({ kind: 'ok', optIn: false }),
  setAutoCharity: jest.fn().mockResolvedValue({ kind: 'ok', optIn: true }),
  getListingAutoOffer: jest.fn().mockResolvedValue({ kind: 'ok', offer: null }),
  getListingPartnerPickup: jest.fn().mockResolvedValue({ kind: 'ok', pickup: null }),
  isServerHealthy: jest.fn().mockResolvedValue(true),
  registerConsumer: jest.fn(),
  submitApplication: jest.fn(),
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { Balanced: 3 },
}));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest
    .mocked(Location.requestForegroundPermissionsAsync)
    .mockResolvedValue({ status: 'denied' } as Location.LocationPermissionResponse);
});

async function openWelcome() {
  const app = await renderApp('/');
  await screen.findByText('Good food, less waste');
  return app;
}

/** Welcome, then Sign up: the role selection. */
async function openSignUp() {
  const app = await openWelcome();
  await fireEvent.press(screen.getByTestId('welcome-signup'));
  await screen.findByText('Sign up as');
  return app;
}

async function chooseRole(name: string) {
  await fireEvent.press(screen.getByRole('radio', { name }));
}

describe('D-135 Welcome has Log in and Sign up', () => {
  test('D-135 Welcome shows the logo, the message, Log in and Sign up, and no role list', async () => {
    await openWelcome();

    expect(screen.getByLabelText('NoWaste logo')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Find surplus food near you at a lower price, and help keep good food from going to waste.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeOnTheScreen();
    expect(screen.queryByTestId('welcome-roles')).toBeNull();
  });

  test('FR-ACC-04 Log in on Welcome opens the Log in screen', async () => {
    const app = await openWelcome();
    await fireEvent.press(screen.getByTestId('welcome-login'));

    expect(await screen.findByLabelText('Email address or mobile number')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/login');
  });

  test('D-135 Create an account on the Log in screen opens Sign up as', async () => {
    const app = await openWelcome();
    await fireEvent.press(screen.getByTestId('welcome-login'));
    await fireEvent.press(await screen.findByTestId('login-create-account'));

    expect(await screen.findByText('Sign up as')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/signup');
  });
});

describe('D-30 D-135 Sign up as starts with the role selection', () => {
  test('FR-ACC-01 Sign up as shows the four roles, none chosen, and Continue cannot be pressed yet', async () => {
    await openSignUp();

    expect(screen.getByText('I am a')).toBeOnTheScreen();
    for (const name of ['Consumer', 'Vendor', 'Partner', 'Administrator']) {
      expect(screen.getByRole('radio', { name })).not.toBeChecked();
    }
    expect(screen.getByTestId('welcome-register')).toBeDisabled();
  });

  test.each(['Consumer', 'Vendor', 'Partner'])('FR-ACC-01 choosing %s enables Continue', async (role) => {
    await openSignUp();
    await chooseRole(role);

    expect(screen.getByRole('radio', { name: role })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  test('FR-ACC-01 Consumer, then Continue, opens the consumer form', async () => {
    const app = await openSignUp();
    await chooseRole('Consumer');
    await fireEvent.press(screen.getByTestId('welcome-register'));

    expect(
      await screen.findByText('Sign up with your email address or your mobile number.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Shop name')).toBeNull();
    expect(app.getPathname()).toBe('/register');
    expect(app.getSearchParams()).toEqual({ role: 'consumer' });
  });

  test('FR-ACC-02 Vendor, then Continue, opens the vendor form', async () => {
    const app = await openSignUp();
    await chooseRole('Vendor');
    await fireEvent.press(screen.getByTestId('welcome-register'));

    expect(await screen.findByLabelText('Shop name')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Organisation name')).toBeNull();
    expect(app.getSearchParams()).toEqual({ role: 'vendor' });
  });

  test('FR-ACC-03 Partner, then Continue, opens the partner form with Charity or Composting', async () => {
    await openSignUp();
    await chooseRole('Partner');
    await fireEvent.press(screen.getByTestId('welcome-register'));

    expect(await screen.findByLabelText('Organisation name')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Charity partner' })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Composting partner' })).toBeOnTheScreen();
    expect(screen.getByTestId('food-types')).toBeOnTheScreen();
  });

  test('SRS 2.7 Administrator shows only Log in, with a note that the team creates admin accounts', async () => {
    await openSignUp();
    await chooseRole('Administrator');

    expect(screen.queryByTestId('welcome-register')).toBeNull();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Administrator accounts are created by the NoWaste team. You cannot register one in the app.',
      ),
    ).toBeOnTheScreen();
  });

  test('FR-ACC-04 Log in after choosing Administrator opens the Log in screen', async () => {
    const app = await openSignUp();
    await chooseRole('Administrator');
    await fireEvent.press(screen.getByTestId('welcome-login'));

    expect(await screen.findByLabelText('Email address or mobile number')).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/login');
  });

  test('D-30 changing the role from Administrator to Vendor brings Continue back and hides the note', async () => {
    await openSignUp();
    await chooseRole('Administrator');
    await chooseRole('Vendor');

    expect(screen.getByTestId('welcome-register')).toBeOnTheScreen();
    expect(screen.queryByText(/Administrator accounts are created/)).toBeNull();
  });

  test('D-30 a Register screen opened without a role shows the consumer form', async () => {
    await renderApp('/register?role=unknown');

    expect(
      await screen.findByText('Sign up with your email address or your mobile number.'),
    ).toBeOnTheScreen();
  });
});

describe('NFR-06 IF-UI-03 Welcome and the role selection in Arabic', () => {
  test('NFR-06 the roles and buttons are in Arabic and the screens are right-to-left', async () => {
    await openWelcome();
    await fireEvent.press(screen.getByRole('button', { name: 'العربية' }));
    expect(await screen.findByText('أكل طيب، هدر أقل')).toBeOnTheScreen();
    expect(screen.getByTestId('screen-root')).toHaveStyle({ direction: 'rtl' });

    await fireEvent.press(screen.getByTestId('welcome-signup'));
    expect(await screen.findByText('أنا')).toBeOnTheScreen();
    for (const name of ['مستهلك', 'بائع', 'شريك', 'مسؤول']) {
      expect(screen.getByRole('radio', { name })).toBeOnTheScreen();
    }
    await chooseRole('مسؤول');
    expect(screen.getByRole('button', { name: 'تسجيل الدخول' })).toBeOnTheScreen();
    for (const root of screen.getAllByTestId('screen-root')) {
      expect(root).toHaveStyle({ direction: 'rtl' });
    }
  });

  test('NFR-07a every role has a label and a hint that says what it is for', async () => {
    await openSignUp();

    for (const name of ['Consumer', 'Vendor', 'Partner', 'Administrator']) {
      const option = screen.getByRole('radio', { name });
      expect(typeof option.props.accessibilityHint).toBe('string');
      expect(option.props.accessibilityHint).not.toBe('');
    }
  });
});
