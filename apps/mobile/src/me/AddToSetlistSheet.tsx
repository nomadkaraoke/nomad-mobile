import { isolate, useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { Button, colors, MenuRow, Sheet, Tappable, Text, TextField, useAnnounce, useToast } from '@nomad/ui';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { artistLabel } from '../tonight/log/logStore';
import { MAX_NAME } from './SetlistNameSheet';
import { useSetlists } from './useSetlists';

export type AddSong = { artist: string; title: string; song_key?: string | null };

/** The setlist item that is this song (same song_key, else same artist and title), if any. */
export function findInSetlist<T extends { song_key?: string | null; artist?: string | null; title?: string | null }>(items: readonly T[] | undefined, song: AddSong): T | undefined {
  return (items ?? []).find((x) =>
    x.song_key && song.song_key ? x.song_key === song.song_key : (x.artist ?? '') === song.artist && (x.title ?? '') === song.title,
  );
}

/** Most recently updated first; a setlist made on this phone and not yet synced has no date and counts as newest. */
export function byRecentlyUpdated<T extends { updated_at?: string | null }>(lists: readonly T[]): T[] {
  const at = (s: T) => (s.updated_at ? Date.parse(s.updated_at) || 0 : Number.MAX_SAFE_INTEGER);
  return [...lists].sort((x, y) => at(y) - at(x));
}

/**
 * "Add to setlist": a New setlist row first (its name field shows only once tapped), then the setlists, most
 * recently updated first, each with its song count. A tick applies at once (ticked = the song is in it) and says so;
 * Done only closes. The sheet covers the app's toast, so each change is announced when it happens and the last one
 * is shown as the toast once the sheet has closed.
 */
export function AddToSetlistSheet({ song, onClose }: { song: AddSong | null; onClose(): void }) {
  const t = useTranslations('me.setlists');
  const tm = useTranslations('me.toast');
  const tOther = useTranslations('tonight.other');
  const toast = useToast();
  const announce = useAnnounce();
  const { setlists, createSetlist, addSongs, removeItem } = useSetlists();
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [full, setFull] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  // The order is fixed while the sheet is open (a tick updates a setlist, which must not make its row jump):
  // lists made here go first, the rest as they were sorted when first seen.
  const [order, setOrder] = useState<string[]>([]);
  const rows = useMemo(() => {
    const known = new Map(setlists.map((s) => [s.id, s]));
    const kept = order.filter((id) => known.has(id));
    const fresh = byRecentlyUpdated(setlists.filter((s) => !order.includes(s.id))).map((s) => s.id);
    return [...kept, ...fresh].map((id) => known.get(id)!);
  }, [setlists, order]);
  // Remember the order shown (state from the previous render, adjusted while rendering; it settles in one pass).
  if (song && rows.length !== order.length) setOrder(rows.map((s) => s.id));

  const say = (message: string) => {
    setLast(message);
    announce(message);
  };
  const close = () => {
    if (last) toast.show({ message: last, testID: 'add-setlist-toast' });
    setLast(null);
    setNaming(false);
    setNewName('');
    setFull(false);
    setOrder([]);
    onClose();
  };

  const toggle = (id: string, name: string) => {
    if (!song) return;
    const item = findInSetlist(setlists.find((s) => s.id === id)?.items, song);
    if (item) {
      removeItem(id, item.item_id);
      setFull(false);
      say(tm('removedFrom', { name: isolate(name) }));
      return;
    }
    const res = addSongs([id], song);
    setFull(res.full.length > 0);
    if (res.added.length > 0) say(tm('addedTo', { name: isolate(name) }));
  };

  const createAndAdd = () => {
    const name = newName.trim();
    if (!song || !name) return;
    const id = createSetlist(name);
    addSongs([id], song);
    setOrder((o) => [id, ...o]);
    setNewName('');
    setNaming(false);
    say(tm('addedTo', { name: isolate(name) }));
  };

  return (
    <Sheet visible={song !== null} onClose={close} title={t('addToTitle')} testID="add-to-setlist" closeLabel={t('close')} fullHeight>
      <View className="flex-1 gap-3">
        {song ? <Text variant="muted">{t('songValue', { title: isolate(song.title), artist: isolate(artistLabel(song.artist, tOther('unknownArtist'))) })}</Text> : null}
        <ScrollView className="shrink" keyboardShouldPersistTaps="handled">
          {naming ? (
            <View className="gap-2 pb-2">
              <TextField
                testID="add-setlist-new-input"
                label={t('nameLabel')}
                placeholder={t('namePlaceholder')}
                value={newName}
                onChangeText={setNewName}
                maxLength={MAX_NAME}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={createAndAdd}
              />
              <Button testID="add-setlist-new" variant="secondary" label={t('addNew')} onPress={createAndAdd} disabled={newName.trim().length === 0} />
            </View>
          ) : (
            <MenuRow testID="add-setlist-new-row" icon="add" label={t('new')} onPress={() => setNaming(true)} />
          )}
          {rows.map((s) => {
            const on = !!song && !!findInSetlist(s.items, song);
            return (
              <Tappable
                key={s.id}
                testID={`add-setlist-${s.id}`}
                feedback="fill"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => toggle(s.id, s.name)}
                className="min-h-14 flex-row items-center gap-3 border-t border-border py-2"
              >
                <View className="flex-1">
                  <Text numberOfLines={1}>{isolate(s.name)}</Text>
                  <Text variant="muted">{t('count', { count: s.items?.length ?? s.song_count })}</Text>
                </View>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.primary : colors.muted} />
              </Tappable>
            );
          })}
        </ScrollView>
        {full ? (
          <Text testID="add-setlist-full" variant="error">
            {t('full')}
          </Text>
        ) : null}
        {last ? (
          <Text testID="add-setlist-status" variant="muted" accessibilityLiveRegion="none">
            {last}
          </Text>
        ) : null}
        <Button testID="add-setlist-done" label={t('done')} onPress={close} />
      </View>
    </Sheet>
  );
}
