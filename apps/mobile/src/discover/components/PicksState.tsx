import { useTranslations } from '@nomad/i18n';
import { Button, SkeletonRows, Text } from '@nomad/ui';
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
}: {
  kind: PicksStateKind;
  onRetry?: () => void;
  onClear?: () => void;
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
        <Text variant="muted" testID="discover-picks-none" className="py-4">
          {t('picksNone')}
        </Text>
      );
    case 'singableEmpty':
      // Singable on, decide has the voice profile, but none of these songs has range data yet (spec: not "nothing fits").
      return (
        <View testID="discover-picks-singable-empty" className="items-start gap-2 py-4">
          <Text className="font-semibold">{tf('singableEmptyTitle')}</Text>
          <Text variant="muted">{tf('singableEmptyBody')}</Text>
          {onClear ? (
            <Button testID="fit-singable-off" label={tf('singableOff')} variant="secondary" onPress={onClear} />
          ) : null}
        </View>
      );
    case 'empty':
      return (
        <View testID="discover-picks-empty" className="items-start gap-2 py-4">
          <Text variant="muted">{t('picksEmpty')}</Text>
          {onClear ? (
            <Button testID="discover-picks-clear" label={t('picksClear')} variant="secondary" onPress={onClear} />
          ) : null}
        </View>
      );
  }
}
