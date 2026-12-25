import { libraryKey } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { useToast } from '@nomad/ui';
import { useState } from 'react';

import { SongMenuSheet } from '../discover/components/SongMenuSheet';
import { AddToSetlistSheet } from './AddToSetlistSheet';
import { MarkSungSheet } from './MarkSungSheet';
import { openSongHref } from './songHref';
import { useSaveSong } from './useSaveSong';

/** One of the singer's own songs, as a row gives it; `song_key` is missing for a song that isn't catalogued. */
export type MeMenuSong = { artist: string; title: string; song_key?: string | null };

export type MeSongMenuProps<S extends MeMenuSong> = {
  /** The song the menu is open for; null = closed. */
  song: S | null;
  onClose: () => void;
  /** Takes the song off the list the row is in (a setlist's "Remove from setlist"). */
  remove?: { label: string; onPress: (song: S) => void };
  /** Shown for a song with no karaoke version: starts a make. */
  onMake?: (song: S) => void;
};

/**
 * The one row menu of Me (go-tos, All your songs, setlists): Discover's menu sheet with Save, Add to setlist,
 * Share, the tonight action, Mark as sung and Open song, plus the sheets those open. Save is left out for a song
 * that isn't catalogued (decide's saves are keyed by song_key). Mount one per list, not per row: a row-keyed
 * Mark as sung sheet would remount on close and drop the survey it offers next.
 */
export function MeSongMenu<S extends MeMenuSong>({ song, onClose, remove, onMake }: MeSongMenuProps<S>) {
  const t = useTranslations('me.toast');
  const toast = useToast();
  const { saved, toggle } = useSaveSong();
  const [setlistSong, setSetlistSong] = useState<S | null>(null);
  const [sungSong, setSungSong] = useState<S | null>(null);
  const key = song?.song_key ?? null;
  const isSaved = key ? saved(key) : false;
  return (
    <>
      <SongMenuSheet
        song={song}
        onClose={onClose}
        saved={isSaved}
        onLove={
          key
            ? (s) => {
                toggle({ artist: s.artist, title: s.title, song_key: key });
                toast.show({ message: t(isSaved ? 'unsaved' : 'saved'), testID: 'me-saved-toast' });
              }
            : undefined
        }
        onAddToSetlist={setSetlistSong}
        onMarkSung={setSungSong}
        onOpen={(s) => openSongHref({ key: libraryKey(s.artist, s.title, s.song_key ?? null), song_key: s.song_key ?? null, artist: s.artist, title: s.title })}
        onMake={onMake}
        remove={remove}
      />
      <AddToSetlistSheet song={setlistSong} onClose={() => setSetlistSong(null)} />
      <MarkSungSheet
        song={sungSong ? { artist: sungSong.artist, title: sungSong.title, ...(sungSong.song_key ? { song_key: sungSong.song_key } : {}) } : null}
        onClose={() => setSungSong(null)}
      />
    </>
  );
}
