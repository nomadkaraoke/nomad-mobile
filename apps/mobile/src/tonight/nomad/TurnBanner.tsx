import { isolate, useTranslations } from '@nomad/i18n';
import { Tappable, Text } from '@nomad/ui';
import { View } from 'react-native';

import type { TurnAlert } from './useTurnAlerts';

/**
 * "You're up next", one line (spec §4.4). The night screen lays it over the top of the list instead of above it, so
 * nothing moves under a thumb when it appears: its surface is opaque for that. "You're on" is the full-screen
 * `TurnTakeover`, not this.
 */
export function TurnBanner({
  alert,
  onDismiss,
  minHeight,
}: {
  alert: TurnAlert;
  onDismiss: () => void;
  /** The height of the hero it lies over, so it covers the hero whole (never half of it). */
  minHeight?: number;
}) {
  const t = useTranslations('tonight.night.alert');
  const song = alert.title
    ? alert.artist
      ? t('song', { title: isolate(alert.title), artist: isolate(alert.artist) })
      : isolate(alert.title)
    : null;
  const message = song ? t('upNext', { song }) : t('upNextNoSong');
  return (
    <View
      testID="tonight-turn-banner"
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      className="flex-row items-center gap-3 rounded-xl border border-success bg-surface-raised py-1 pe-2 ps-4"
      style={minHeight ? { minHeight } : undefined}
    >
      <Text testID="tonight-turn-banner-text" numberOfLines={2} className="flex-1 font-bold text-success">
        {message}
      </Text>
      <Tappable
        testID="tonight-turn-banner-dismiss"
        accessibilityRole="button"
        accessibilityLabel={t('dismiss')}
        onPress={onDismiss}
        className="min-h-11 min-w-11 items-center justify-center px-2"
      >
        <Text className="font-semibold">{t('ok')}</Text>
      </Tappable>
    </View>
  );
}
