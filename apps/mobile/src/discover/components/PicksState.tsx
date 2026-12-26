import { useTranslations } from '@nomad/i18n';
import { Button, EmptyState, SkeletonRows, Text } from '@nomad/ui';
import { View } from 'react-native';

export type PicksStateKind = 'loading' | 'warming' | 'error' | 'empty' | 'none' | 'offline' | 'singableEmpty';

/**
 * Everything the picks area shows instead of sections: loading, warming up, an error, no match for the filters,
 * or (none) no picks at all yet with no filters on.
 */
export function PicksState({
  kind,
  onRetry,
  onClear,
  onAllLibraries,
  library,
  onAddArtists,
}: {
  kind: PicksStateKind;
  onRetry?: () => void;
  onClear?: () => void;
  /** `empty` with a venue library on: shows every library, keeping the other filters. */
  onAllLibraries?: () => void;
  /** The venue library that is on, already translated ("KaraFun"). */
  library?: string;
  /** `none`: opens the artists step of the quiz. */
  onAddArtists?: () => void;
}) {
  const t = useTranslations('discover');
  const tf = useTranslations('fit');
  switch (kind) {
    case 'loading':
      return (
        // Picks are song rows: placeholders in their shape, so the page doesn't jump when they arrive.
        <View className="py-2">
          <SkeletonRows testID="discover-picks-loading" label={t('picksLoading')} count={5} />
        </View>
      );
    case 'warming':
      return (
        <Text variant="muted" testID="discover-picks-warming">
          {t('picksWarming')}
        </Text>
      );
    case 'error':
      return (
        <View testID="discover-picks-error" className="items-start gap-2">
          <Text variant="error">{t('picksError')}</Text>
          {onRetry ? (
            <Button testID="discover-picks-retry" label={t('picksRetry')} variant="secondary" onPress={onRetry} />
          ) : null}
        </View>
      );
    case 'offline':
      return (
        <Text variant="muted" testID="discover-picks-offline" className="py-4">
          {t('picksOffline')}
        </Text>
      );
    case 'none':
      return (
        <EmptyState
          testID="discover-picks-none"
          layout="inline"
          title={t('picksNoneTitle')}
          body={t('picksNoneBody')}
          action={onAddArtists ? { testID: 'discover-picks-add-artists', label: t('improveArtists'), onPress: onAddArtists } : undefined}
        />
      );
    case 'singableEmpty':
      // Singable on, decide has the voice profile, but none of these songs has range data yet (spec: not "nothing fits").
      return (
        <EmptyState
          testID="discover-picks-singable-empty"
          layout="inline"
          title={tf('singableEmptyTitle')}
          body={tf('singableEmptyBody')}
          action={onClear ? { testID: 'fit-singable-off', label: tf('singableOff'), onPress: onClear } : undefined}
        />
      );
    case 'empty': {
      // With a venue library on, that is the likeliest reason and the cheapest to undo, so it leads.
      const clear = onClear ? { testID: 'discover-picks-clear', label: t('picksClear'), onPress: onClear } : undefined;
      const all = onAllLibraries ? { testID: 'discover-picks-all-libraries', label: t('picksAllLibraries'), onPress: onAllLibraries } : undefined;
      return (
        <EmptyState
          testID="discover-picks-empty"
          layout="inline"
          title={t('picksEmpty')}
          body={library ? t('picksEmptyLibrary', { library }) : undefined}
          action={all ?? clear}
          secondaryAction={all ? clear : undefined}
        />
      );
    }
  }
}
