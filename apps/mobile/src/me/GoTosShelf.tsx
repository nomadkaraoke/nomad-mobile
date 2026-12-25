import type { RecSong } from '@nomad/api-decide';
import { isGoTo, queryLibrary, type MeSong } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { Button, SongRow, Text } from '@nomad/ui';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { artistLabel } from '../tonight/log/logStore';
import { useFitMeta, type BadgeFit } from '../voice/FitBadge';
import { MeSongMenu } from './MeSongMenu';
import { Shelf } from './Shelf';
import { openSongHref } from './songHref';
import { useRecsGoTos } from './useRecsGoTos';

const MAX = 5;

/** A shelf row: what the song link needs, plus decide's fit for the recs rows. */
type GoToRow = Pick<MeSong, 'key' | 'song_key' | 'artist' | 'title'> & { fit: BadgeFit | null };

/**
 * The shelf's songs (spec §6.5 item 3). With decide's go_tos section: its songs first (catalogued, with a karaoke
 * version and their fit), minus any the phone has a newer negative signal for: hidden, a latest feel of "not for
 * me", or a pending write that leaves it no longer a go-to (e.g. great downgraded to ok). A phone library that is
 * merely behind decide (a lower times_sung, no pending write) never drops one. Then the phone's go-tos decide can't
 * know yet: catalogued ones with pending writes, and uncatalogued ones (which the section can never hold). Without
 * the section: the phone's go-tos as in 4a. Deduped by library identity, five at most.
 */
export function goToRows(items: MeSong[], recs: RecSong[] | null, pending: ReadonlySet<string>): GoToRow[] {
  const local = queryLibrary(items, { sort: 'goto' }).filter(isGoTo);
  if (!recs) return local.slice(0, MAX).map((s) => ({ ...s, fit: null }));
  const byKey = new Map(items.map((s) => [s.key, s]));
  const seen = new Set<string>();
  const out: GoToRow[] = [];
  const add = (row: GoToRow) => {
    if (out.length >= MAX || seen.has(row.key)) return;
    seen.add(row.key);
    out.push(row);
  };
  for (const r of recs) {
    const mine = byKey.get(r.song_key);
    if (mine && (mine.hidden || mine.latest_feel === 'bad' || (pending.has(mine.key) && !isGoTo(mine)))) continue;
    add({ key: r.song_key, song_key: r.song_key, artist: r.artist, title: r.title, fit: r.fit ?? null });
  }
  for (const s of local) if (s.song_key == null || pending.has(s.key)) add({ ...s, fit: null });
  return out;
}

/** Your go-tos: the songs you reliably sing well (the shared isGoTo rule), most-sung first, five at most. */
export function GoTosShelf({ items, pending }: { items: MeSong[]; pending: ReadonlySet<string> }) {
  const t = useTranslations('me.home');
  const ts = useTranslations('me.songs');
  const tu = useTranslations('tonight.other');
  const fitMeta = useFitMeta();
  const [menu, setMenu] = useState<GoToRow | null>(null);
  const recs = useRecsGoTos();
  const goTos = useMemo(() => goToRows(items, recs, pending), [items, recs, pending]);
  return (
    <Shelf
      testID="me-gotos"
      title={t('gotosTitle')}
      onSeeAll={goTos.length ? () => router.push('/me/songs' as Href) : undefined}
      empty={
        goTos.length === 0 ? (
          <View className="gap-2 rounded-xl border border-border bg-card p-3">
            <Text variant="muted">{t('gotosEmpty')}</Text>
            <Button testID="me-gotos-empty-cta" label={t('gotosEmptyCta')} variant="secondary" onPress={() => router.push('/me/sung-before' as Href)} />
          </View>
        ) : undefined
      }
    >
      {/* Flat rows, the same as Discover's picks: no card around each song. */}
      <View>
        {goTos.map((s, i) => {
          const fit = fitMeta(s.fit, `me-goto-fit-${i}`);
          const artist = artistLabel(s.artist, tu('unknownArtist'));
          return (
            <SongRow
              key={s.key}
              testID={`me-goto-${i}`}
              title={isolate(s.title)}
              artist={isolate(artist)}
              meta={fit ? [fit] : []}
              accessibilityLabel={[s.title, artist, fit?.label].filter(Boolean).join(', ')}
              onPress={() => openSongHref(s)}
              onLongPress={() => setMenu(s)}
              menu={{ testID: `me-goto-menu-${i}`, accessibilityLabel: ts('menuOpen', { title: isolate(s.title) }), onPress: () => setMenu(s) }}
            />
          );
        })}
      </View>
      <MeSongMenu song={menu} onClose={() => setMenu(null)} />
    </Shelf>
  );
}
