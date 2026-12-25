import * as decide from '@nomad/api-decide';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Apple from 'expo-apple-authentication';
import * as SecureStore from 'expo-secure-store';
import { renderRouter } from 'expo-router/testing-library';
import { Keyboard } from 'react-native';
import { GoogleAuth } from 'react-native-google-auth';

import { useAuth } from '../auth/store';
import { useMakeIntent } from '../make/intentStore';
import { apiError, gen, session } from '../test-utils/genAuthMock';
import { signInRoutes } from '../test-utils/signInRoutes';

jest.mock('@nomad/api-decide', () => ({
  searchSongs: jest.fn(),
  popularSongs: jest.fn(async () => []),
  pingSearch: jest.fn(async () => true),
  getSongDetail: jest.fn(),
  logSearchEvent: jest.fn(async () => {}),
  configureClient: jest.fn(),
}));
jest.mock('@nomad/api-gen', () => ({
  ...jest.requireActual('@nomad/api-gen'),
  sendCode: jest.fn(),
  verifyCode: jest.fn(),
  exchangeGoogleToken: jest.fn(),
  exchangeAppleToken: jest.fn(),
  getMe: jest.fn(),
}));
jest.mock('../config', () => ({
  ...jest.requireActual('../config'),
  APPLE_SIGNIN_ENABLED: true,
  fakeSocialEnabled: jest.fn(() => false),
}));

const config = jest.requireMock('../config') as { fakeSocialEnabled: jest.Mock };
const google = GoogleAuth as jest.Mocked<typeof GoogleAuth>;
const apple = Apple as jest.Mocked<typeof Apple>;

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  await useAuth.getState().signOut();
  useMakeIntent.getState().set({ artist: 'Lionel Richie', title: 'Starlight', source: 'typed', editedFields: [], createdAt: Date.now() });
  config.fakeSocialEnabled.mockReturnValue(false);
  apple.isAvailableAsync.mockResolvedValue(true);
  gen.sendCode.mockResolvedValue(undefined);
  gen.verifyCode.mockImplementation(async (email) => session(email));
  gen.exchangeGoogleToken.mockResolvedValue(session('g@example.com'));
  gen.getMe.mockResolvedValue({ email: 'g@example.com', credits: 1 });
  (decide.getSongDetail as jest.Mock).mockResolvedValue({
    song: { artist: 'Adele', title: 'Hello', song_key: 'adele|hello', popularity: 90, karaoke: true },
    versions: [],
  });
});

const openSheet = () => renderRouter(signInRoutes(), { initialUrl: '/sign-in?returnTo=/make/new' });

it('is titled with the song being made and offers Google, Apple and email', async () => {
  openSheet();
  // The song title is bidi-isolated, so a Latin title stays in one piece inside an Arabic sentence.
  expect(await screen.findByText('Sign in to make \u2068Starlight\u2069')).toBeTruthy();
  expect(screen.getByText('Continue with Google')).toBeTruthy();
  expect(screen.getByText('Continue with email')).toBeTruthy();
  expect(await screen.findByText('Continue with Apple')).toBeTruthy();
  expect(screen.queryByTestId('signin-fake-email')).toBeNull();
});

it('hides Apple when appleAvailable() is false, and names no song without a fresh intent', async () => {
  apple.isAvailableAsync.mockResolvedValue(false);
  useMakeIntent.getState().set({ artist: 'A', title: 'Old', source: 'typed', editedFields: [], createdAt: Date.now() - 31 * 60 * 1000 });
  openSheet();
  expect(await screen.findByText('Sign in to make karaoke videos')).toBeTruthy();
  await waitFor(() => expect(apple.isAvailableAsync).toHaveBeenCalled());
  expect(screen.queryByTestId('signin-apple')).toBeNull();
});

it.each([
  ['/me', 'Sign in to keep your songs', 'Your history, setlists and voice, on any device.'],
  ['/discover', 'Sign in to get your picks', "We'll remember what you like and what you've sung."],
  ['/tonight/join?t=2121', 'Sign in to join tonight', "Request songs and get told when you're up. Every song you sing is saved for you."],
  ['/(tabs)/make', 'Sign in to make karaoke videos', 'Same account as nomadkaraoke.com. New here? Your first video is free.'],
  ['/credits', 'Sign in to buy credits', 'Same account and credits as nomadkaraoke.com.'],
  ['/song/x', 'Sign in to Nomad Karaoke', 'Same account as nomadkaraoke.com.'],
])('the title and body follow the reason: %s', async (returnTo, title, body) => {
  // A fresh make intent is held, but only the make flow's sheet names the song.
  renderRouter(signInRoutes(), { initialUrl: `/sign-in?returnTo=${encodeURIComponent(returnTo)}` });
  expect(await screen.findByTestId('signin-title')).toHaveTextContent(title);
  expect(screen.getByTestId('signin-body')).toHaveTextContent(body);
  expect(screen.queryByText(/Sign in to make .*Starlight/)).toBeNull();
});

it('has a close button that leaves the sheet, and no Apple relay note on it', async () => {
  const app = renderRouter(signInRoutes(), { initialUrl: '/me' });
  fireEvent.press(await screen.findByTestId('me-signin'));
  const close = await screen.findByTestId('signin-close');
  expect(close.props.accessibilityLabel).toBe('Close');
  expect(await screen.findByText('Continue with Apple')).toBeTruthy();
  expect(screen.queryByText(/hide your email/i)).toBeNull();
  fireEvent.press(close);
  await waitFor(() => expect(app.getPathname()).toBe('/me'));
  expect(useAuth.getState().state.status).toBe('signedOut');
});

it('Apple with a hidden email: the relay note shows after sign-in, and only then', async () => {
  config.fakeSocialEnabled.mockReturnValue(true);
  gen.exchangeAppleToken.mockResolvedValueOnce(session('x1@privaterelay.appleid.com'));
  openSheet();
  fireEvent.changeText(await screen.findByTestId('signin-fake-email'), 'tester@example.com');
  const appleButton = await screen.findByTestId('signin-apple');
  await act(async () => fireEvent.press(appleButton));
  expect(await screen.findByTestId('make-stub')).toBeTruthy();
  expect(await screen.findByTestId('signin-relay-note')).toHaveTextContent(/not linked to an existing nomadkaraoke.com account/);
});

it('Apple with a shared email shows no relay note', async () => {
  config.fakeSocialEnabled.mockReturnValue(true);
  gen.exchangeAppleToken.mockResolvedValueOnce(session('me@icloud.com'));
  openSheet();
  fireEvent.changeText(await screen.findByTestId('signin-fake-email'), 'tester@example.com');
  const appleButton = await screen.findByTestId('signin-apple');
  await act(async () => fireEvent.press(appleButton));
  expect(await screen.findByTestId('make-stub')).toBeTruthy();
  expect(screen.queryByTestId('signin-relay-note')).toBeNull();
});

it('email → code → signed in → back in the make flow, with the keyboard put away', async () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  const app = openSheet();
  fireEvent.press(await screen.findByTestId('signin-email-start'));
  fireEvent.changeText(await screen.findByTestId('signin-email'), 'Me@Example.com');
  await act(async () => fireEvent.press(screen.getByTestId('signin-send')));
  expect(await screen.findByText('We sent a 6-digit code to \u2068me@example.com\u2069.')).toBeTruthy();
  // Typing the 6th digit submits (as does one-time-code autofill).
  await act(async () => fireEvent.changeText(screen.getByTestId('signin-code'), '123456'));
  expect(await screen.findByTestId('make-stub')).toBeTruthy();
  expect(app.getPathname()).toBe('/make/new');
  expect(gen.verifyCode).toHaveBeenCalledWith('me@example.com', '123456');
  expect(useAuth.getState().getToken()).toBe('tok-me@example.com');
  expect(useMakeIntent.getState().get()).toMatchObject({ title: 'Starlight' });
  // The code field had the keyboard up; Android keeps it over the destination unless it's dismissed.
  expect(dismiss).toHaveBeenCalled();
  dismiss.mockRestore();
});

it('email errors: invalid address, throttled sends, disposable inboxes', async () => {
  renderRouter(signInRoutes(), { initialUrl: '/sign-in/email?returnTo=/make/new' });
  fireEvent.changeText(await screen.findByTestId('signin-email'), 'nope');
  await act(async () => fireEvent.press(screen.getByTestId('signin-send')));
  expect(screen.getByTestId('signin-error')).toHaveTextContent('Enter a valid email address.');

  fireEvent.changeText(screen.getByTestId('signin-email'), 'me@example.com');
  gen.sendCode.mockRejectedValueOnce(apiError(429, 'too_many_codes'));
  await act(async () => fireEvent.press(screen.getByTestId('signin-send')));
  expect(screen.getByTestId('signin-error')).toHaveTextContent('Too many codes requested, try again in a bit');

  gen.sendCode.mockRejectedValueOnce(apiError(422, 'Disposable email addresses are not allowed'));
  await act(async () => fireEvent.press(screen.getByTestId('signin-send')));
  expect(screen.getByTestId('signin-error')).toHaveTextContent(/temporary email address/);
});

it('Google cancelled → stays on the sheet with no error', async () => {
  google.signIn.mockResolvedValueOnce({ type: 'cancelled' } as never);
  const app = openSheet();
  await act(async () => fireEvent.press(await screen.findByTestId('signin-google')));
  expect(app.getPathname()).toBe('/sign-in');
  expect(screen.queryByTestId('signin-error')).toBeNull();
  expect(useAuth.getState().state.status).toBe('signedOut');
});

it('Google success → session stored → make flow', async () => {
  google.signIn.mockResolvedValueOnce({ type: 'success', data: { idToken: 'gid' } } as never);
  const app = openSheet();
  await act(async () => fireEvent.press(await screen.findByTestId('signin-google')));
  expect(await screen.findByTestId('make-stub')).toBeTruthy();
  expect(app.getPathname()).toBe('/make/new');
  expect(gen.exchangeGoogleToken).toHaveBeenCalledWith('gid', 'en');
  expect(useAuth.getState().getToken()).toBe('tok-g@example.com');
  expect(SecureStore.setItemAsync).toHaveBeenCalled();
});

it('Google refused by gen → error on the sheet', async () => {
  google.signIn.mockResolvedValueOnce({ type: 'success', data: { idToken: 'gid' } } as never);
  gen.exchangeGoogleToken.mockRejectedValueOnce(apiError(401, 'invalid_token'));
  openSheet();
  await act(async () => fireEvent.press(await screen.findByTestId('signin-google')));
  expect(await screen.findByTestId('signin-error')).toHaveTextContent("Couldn't sign in with Google. Try again, or continue with email.");
});

it('fake mode: a test email field, and Google sends fake:<email>', async () => {
  config.fakeSocialEnabled.mockReturnValue(true);
  openSheet();
  fireEvent.changeText(await screen.findByTestId('signin-fake-email'), 'tester@example.com');
  await act(async () => fireEvent.press(screen.getByTestId('signin-google')));
  expect(await screen.findByTestId('make-stub')).toBeTruthy();
  expect(gen.exchangeGoogleToken).toHaveBeenCalledWith('fake:tester@example.com', 'en');
  expect(google.signIn).not.toHaveBeenCalled();
});

it('fake mode shows Apple even where the device has no Apple sign-in, and sends fake:<email>', async () => {
  config.fakeSocialEnabled.mockReturnValue(true);
  apple.isAvailableAsync.mockResolvedValue(false);
  gen.exchangeAppleToken.mockResolvedValue(session('tester@example.com'));
  openSheet();
  fireEvent.changeText(await screen.findByTestId('signin-fake-email'), 'tester@example.com');
  await act(async () => fireEvent.press(await screen.findByTestId('signin-apple')));
  expect(await screen.findByTestId('make-stub')).toBeTruthy();
  expect(gen.exchangeAppleToken).toHaveBeenCalledWith('fake:tester@example.com', 'en');
  expect(apple.signInAsync).not.toHaveBeenCalled();
});

it('signed-out "make" on a song opens the sheet', async () => {
  renderRouter(signInRoutes(), { initialUrl: '/song/adele%7Chello' });
  await screen.findByText('Hello');
  fireEvent.press(screen.getByTestId('song-make'));
  expect(await screen.findByTestId('signin-sheet')).toBeTruthy();
});

it('Me: sign in returns to the Me tab, then sign out', async () => {
  google.signIn.mockResolvedValueOnce({ type: 'success', data: { idToken: 'gid' } } as never);
  const app = renderRouter(signInRoutes(), { initialUrl: '/me' });
  fireEvent.press(await screen.findByTestId('me-signin'));
  await act(async () => fireEvent.press(await screen.findByTestId('signin-google')));
  expect(await screen.findByTestId('me-profile-card')).toBeTruthy();
  expect(app.getPathname()).toBe('/me');
  fireEvent.press(screen.getByTestId('me-settings'));
  expect(await screen.findByTestId('settings-email')).toHaveTextContent(/g@example\.com/);
  await act(async () => fireEvent.press(screen.getByTestId('me-signout')));
  expect(await screen.findByTestId('me-signin')).toBeTruthy();
});
