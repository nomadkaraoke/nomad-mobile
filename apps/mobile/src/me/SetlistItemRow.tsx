import type { PlaylistItemOut } from '@nomad/api-decide';
import { KARAFUN_LIBRARY_CODE, libraryKey, type LibraryTagged } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { SongRow } from '@nomad/ui';

import { useLibraryMeta } from '../find/library';
import { artistLabel } from '../tonight/log/logStore';
import { useNightStore } from '../tonight/nightStore';
import { SongTonightAction } from '../tonight/other/SongTonightAction';
import { ArrowButton } from '../ui/ArrowButton';
import { openSongHref } from './songHref';

/** The facets as the library meta wants them: community from a community version, KaraFun from its library code. */
const tagged = (f: PlaylistItemOut['facets']): LibraryTagged => ({
  libraries: f?.karafun ? [KARAFUN_LIBRARY_CODE] : [],
  versions: f?.community ? [{ kind: 'community' as const }] : [],
});

/** Names of an item; a legacy item with none shows its song_key (decide never fills names with it). */
export function itemSong(item: PlaylistItemOut) {
  return { artist: item.artist, title: item.title || (item.artist ? '' : (item.song_key ?? '')), song_key: item.song_key ?? undefined };
}

/** No karaoke version known: no facets (not catalogued) or `has_karaoke === false`. */
export const needsMake = (item: PlaylistItemOut) => !item.facets || item.facets.has_karaoke === false;

/** Opens a setlist song: its song page, or its history page when it isn't catalogued. */
export function openSetlistItem(item: PlaylistItemOut) {
  const s = itemSong(item);
  openSongHref({ key: libraryKey(s.artist, s.title, s.song_key ?? null), song_key: s.song_key ?? null, artist: s.artist, title: s.title });
}

export type SetlistItemRowProps = {
  item: PlaylistItemOut;
  index: number;
  count: number;
  /** Edit order: the row is plain text with up and down buttons, and no menu. */
  editing: boolean;
  onMove(by: -1 | 1): void;
  onMenu(): void;
};

/**
 * One song of a setlist: its position, the shared song row and one ⋯ menu. Tapping it opens the song. During a
 * night the Tonight action sits under the row, since requesting the next song is what a setlist is for at the bar.
 */
export function SetlistItemRow({ item, index: i, count, editing, onMove, onMenu }: SetlistItemRowProps) {
  const t = useTranslations('me.setlists');
  const ts = useTranslations('me.songs');
  const tOther = useTranslations('tonight.other');
  const libraryMeta = useLibraryMeta();
  const atNight = useNightStore((s) => s.active !== null);
  const s = itemSong(item);
  const artist = s.artist ? artistLabel(s.artist, tOther('unknownArtist')) : '';
  const name = artist ? t('songValue', { title: isolate(s.title || s.song_key || ''), artist: isolate(artist) }) : isolate(s.title);
  const library = item.facets ? libraryMeta(tagged(item.facets)) : null;
  return (
    <SongRow
      testID={`setlist-item-${i}`}
      index={i + 1}
      title={isolate(s.title)}
      artist={isolate(artist)}
      meta={library ? [library] : []}
      accessibilityLabel={[t('position', { number: i + 1, song: s.title }), artist, library?.label].filter(Boolean).join(', ')}
      onPress={editing ? undefined : () => openSetlistItem(item)}
      onLongPress={editing ? undefined : onMenu}
      actions={
        editing ? (
          <>
            <ArrowButton testID={`setlist-item-up-${i}`} direction="up" label={t('up', { song: name })} disabled={i === 0} onPress={() => onMove(-1)} />
            <ArrowButton testID={`setlist-item-down-${i}`} direction="down" label={t('down', { song: name })} disabled={i === count - 1} onPress={() => onMove(1)} />
          </>
        ) : undefined
      }
      menu={editing ? undefined : { testID: `setlist-item-menu-${i}`, accessibilityLabel: ts('menuOpen', { title: isolate(s.title) }), onPress: onMenu }}
      footer={
        atNight && !editing ? (
          <SongTonightAction song={{ artist: s.artist, title: s.title, song_key: s.song_key }} testID={`setlist-item-tonight-${i}`} />
        ) : undefined
      }
    />
  );
}
