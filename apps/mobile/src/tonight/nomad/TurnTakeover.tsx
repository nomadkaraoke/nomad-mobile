import { isolate, useTranslations } from '@nomad/i18n';
import { announce, colors, Tappable, Text } from '@nomad/ui';
import { useContext, useEffect } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { dismissTurnTakeover, useTurnStore } from './useTurnAlerts';

/**
 * "You're on": the one moment of the night a singer must not miss, so it takes the whole screen (tab bar included)
 * until they tap OK or they are no longer on stage. Mounted once at the app root, like the toast host; the night
 * screen's `useTurnAlerts` decides when it shows. A plain absolute View, not an RN Modal: an iOS Modal drops alerts
 * raised while it closes and takes gesture-handler touches. Sheets (RN Modals, the survey among them) draw above it,
 * and it stays away entirely while the survey is open (`held`).
 */
export function TurnTakeoverHost() {
  const takeover = useTurnStore((s) => s.takeover);
  const held = useTurnStore((s) => s.held);
  const name = useTurnStore((s) => s.name);
  const t = useTranslations('tonight.night.alert');
  const tName = useTranslations('tonight.manage.name');
  const insets = useContext(SafeAreaInsetsContext);
  const shown = takeover !== null && !held;

  const song = takeover?.title
    ? takeover.artist
      ? t('song', { title: isolate(takeover.title), artist: isolate(takeover.artist) })
      : isolate(takeover.title)
    : null;
  const spoken = song ? t('onStage', { song }) : t('onStageNoSong');

  // VoiceOver has no live regions; TalkBack reads the alert region below.
  useEffect(() => {
    if (shown) announce(spoken, { hasLiveRegion: true });
  }, [shown, spoken]);

  // Android back closes it, like OK.
  useEffect(() => {
    if (!shown) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissTurnTakeover();
      return true;
    });
    return () => sub?.remove();
  }, [shown]);

  if (!shown || !takeover) return null;
  return (
    <View
      testID="tonight-takeover"
      accessibilityViewIsModal
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      accessibilityLabel={spoken}
      className="absolute inset-0 justify-between bg-success px-6"
      style={{ paddingTop: (insets?.top ?? 0) + 48, paddingBottom: (insets?.bottom ?? 0) + 24 }}
    >
      <View className="gap-4">
        <Text testID="tonight-takeover-title" variant="display" className="text-primary-fg">
          {t('takeoverTitle')}
        </Text>
        <Text variant="title" className="text-primary-fg">
          {t('takeoverHint')}
        </Text>
        {takeover.title ? (
          <View className="gap-1 pt-4">
            <Text testID="tonight-takeover-song" variant="screenTitle" className="text-primary-fg">
              {takeover.title}
            </Text>
            {takeover.artist ? (
              <Text variant="title" className="font-semibold text-primary-fg">
                {takeover.artist}
              </Text>
            ) : null}
          </View>
        ) : null}
        {name ? (
          <Text testID="tonight-takeover-name" variant="subtitle" className="text-primary-fg">
            {tName('singingAs', { name: isolate(name) })}
          </Text>
        ) : null}
      </View>
      <Tappable
        testID="tonight-takeover-ok"
        accessibilityRole="button"
        accessibilityLabel={t('ok')}
        onPress={dismissTurnTakeover}
        className="min-h-16 items-center justify-center rounded-xl"
        style={{ backgroundColor: colors.bg }}
      >
        <Text variant="title">{t('ok')}</Text>
      </Tappable>
    </View>
  );
}
