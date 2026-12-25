import { isolate, useTranslations } from '@nomad/i18n';
import { ActionTile, MenuRow, Sheet, Text } from '@nomad/ui';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';

import { useSongTonightAction } from '../../tonight/other/SongTonightAction';

/** What the menu needs of a song: a pick, a search result or one of the singer's own songs. */
export type MenuSong = { song_key?: string | null; artist: string; title: string };

export type SongMenuSheetProps<S extends MenuSong> = {
  /** The song the menu is open for; null = closed. */
  song: S | null;
  onClose: () => void;
  /** Save / un-save (the tile reads "Saved" when `saved`). Left out for a song that can't be saved (not catalogued). */
  onLove?: (song: S) => void;
  saved?: boolean;
  /** Shown when provided: opens the Add to setlist sheet. */
  onAddToSetlist?: (song: S) => void;
  /** Shown when provided: opens the Mark as sung sheet. */
  onMarkSung?: (song: S) => void;
  /** Shown when provided: opens the song page. */
  onOpen?: (song: S) => void;
  /** Shown when provided: starts a karaoke version of a song that has none. */
  onMake?: (song: S) => void;
  /** Shown when provided, after the others: takes the song off the list the row is in (queued, so it works offline). */
  remove?: { label: string; onPress: (song: S) => void };
  /** Shown when provided, last and muted: "Not for me" (hide from the picks, with undo). */
  onHide?: (song: S) => void;
  /** Save and Not for me need a connection: both are inert while this is set (offline picks). */
  disabled?: boolean;
};

/**
 * A song row's menu. The song and artist head it; Save, Add to setlist and Share are tiles; then, during a night,
 * Request tonight / Add to tonight, then Mark as sung and Open song; "Not for me" is last and muted, away from
 * the thumb. Me's rows add Make it (no karaoke version yet) and Remove (from the setlist the row is in).
 */
export function SongMenuSheet<S extends MenuSong>({ song, onClose, onLove, saved = false, onAddToSetlist, onMarkSung, onOpen, onMake, remove, onHide, disabled = false }: SongMenuSheetProps<S>) {
  const t = useTranslations('discover');
  const ts = useTranslations('song');
  const tc = useTranslations('common');
  const tonight = useSongTonightAction(song ? { artist: song.artist, title: song.title, ...(song.song_key ? { song_key: song.song_key } : {}) } : null, {
    // The menu has closed by the time a send fails, so the reason goes in a toast.
    toastErrors: true,
  });
  // What follows the menu (another sheet, the share sheet, a screen) starts once this one has finished closing:
  // iOS drops a Modal presented while another dismisses.
  const [after, setAfter] = useState<(() => void) | null>(null);
  /** Acts at once; the menu closes. */
  const act = (fn: (s: S) => void) => () => {
    if (!song || disabled) return;
    onClose();
    fn(song);
  };
  /** Closes the menu, then acts. Library actions are queued on the phone, so they work offline too. */
  const then = (fn: (s: S) => void) => () => {
    if (!song) return;
    onClose();
    if (Platform.OS === 'ios') setAfter(() => () => fn(song));
    else fn(song);
  };
  const share = (s: S) => void Share.share({ message: t('songValue', { title: s.title, artist: s.artist }) }).catch(() => {});
  return (
    <Sheet
      visible={song !== null}
      onClose={onClose}
      testID="song-menu"
      onDismiss={() => {
        const next = after;
        setAfter(null);
        next?.();
      }}
      closeLabel={tc('cancel')}
      title={song ? isolate(song.title) : ''}
    >
      {song ? (
        <Text variant="muted" testID="song-menu-artist" numberOfLines={1}>
          {isolate(song.artist)}
        </Text>
      ) : null}
      <View className="flex-row gap-2 pb-2 pt-3">
        {onLove ? (
          <ActionTile
            testID="song-menu-love"
            icon={saved ? 'heart' : 'heart-outline'}
            label={saved ? ts('saved') : ts('saveShort')}
            accessibilityLabel={saved ? ts('saved') : ts('save')}
            selected={saved}
            disabled={disabled}
            onPress={act(onLove)}
          />
        ) : null}
        {onAddToSetlist ? (
          <ActionTile testID="song-menu-setlist" icon="list-outline" label={ts('addToSetlist')} onPress={then(onAddToSetlist)} />
        ) : null}
        <ActionTile testID="song-menu-share" icon="share-outline" label={ts('share')} onPress={then(share)} />
      </View>
      {tonight ? <MenuRow testID="song-menu-tonight" icon="moon-outline" label={tonight.label} onPress={then(() => tonight.onPress())} /> : null}
      {onMarkSung ? <MenuRow testID="song-menu-sung" icon="mic-outline" label={ts('markSung')} onPress={then(onMarkSung)} /> : null}
      {onOpen ? <MenuRow testID="song-menu-open" icon="musical-note-outline" label={t('menuOpenSong')} onPress={then(onOpen)} /> : null}
      {onMake ? <MenuRow testID="song-menu-make" icon="add-circle-outline" label={t('menuMake')} onPress={then(onMake)} /> : null}
      {remove ? (
        <MenuRow
          testID="song-menu-remove"
          icon="remove-circle-outline"
          label={remove.label}
          onPress={() => {
            if (!song) return;
            onClose();
            remove.onPress(song);
          }}
        />
      ) : null}
      {onHide ? (
        <View className="mt-1 border-t border-border pt-1">
          <MenuRow testID="song-menu-hide" icon="eye-off-outline" label={t('menuNotForMe')} tone="muted" disabled={disabled} onPress={act(onHide)} />
        </View>
      ) : null}
    </Sheet>
  );
}
