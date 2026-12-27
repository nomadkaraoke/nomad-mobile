import type { MeSong } from '@nomad/core';
import { queryLibrary } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { colors, List, Tappable, Text } from '@nomad/ui';
import { router, Stack, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useLibraryFilter } from '../../find/library';
import { CollectionRow } from '../../me/CollectionRow';
import { MeSongMenu } from '../../me/MeSongMenu';
import { INITIAL_FILTER, SongsFilters, toQuery, type SongsFilter } from '../../me/SongsFilters';
import { useLibrary } from '../../me/useLibrary';
import { useOffline } from '../../net/useOffline';
import { Loading } from '../../ui/Loading';

const VIBE_ORDER = ['party', 'ballad', 'warm_up', 'duet', 'emotional', 'rock_out', 'singalong'];

/**
 * Me -> All your songs: everything you've sung, saved or put on a setlist. Search, one control row (Sort, Filters,
 * Saved, Great) and the list; "Add songs I've sung" is the + in the header.
 */
export default function SongsScreen() {
  const t = useTranslations('me.songs');
  const offline = useOffline();
  const { items, loading, error, refetch } = useLibrary();
  const library = useLibraryFilter((s) => s.filter);
  const [filter, setFilter] = useState<SongsFilter>(INITIAL_FILTER);
  const [menu, setMenu] = useState<MeSong | null>(null);
  const vibesInUse = useMemo(() => {
    const used = new Set(items.flatMap((s) => s.vibes));
    return VIBE_ORDER.filter((v) => used.has(v));
  }, [items]);
  const rows = useMemo(() => queryLibrary(items, toQuery(filter, library)), [items, filter, library]);

  const empty = loading ? (
    <Loading testID="me-songs-loading" />
  ) : error ? (
    <Tappable testID="me-songs-error" accessibilityRole="button" onPress={refetch} className="min-h-11 px-4 py-3">
      <Text variant="error">{t('loadError')}</Text>
    </Tappable>
  ) : (
    <Text testID="me-songs-empty" variant="muted" className="px-4 py-3">
      {items.length === 0 ? t('empty') : t('emptyFiltered')}
    </Text>
  );

  return (
    <View testID="me-songs" className="flex-1 bg-bg">
      <Stack.Screen
        options={{
          headerRight: () => (
            <Tappable testID="me-songs-add-past" accessibilityRole="button" accessibilityLabel={t('addPast')} onPress={() => router.push('/me/sung-before' as Href)} className="h-11 w-11 items-center justify-center">
              <Ionicons name="add" size={26} color={colors.text} />
            </Tappable>
          ),
        }}
      />
      {offline ? (
        <Text testID="me-songs-offline" variant="muted" className="px-4 pt-2">
          {t('offline')}
        </Text>
      ) : null}
      {/* Above the list, not its header: the controls stay put while the songs scroll. */}
      <SongsFilters value={filter} onChange={setFilter} vibesInUse={vibesInUse} resultCount={rows.length} />
      <List<MeSong>
        testID="me-songs-list"
        data={rows}
        keyExtractor={(s) => s.key}
        renderItem={(s, i) => (
          <View className="px-4">
            <CollectionRow song={s} index={i} onMenu={setMenu} />
          </View>
        )}
        ListEmptyComponent={empty}
      />
      <MeSongMenu song={menu} onClose={() => setMenu(null)} />
    </View>
  );
}
