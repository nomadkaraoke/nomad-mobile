import { useTranslations } from '@nomad/i18n';
import { ActionTile } from '@nomad/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { AddToSetlistSheet } from './AddToSetlistSheet';
import { MarkSungSheet } from './MarkSungSheet';
import { useSaveSong } from './useSaveSong';

export type LibrarySong = { artist: string; title: string; song_key?: string | null };

/**
 * The song page's row of actions: Save to My songs (needs a catalogued song_key: decide's love is keyed by it),
 * Add to setlist, Mark as sung, and Share. The first three are the singer's own library, so they need `signedIn`;
 * Share (when `onShare` is given) is always there.
 */
export function SongLibraryActions({ song, signedIn = true, onShare }: { song: LibrarySong; signedIn?: boolean; onShare?: () => void }) {
  const t = useTranslations('song');
  const { saved, toggle } = useSaveSong();
  const [sheet, setSheet] = useState<'setlist' | 'sung' | null>(null);
  const key = song.song_key ?? null;
  const isSaved = key ? saved(key) : false;
  const close = () => setSheet(null);
  const logSong = { artist: song.artist, title: song.title, ...(key ? { song_key: key } : {}) };
  if (!signedIn && !onShare) return null;
  return (
    <View testID="song-library-actions" className="flex-row gap-2">
      {signedIn && key ? (
        <ActionTile
          testID="song-save"
          icon={isSaved ? 'heart' : 'heart-outline'}
          label={isSaved ? t('saved') : t('saveShort')}
          accessibilityLabel={isSaved ? t('saved') : t('save')}
          selected={isSaved}
          onPress={() => toggle({ artist: song.artist, title: song.title, song_key: key })}
        />
      ) : null}
      {signedIn ? (
        <>
          <ActionTile testID="song-add-setlist" icon="list-outline" label={t('setlistShort')} accessibilityLabel={t('addToSetlist')} onPress={() => setSheet('setlist')} />
          <ActionTile testID="song-mark-sung" icon="mic-outline" label={t('sungShort')} accessibilityLabel={t('markSung')} onPress={() => setSheet('sung')} />
        </>
      ) : null}
      {onShare ? (
        // Signed out, Share is the only tile: keep it tile-sized instead of one bar across the screen.
        <View className={signedIn ? 'flex-1' : 'w-24'}>
          <ActionTile testID="song-share" icon="share-outline" label={t('share')} onPress={onShare} />
        </View>
      ) : null}
      {signedIn ? (
        <>
          <AddToSetlistSheet song={sheet === 'setlist' ? song : null} onClose={close} />
          <MarkSungSheet song={sheet === 'sung' ? logSong : null} onClose={close} />
        </>
      ) : null}
    </View>
  );
}
