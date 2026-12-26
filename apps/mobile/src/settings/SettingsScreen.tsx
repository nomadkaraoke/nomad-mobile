import { getMe } from '@nomad/api-gen';
import { isolate, LOCALE_NAMES, useTranslations } from '@nomad/i18n';
import { Button, Screen, Text } from '@nomad/ui';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

import { openSignIn } from '../auth/signInUi';
import { useAuth } from '../auth/store';
import { PRIVACY_URL, SUPPORT_EMAIL } from '../legal';
import { currentLocale } from '../locale';
import { ListRow, ListSection } from '../ui/ListRows';
import { OfflineSongList } from './OfflineSongList';

/**
 * Settings, behind the gear on Me, signed in or out: Account (the email or Sign in, Notifications), App (the
 * language, which follows the phone's, and the offline song list), Help and legal, then Sign out, Delete account
 * (only where gen offers it, `capabilities.account_deletion`) and the app's version. Keep utilities here, not on Me.
 */
export function SettingsScreen() {
  const t = useTranslations('settings');
  const ta = useTranslations('account');
  const tDelete = useTranslations('deleteAccount');
  const tSignIn = useTranslations('signIn');
  const state = useAuth((s) => s.state);
  const signOut = useAuth((s) => s.signOut);
  const email = state.status === 'signedIn' ? state.session.email : null;
  const me = useQuery({ queryKey: ['me', email], queryFn: getMe, enabled: email !== null });
  const version = Constants.expoConfig?.version;

  return (
    <Screen testID="settings-screen" underHeader scroll>
      <ListSection title={t('groups.account')} testID="settings-account">
        {email ? (
          <ListRow testID="settings-email" label={t('email')} value={isolate(email)} />
        ) : (
          <ListRow testID="settings-signin" label={ta('signIn')} onPress={() => openSignIn('/me')} />
        )}
        <ListRow testID="account-notifications" label={t('account.notifications')} onPress={() => router.push('/me/notifications')} />
      </ListSection>

      <ListSection title={t('groups.app')} testID="settings-app">
        <ListRow testID="me-language" label={ta('language')} hint={t('languageHint')} value={LOCALE_NAMES[currentLocale()]} />
        <OfflineSongList />
      </ListSection>

      <ListSection title={t('groups.help')} testID="settings-help-legal">
        <ListRow testID="settings-help" role="link" label={t('help')} hint={t('helpHint', { email: SUPPORT_EMAIL })} onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => {})} />
        <ListRow testID="settings-privacy" role="link" label={tSignIn('privacy')} onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_URL)} />
      </ListSection>

      {email ? (
        <Button
          testID="me-signout"
          label={ta('signOut')}
          variant="secondary"
          onPress={() => {
            // Back to Me, which now shows its signed-out state; Settings stays one tap away behind the gear.
            if (router.canGoBack()) router.back();
            else router.replace('/me');
            void signOut();
          }}
        />
      ) : null}
      {me.data?.capabilities?.accountDeletion ? (
        <ListSection testID="settings-danger">
          <ListRow testID="account-delete" tone="danger" label={tDelete('row')} onPress={() => router.push('/me/delete-account')} />
        </ListSection>
      ) : null}
      {version ? (
        <Text testID="settings-version" variant="caption" className="text-center">
          {t('version', { version })}
        </Text>
      ) : null}
    </Screen>
  );
}
