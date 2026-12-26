import { songLibraries, type LibraryTagged } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Text, type SongRowMeta } from '@nomad/ui';
import { View } from 'react-native';

/**
 * The libraries a song is in as one meta item for a song row ("Community", "KaraFun", or both), or null. Neutral:
 * colour on a row is kept for voice fit. `library-badge-community`, `-karafun` or `-both` is the testID flows look for.
 */
export function useLibraryMeta(): (song: LibraryTagged) => SongRowMeta | null {
  const t = useTranslations('discover');
  return (song) => {
    const tags = songLibraries(song);
    if (tags.size === 0) return null;
    if (tags.size === 2) return { label: t('libraryBoth'), testID: 'library-badge-both' };
    return tags.has('community')
      ? { label: t('libraryCommunity'), testID: 'library-badge-community' }
      : { label: t('libraryKarafun'), testID: 'library-badge-karafun' };
  };
}

/** Row pills for the libraries a song is in ("Community", "KaraFun"); nothing when it has no tag. Neutral colours. */
export function LibraryBadge({ song }: { song: LibraryTagged }) {
  const t = useTranslations('discover');
  const tags = songLibraries(song);
  if (tags.size === 0) return null;
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      {tags.has('community') ? (
        <View testID="library-badge-community" className="rounded-full bg-surface-raised px-2 py-0.5">
          <Text variant="caption">{t('libraryCommunity')}</Text>
        </View>
      ) : null}
      {tags.has('karafun') ? (
        <View testID="library-badge-karafun" className="rounded-full bg-surface-raised px-2 py-0.5">
          <Text variant="caption">{t('libraryKarafun')}</Text>
        </View>
      ) : null}
    </View>
  );
}
