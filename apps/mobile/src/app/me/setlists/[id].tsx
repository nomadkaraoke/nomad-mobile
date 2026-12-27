import type { PlaylistItemOut } from '@nomad/api-decide';
import { isolate, useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { Button, Chip, colors, List, MenuRow, Sheet, Tappable, Text, useToast } from '@nomad/ui';
import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, View } from 'react-native';

import { openSignIn } from '../../../auth/signInUi';
import { useAuth } from '../../../auth/store';
import { identifiedIntent, typedIntent, useMakeIntent } from '../../../make/intentStore';
import { MeSongMenu } from '../../../me/MeSongMenu';
import { SetlistItemRow, itemSong, needsMake } from '../../../me/SetlistItemRow';
import { SetlistNameSheet } from '../../../me/SetlistNameSheet';
import { SetlistSearchSheet } from '../../../me/SetlistSearchSheet';
import { useSetlists } from '../../../me/useSetlists';
import { useAfterDismiss } from '../../../ui/useAfterDismiss';
import { Loading } from '../../../ui/Loading';

/** How long "Removed · Undo" stays. */
const UNDO_MS = 6_000;

/**
 * The order being edited, plus any song the setlist has gained since, at the end. Matched by item id or by song: a
 * queued item's local id is replaced by decide's once it is sent, and that must not read as a new song.
 */
function withGained(order: PlaylistItemOut[], live: PlaylistItemOut[]): PlaylistItemOut[] {
  const name = (x: PlaylistItemOut) => `${x.artist ?? ''}\u0000${x.title ?? ''}`;
  const ids = new Set(order.map((x) => x.item_id));
  const keys = new Set(order.map((x) => x.song_key).filter(Boolean));
  const names = new Set(order.map(name));
  const gained = live.filter((x) => !ids.has(x.item_id) && !(x.song_key && keys.has(x.song_key)) && !names.has(name(x)));
  return gained.length ? [...order, ...gained] : order;
}

/** A setlist song as Me's row menu takes it, with the item it came from (Remove and Make it need it). */
type MenuItem = { item: PlaylistItemOut; artist: string; title: string; song_key?: string };

/**
 * One setlist. Its name is the screen's title; under it a count line and two chips (Add songs, Edit); Rename and
 * Delete are in the header's ⋯. Rows are numbered, open the song on tap and have one ⋯ menu each. Edit turns the
 * rows into a list to reorder with up and down buttons, saved explicitly.
 */
export default function SetlistScreen() {
  const t = useTranslations('me.setlists');
  const tc = useTranslations('common');
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useAuth((s) => s.state.status === 'signedIn');
  const { setlists, loading, renameSetlist, setItems, addSongs, removeItem, restoreItem, deleteSetlist } = useSetlists();
  const toast = useToast();
  const tm = useTranslations('me.toast');
  const list = setlists.find((s) => s.id === id);
  const [renaming, setRenaming] = useState(false);
  const [adding, setAdding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menu, setMenu] = useState<MenuItem | null>(null);
  const listMenu = useAfterDismiss();
  const [order, setOrder] = useState<PlaylistItemOut[] | null>(null);
  const [full, setFull] = useState(false);
  const undoToast = useRef<number | null>(null);

  if (!list) {
    return (
      <View testID="setlist" className="flex-1 bg-bg p-4">
        {loading ? (
          <Loading testID="setlist-loading" />
        ) : (
          <Text testID="setlist-not-found" variant="muted">
            {t('notFound')}
          </Text>
        )}
      </View>
    );
  }

  const items = list.items ?? [];
  // While editing, a song the setlist gained since Edit was tapped (an Undo, a sync) joins the end: Save writes
  // what is shown, so it can never drop a song the snapshot didn't have.
  const shown = order ? withGained(order, items) : items;
  const editing = order !== null;

  const confirmDelete = () =>
    Alert.alert(t('deleteTitle'), t('deleteBody', { name: isolate(list.name) }), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => {
          deleteSetlist(list.id);
          if (router.canGoBack()) router.back();
          else router.replace('/me/setlists' as Href);
        },
      },
    ]);

  const make = (item: PlaylistItemOut) => {
    const s = itemSong(item);
    useMakeIntent.getState().set(s.song_key ? identifiedIntent({ artist: s.artist, title: s.title, song_key: s.song_key }) : typedIntent({ artist: s.artist, title: s.title, editedFields: [] }));
    if (signedIn) router.push('/make/new');
    else openSignIn('/make/new');
  };

  /** Remove is immediate (no confirm): the toast's Undo puts the song back where it was, through the same outbox. */
  const remove = (item: PlaylistItemOut) => {
    const index = items.findIndex((x) => x.item_id === item.item_id);
    const song = { artist: item.artist, title: item.title, song_key: item.song_key ?? null };
    removeItem(list.id, item.item_id);
    undoToast.current = toast.show({
      message: tm('removed'),
      testID: 'setlist-removed-toast',
      duration: UNDO_MS,
      action: { label: tm('undo'), testID: 'setlist-undo', onPress: () => restoreItem(list.id, index, song) },
    });
  };

  /** Undo restores into the live list, which Edit doesn't show in place: the toast goes when Edit starts. */
  const startEdit = () => {
    if (undoToast.current !== null) toast.hide(undoToast.current);
    undoToast.current = null;
    setOrder(items);
  };

  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= shown.length) return;
    const next = [...shown];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setOrder(next);
  };

  const saveOrder = () => {
    if (order) {
      const ok = setItems(list.id, shown.map((x) => ({ item_id: x.item_id, song_key: x.song_key, artist: x.artist, title: x.title })));
      if (!ok) {
        setFull(true); // refused (past 500): stay in edit mode so the order isn't lost
        return;
      }
    }
    setFull(false);
    setOrder(null);
  };

  const header = (
    <View className="gap-3 px-4 pb-2 pt-3">
      <Text testID="setlist-count" variant="muted">
        {t('count', { count: items.length })}
      </Text>
      {editing ? (
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button testID="setlist-order-save" label={t('saveOrder')} onPress={saveOrder} />
          </View>
          <View className="flex-1">
            <Button testID="setlist-order-cancel" variant="secondary" label={t('cancelOrder')} onPress={() => setOrder(null)} />
          </View>
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-2">
          <Chip testID="setlist-add" leading="+" label={t('add')} selected={false} onPress={() => setAdding(true)} />
          {items.length > 1 ? <Chip testID="setlist-edit-order" label={t('edit')} selected={false} onPress={startEdit} /> : null}
        </View>
      )}
      {full ? (
        <Text testID="setlist-full" variant="error">
          {t('full')}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View testID="setlist" className="flex-1 bg-bg">
      {/* The setlist's own name is the native header's title (it was "Setlist" over the name in the page). */}
      <Stack.Screen
        options={{
          title: list.name,
          headerRight: () => (
            <Tappable testID="setlist-menu" accessibilityRole="button" accessibilityLabel={t('menuLabel')} onPress={() => setMenuOpen(true)} className="h-11 w-11 items-center justify-center">
              <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
            </Tappable>
          ),
        }}
      />
      {/* The header changes height (Edit order swaps the button row for Save / Cancel): with FlashList holding the
          visible rows still, that scrolled the setlist's name and buttons out of view. Let the rows move instead. */}
      <List
        showNewRowsAtTop
        testID="setlist-items"
        data={shown}
        extraData={editing}
        keyExtractor={(x) => x.item_id}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Text testID="setlist-empty" variant="muted" className="px-4">
            {t('itemsEmpty')}
          </Text>
        }
        renderItem={(item, i) => (
          <View className="px-4">
            <SetlistItemRow
              item={item}
              index={i}
              count={shown.length}
              editing={editing}
              onMove={(by) => move(i, by)}
              onMenu={() => {
                const song = itemSong(item);
                setMenu({ item, artist: song.artist, title: song.title, ...(song.song_key ? { song_key: song.song_key } : {}) });
              }}
            />
          </View>
        )}
      />
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} onDismiss={listMenu.onDismiss} testID="setlist-menu-sheet" closeLabel={tc('cancel')} title={isolate(list.name)}>
        <MenuRow
          testID="setlist-rename"
          icon="create-outline"
          label={t('rename')}
          onPress={() => {
            setMenuOpen(false);
            listMenu.then(() => setRenaming(true));
          }}
        />
        <MenuRow
          testID="setlist-delete"
          icon="trash-outline"
          label={t('deleteSetlist')}
          onPress={() => {
            setMenuOpen(false);
            listMenu.then(confirmDelete);
          }}
        />
      </Sheet>
      {/* One menu for the list, not one per row: closing after Mark as sung must not remount it, or the survey it
          offers next is lost. */}
      <MeSongMenu
        song={menu}
        onClose={() => setMenu(null)}
        onMake={menu && needsMake(menu.item) ? (m) => make(m.item) : undefined}
        remove={{ label: t('removeFrom'), onPress: (m) => remove(m.item) }}
      />
      <SetlistNameSheet visible={renaming} initial={list.name} title={t('renameTitle')} onSave={(name) => renameSetlist(list.id, name)} onClose={() => setRenaming(false)} />
      <SetlistSearchSheet
        visible={adding}
        onClose={() => setAdding(false)}
        onPick={(song) => {
          const res = addSongs([list.id], song);
          setFull(res.full.length > 0);
          return res.full.length === 0;
        }}
      />
    </View>
  );
}
