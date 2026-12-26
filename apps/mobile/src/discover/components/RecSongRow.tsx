import { Ionicons } from '@expo/vector-icons';
import type { RecSong } from '@nomad/api-decide';
import { KARAFUN_LIBRARY_CODE, reasonKey, sectionSaysReason, type LibraryTagged } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { colors, SongRow, type SongRowMeta } from '@nomad/ui';

import { useLibraryMeta } from '../../find/library';
import { useFitMeta } from '../../voice/FitBadge';

/** decide's karaoke flags as the library tags the library meta reads. */
export const recLibraries = (song: RecSong): LibraryTagged => ({
  versions: song.karaoke.community ? [{ kind: 'community' }] : [],
  libraries: song.karaoke.karafun ? [KARAFUN_LIBRARY_CODE] : [],
});

export type RecSongRowProps = {
  song: RecSong;
  /** The section the row is in: its header may already give the row's reason. */
  sectionId: string;
  /** sectionTestId(section.id) and the row's index in its section. */
  idPart: string;
  loved: boolean;
  onOpen: () => void;
  onMenu: () => void;
};

/**
 * A pick: the shared song row with voice fit first, then the library, then the reason ("You know this", "Like
 * Muse") when the section header doesn't already give it. Two of those fit on the line; the accessibility label
 * always carries all of them. ⋯ or a long press opens the song menu.
 */
export function RecSongRow({ song, sectionId, idPart, loved, onOpen, onMenu }: RecSongRowProps) {
  const t = useTranslations('discover');
  const tAll = useTranslations();
  const fitMeta = useFitMeta();
  const libraryMeta = useLibraryMeta();
  const reason = tAll(reasonKey(song.reason_type), { artist: isolate(song.reason_artist ?? song.artist) });
  const fit = fitMeta(song.fit, `fit-badge-${idPart}`);
  const library = libraryMeta(recLibraries(song));
  const meta: SongRowMeta[] = [
    ...(fit ? [fit] : []),
    ...(library ? [library] : []),
    ...(sectionSaysReason(sectionId, song.reason_type) ? [] : [{ label: reason, testID: `rec-reason-${idPart}` }]),
  ];
  const label = [song.title, song.artist, reason, fit?.label, library?.label, loved ? t('loved') : null].filter(Boolean).join(', ');
  return (
    <SongRow
      testID={`rec-row-${idPart}`}
      title={song.title}
      artist={song.artist}
      meta={meta}
      accessibilityLabel={label}
      onPress={onOpen}
      onLongPress={onMenu}
      trailing={
        loved ? <Ionicons testID={`rec-loved-${idPart}`} name="heart" size={16} color={colors.primary} accessibilityLabel={t('loved')} /> : null
      }
      menu={{ testID: `rec-menu-${idPart}`, accessibilityLabel: t('menuOpen', { title: isolate(song.title) }), onPress: onMenu }}
    />
  );
}
