// Settings (Phase 7 P5): the one place for account, app, help and legal rows, signed in or out.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

import { useAuth } from '../auth/store';
import { gen, session } from '../test-utils/genAuthMock';
import { appRoutes } from '../test-utils/routes';

jest.mock('@nomad/api-gen', () => ({ ...jest.requireActual('@nomad/api-gen'), getMe: jest.fn(), listMyJobs: jest.fn(async () => []) }));
jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual('@nomad/api-decide'),
  getOfflineIndexManifest: jest.fn(async () => ({ bytes: 1 })),
  configureClient: jest.fn(),
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.2.3', extra: {} } } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'opened' })) }));

const open = () => renderRouter(appRoutes(), { initialUrl: '/me/settings' });

beforeEach(async () => {
  jest.clearAllMocks();
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 2, capabilities: { accountDeletion: true } } as never);
  await useAuth.getState().signInWithSession(session());
});

it('signed in: Account (email, Notifications), App (language follows the phone, offline list), Help and legal, Sign out, Delete account, version', async () => {
  open();
  expect(await screen.findByTestId('settings-email')).toHaveTextContent(/me@example\.com/);
  for (const title of ['Account', 'App', 'Help and legal']) expect(screen.getByText(title)).toBeTruthy();
  expect(screen.getByTestId('me-language')).toHaveTextContent(/Language/);
  expect(screen.getByTestId('me-language')).toHaveTextContent(/Follows your phone's language/);
  expect(screen.getByTestId('me-language-value')).toHaveTextContent('English');
  expect(screen.getByTestId('me-language').props.accessibilityRole).toBeUndefined(); // read-only: not a button
  for (const id of ['account-notifications', 'me-offline', 'settings-help', 'settings-privacy', 'me-signout']) expect(screen.getByTestId(id)).toBeTruthy();
  expect(await screen.findByTestId('account-delete')).toBeTruthy();
  expect(screen.getByTestId('settings-version')).toHaveTextContent('Version 1.2.3');
  expect(screen.queryByTestId('settings-terms')).toBeNull(); // no Terms page exists yet
});

it('Help writes to support, Privacy opens the policy', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  open();
  fireEvent.press(await screen.findByTestId('settings-help'));
  expect(openURL).toHaveBeenCalledWith('mailto:support@nomadkaraoke.com');
  fireEvent.press(screen.getByTestId('settings-privacy'));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://nomadkaraoke.com/privacy');
  openURL.mockRestore();
});

it('Delete account only where gen offers it', async () => {
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 2 } as never);
  open();
  await screen.findByTestId('settings-email');
  await waitFor(() => expect(gen.getMe).toHaveBeenCalled());
  await act(async () => {});
  expect(screen.queryByTestId('account-delete')).toBeNull();
});

it('signed out: Sign in instead of the email, no Sign out or Delete account; the rest stays', async () => {
  await useAuth.getState().signOut();
  open();
  expect(await screen.findByTestId('settings-signin')).toBeTruthy();
  for (const id of ['account-notifications', 'me-language', 'me-offline', 'settings-help', 'settings-privacy']) expect(screen.getByTestId(id)).toBeTruthy();
  for (const id of ['settings-email', 'me-signout', 'account-delete']) expect(screen.queryByTestId(id)).toBeNull();
});
