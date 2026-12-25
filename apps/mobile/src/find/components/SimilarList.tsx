import type { SongGroup } from '@nomad/api-decide';
import { useTranslations } from '@nomad/i18n';
import { SongRow, Tappable, Text, type SongRowMeta } from '@nomad/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { useLibraryMeta } from '../library';

export type SimilarListProps = {
  groups: SongGroup[];
  /** "Other songs with similar names (N)" under a song card; "Songs with karaoke versions" otherwise. */
  heading: 'similar' | 'results';
  /** Rows before "Show N more" (null: all). */
  cap: number | null;
  onOpen: (group: SongGroup) => void;
};

/** A search or popular row: the shared song row with the version count, then the libraries it is in. */
export function SongGroupRow({ group, testID, onOpen }: { group: SongGroup; testID: string; onOpen: (group: SongGroup) => void }) {
  const t = useTranslations('find');
  const libraryMeta = useLibraryMeta();
  const library = libraryMeta(group);
  const versions = t('karaokeVersions', { count: group.version_count });
  const meta: SongRowMeta[] = [{ label: versions }, ...(library ? [library] : [])];
  return (
    <SongRow
      testID={testID}
      title={group.title}
      artist={group.artist}
      meta={meta}
      accessibilityLabel={[group.title, group.artist, versions, library?.label].filter(Boolean).join(', ')}
      onPress={() => onOpen(group)}
    />
  );
}

/** Song rows (title, artist, N karaoke versions), each opening the song page. */
export function SimilarList({ groups, heading, cap, onOpen }: SimilarListProps) {
  const t = useTranslations();
  const [all, setAll] = useState(false);
  if (groups.length === 0) return null;
  const shown = all || cap === null ? groups : groups.slice(0, cap);
  const hidden = groups.length - shown.length;
  return (
    <View testID="similar-list">
      <Text variant="caption" className="uppercase">
        {heading === 'similar' ? t('discover.similarHeading', { count: groups.length }) : t('discover.resultsHeading')}
      </Text>
      {shown.map((g, i) => (
        <SongGroupRow key={g.song_key} group={g} testID={`similar-row-${i}`} onOpen={onOpen} />
      ))}
      {hidden > 0 ? (
        <Tappable testID="similar-show-more" accessibilityRole="button" hitSlop={8} onPress={() => setAll(true)} className="py-2">
          <Text variant="label" className="text-primary">{t('discover.showMore', { count: hidden })}</Text>
        </Tappable>
      ) : null}
    </View>
  );
}
