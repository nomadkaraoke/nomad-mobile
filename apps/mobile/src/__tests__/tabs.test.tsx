import * as decide from '@nomad/api-decide';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { GoogleAuth } from 'react-native-google-auth';

import { useAuth } from '../auth/store';
import { gen, session } from '../test-utils/genAuthMock';
import { makeRoutes } from '../test-utils/makeFixtures';

jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual<typeof import('../test-utils/decideDiscoverMock')>('../test-utils/decideDiscoverMock').discoverMocks(),
  searchSongs: jest.fn(),
  popularSongs: jest.fn(async () => []),
  pingSearch: jest.fn(async () => true),
  getSong: jest.fn(),
  configureClient: jest.fn(),
}));
jest.mock('@nomad/api-gen', () => ({
  ...jest.requireActual('@nomad/api-gen'),
  getMe: jest.fn(),
  exchangeGoogleToken: jest.fn(),
  listMyJobs: jest.fn(),
}));

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  (decide.popularSongs as jest.Mock).mockResolvedValue([]);
  await useAuth.getState().signOut();
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 3 });
  gen.listMyJobs.mockResolvedValue([]);
});

it('opens on Discover and shows four tabs: Discover, Tonight, Make, Me', async () => {
  const app = renderRouter(makeRoutes(), { initialUrl: '/' });
  expect(await screen.findByTestId('discover-search-input')).toBeTruthy();
  expect(app.getPathname()).toBe('/discover');
  for (const id of ['tab-discover', 'tab-tonight', 'tab-make', 'tab-me']) expect(screen.getByTestId(id)).toBeTruthy();
  expect(screen.getByText('Discover')).toBeTruthy();
  expect(screen.getByText('Tonight')).toBeTruthy();
  expect(screen.getByText('Make')).toBeTruthy();
  expect(screen.getByText('Me')).toBeTruthy();
});

it('Tonight with no night shows the ways in (E3)', async () => {
  renderRouter(makeRoutes(), { initialUrl: '/tonight' });
  expect(await screen.findByTestId('tonight-scan')).toBeTruthy();
  expect(screen.getByTestId('tonight-enter-code')).toBeTruthy();
  expect(screen.getByTestId('tonight-start-other')).toBeTruthy();
});

it('Me (signed in): one credits row from gen with Buy credits; the email and language are in Settings', async () => {
  await useAuth.getState().signInWithSession(session());
  const app = renderRouter(makeRoutes(), { initialUrl: '/me' });
  expect(await screen.findByText('3 credits')).toBeTruthy();
  expect(screen.getByTestId('me-credits')).toHaveTextContent('3 credits');
  // Me ends at the credits row: no utilities on the page any more.
  for (const id of ['me-signout', 'me-language', 'me-offline', 'me-account', 'me-music-profile']) expect(screen.queryByTestId(id)).toBeNull();
  fireEvent.press(screen.getByTestId('me-buy'));
  expect(await screen.findByTestId('credits-stub')).toBeTruthy();
  expect(app.getPathname()).toBe('/credits');
  act(() => router.back());
  fireEvent.press(await screen.findByTestId('me-settings'));
  expect(await screen.findByTestId('settings-email')).toHaveTextContent(/me@example\.com/);
  expect(app.getPathname()).toBe('/me/settings');
  expect(screen.getByTestId('me-language')).toHaveTextContent(/English/);
  expect(screen.getByTestId('me-language')).toHaveTextContent(/Follows your phone's language/);
});

it('Me shows a balance below zero as it is (a refund after the credits were used)', async () => {
  await useAuth.getState().signInWithSession(session());
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: -1 });
  renderRouter(makeRoutes(), { initialUrl: '/me' });
  expect(await screen.findByTestId('me-credits')).toHaveTextContent('-1 credit');
});

it('Me: sign out returns to the signed-out state', async () => {
  await useAuth.getState().signInWithSession(session());
  const app = renderRouter(makeRoutes(), { initialUrl: '/me' });
  fireEvent.press(await screen.findByTestId('me-settings'));
  await act(async () => fireEvent.press(await screen.findByTestId('me-signout')));
  // Sign out lands back on Me, signed out.
  expect(await screen.findByTestId('me-signin')).toBeTruthy();
  expect(app.getPathname()).toBe('/me');
  expect(screen.queryByTestId('me-credits')).toBeNull();
  expect(screen.getByText('Keep every song you sing')).toBeTruthy();
  expect(screen.getByTestId('me-signed-out-line-2')).toHaveTextContent('Song picks that fit your taste and your voice.');
  // The gear is there signed out too: the offline list, language, help and privacy need no account.
  fireEvent.press(screen.getByTestId('me-settings'));
  expect(await screen.findByTestId('me-offline')).toBeTruthy();
  for (const id of ['me-language', 'settings-signin', 'account-notifications', 'settings-help', 'settings-privacy']) expect(screen.getByTestId(id)).toBeTruthy();
  for (const id of ['me-signout', 'account-delete', 'settings-email']) expect(screen.queryByTestId(id)).toBeNull();
});

it('Make tab (signed out) offers sign-in that returns to the Make tab', async () => {
  (GoogleAuth.signIn as jest.Mock).mockResolvedValueOnce({ type: 'success', data: { idToken: 'gid' } });
  gen.exchangeGoogleToken.mockResolvedValue(session('g@example.com'));
  const app = renderRouter(makeRoutes(), { initialUrl: '/discover' });
  fireEvent.press(await screen.findByTestId('tab-make'));
  fireEvent.press(await screen.findByTestId('make-tab-signin'));
  expect(await screen.findByTestId('signin-sheet')).toBeTruthy();
  expect(app.getSearchParams()).toMatchObject({ returnTo: '/(tabs)/make' });
  await act(async () => fireEvent.press(screen.getByTestId('signin-google')));
  expect(await screen.findByTestId('make-empty')).toBeTruthy();
  expect(app.getSegments()).toEqual(['(tabs)', 'make']);
  expect(useAuth.getState().state.status).toBe('signedIn');
});
