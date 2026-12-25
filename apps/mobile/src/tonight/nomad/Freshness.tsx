import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@nomad/i18n';
import { colors, Tappable, Text } from '@nomad/ui';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

/** The age re-checks this often, so a stale screen says so within seconds of becoming stale (A.48). */
export const FRESHNESS_TICK_MS = 5_000;

/** Data older than this is called out. Younger data reads as live: the screen polls every 15 s. */
export const STALE_AFTER_S = 60;

/** Ticks every `ms` and returns Date.now(). */
export function useTick(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/**
 * "Updated 2 min ago", only once the data is over a minute old (polling stopped, or the box is out of reach): the
 * status must never look live when it isn't (A.48), and needs no line while it is. `updatedAt` 0 = nothing loaded.
 */
export function StaleLine({ updatedAt }: { updatedAt: number }) {
  const t = useTranslations('tonight.night');
  const now = useTick(FRESHNESS_TICK_MS);
  const age = Math.max(0, Math.round((now - updatedAt) / 1000));
  if (!updatedAt || age <= STALE_AFTER_S) return null;
  return (
    <Text testID="tonight-freshness" variant="muted" accessibilityLiveRegion="polite">
      {t('freshness.minutes', { count: Math.max(1, Math.round(age / 60)) })}
    </Text>
  );
}

/** ↻ beside the tab's title. Pull to refresh does the same; this one needs no gesture. */
export function RefreshButton({
  onRefresh,
  refreshing,
  disabled,
}: {
  onRefresh: () => void;
  refreshing?: boolean;
  /** No manual refresh right now (reorder mode: rows must not move under the singer's finger). */
  disabled?: boolean;
}) {
  const t = useTranslations('tonight.night');
  const inactive = Boolean(refreshing || disabled);
  return (
    <Tappable
      testID="tonight-refresh"
      accessibilityRole="button"
      accessibilityLabel={t('freshness.refresh')}
      accessibilityState={{ busy: Boolean(refreshing), disabled: inactive }}
      disabled={inactive}
      onPress={onRefresh}
      className={`h-11 w-11 items-center justify-center rounded-full ${disabled && !refreshing ? 'opacity-40' : ''}`}
    >
      {refreshing ? (
        <ActivityIndicator size="small" color={colors.muted} />
      ) : (
        <Ionicons name="refresh" size={22} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
      )}
    </Tappable>
  );
}
