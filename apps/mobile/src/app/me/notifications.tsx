import { useTranslations } from '@nomad/i18n';
import { Button, colors, Screen, Text } from '@nomad/ui';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Switch, View } from 'react-native';

import { useAuth } from '../../auth/store';
import { usePushPrefs, type GenPushType } from '../../notifications/usePushPrefs';
import { ListRow, ListSection } from '../../ui/ListRows';
import { Loading } from '../../ui/Loading';

const GEN_TYPES: readonly GenPushType[] = ['ready', 'review', 'problems'];

function Row({ testID, label, hint, value, onChange, disabled }: { testID: string; label: string; hint: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <ListRow
      testID={`${testID}-row`}
      label={label}
      hint={hint}
      trailing={
        <Switch
          testID={testID}
          accessibilityLabel={label}
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ true: colors.primary, false: colors.border }}
        />
      }
    />
  );
}

/**
 * Settings → Notifications, in two groups: Your videos (ready, needs review, problems; this account's, kept by gen)
 * and Nomad nights (this phone's turn alerts). Signed out, only the second shows.
 */
export default function NotificationsScreen() {
  const t = useTranslations('settings.notifications');
  const signedIn = useAuth((s) => s.state.status === 'signedIn');
  const tc = useTranslations('common');
  const p = usePushPrefs();
  const { reload } = p;

  // Back on this screen (e.g. from the system settings or another tab): re-read gen's switches. The first focus is
  // the mount, which the query already fetches for.
  const focusedOnce = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnce.current) {
        focusedOnce.current = true;
        return;
      }
      if (signedIn) reload();
    }, [signedIn, reload]),
  );

  return (
    <Screen testID="notifications-screen" underHeader scroll>
      {/* The native header shows the title (_layout: settings.notifications.title). */}
      {p.permission === 'denied' ? (
        <View testID="notif-denied" className="gap-2 rounded-xl border border-border bg-card p-3">
          <Text>{t('deniedBody')}</Text>
          <Button testID="notif-open-settings" label={t('openSettings')} variant="secondary" onPress={p.openSettings} />
        </View>
      ) : null}
      {p.permission === 'undetermined' ? (
        <View testID="notif-ask-banner" className="gap-2 rounded-xl border border-border bg-card p-3">
          <Text>{t('askBody')}</Text>
          <Button testID="notif-ask" label={t('askButton')} onPress={() => void p.askPermission()} />
        </View>
      ) : null}
      {signedIn && p.loadFailed ? (
        <View testID="notif-load-failed" className="items-start gap-2">
          <Text variant="error">{t('loadFailed')}</Text>
          <Button testID="notif-retry" variant="secondary" label={tc('retry')} onPress={reload} />
        </View>
      ) : null}
      {signedIn && !p.loaded && !p.loadFailed ? <Loading testID="notif-loading" /> : null}
      {signedIn ? (
        <ListSection title={t('groups.videos')} testID="notif-group-videos">
          {GEN_TYPES.map((type) => (
            <Row
              key={type}
              testID={`notif-${type}`}
              label={t(`${type}.label`)}
              hint={t(`${type}.hint`)}
              value={p.prefs[type]}
              disabled={!p.loaded}
              onChange={(v) => p.setPref(type, v)}
            />
          ))}
        </ListSection>
      ) : null}
      <ListSection title={t('groups.nights')} testID="notif-group-nights">
        <Row testID="notif-night" label={t('night.label')} hint={t('night.hint')} value={p.night} onChange={p.setNightAlerts} />
      </ListSection>
      {p.error ? (
        <Text testID="notif-error" variant="error">
          {t('error')}
        </Text>
      ) : null}
    </Screen>
  );
}
