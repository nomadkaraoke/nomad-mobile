import { karaokeStats, type MeSong, type PendingLog } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { Chip, ChipRow, Text } from '@nomad/ui';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { artistLabel } from '../tonight/log/logStore';

function Stat({ testID, value, label, full }: { testID: string; value: number; label: string; full: string }) {
  return (
    // One element for screen readers and flows: "3 songs", not a number and a word read apart.
    <View testID={testID} accessible accessibilityLabel={full} className="w-1/2 py-1.5">
      <Text variant="title">{value}</Text>
      <Text variant="muted">{label}</Text>
    </View>
  );
}

function Fact({ testID, label, value, full }: { testID: string; label: string; value: string; full: string }) {
  return (
    <View testID={testID} accessible accessibilityLabel={full} className="min-h-11 flex-row items-center justify-between gap-3 border-t border-border py-2">
      <Text variant="muted">{label}</Text>
      <Text numberOfLines={1} className="shrink text-end">
        {value}
      </Text>
    </View>
  );
}

/**
 * Karaoke stats with a This year / All time switch (counts come from the library and the log mirror): songs,
 * performances, nights and venues as a 2 by 2 grid of numbers, then top artist and most sung as rows.
 */
export function StatsCard({ items, log }: { items: MeSong[]; log: PendingLog[] }) {
  const t = useTranslations('me.home');
  const tu = useTranslations('tonight.other');
  const [scope, setScope] = useState<'year' | 'all'>('year');
  const stats = useMemo(() => karaokeStats(items, log, scope === 'year' ? { year: new Date().getFullYear() } : {}), [items, log, scope]);
  const topArtist = stats.topArtist ? isolate(artistLabel(stats.topArtist, tu('unknownArtist'))) : null;
  return (
    <View testID="me-stats" className="gap-2">
      <Text accessibilityRole="header" className="text-lg font-bold">
        {t('statsTitle')}
      </Text>
      <ChipRow testID="me-stats-scope">
        <Chip testID="me-stats-year" label={t('thisYear')} selected={scope === 'year'} onPress={() => setScope('year')} role="radio" />
        <Chip testID="me-stats-all" label={t('allTime')} selected={scope === 'all'} onPress={() => setScope('all')} role="radio" />
      </ChipRow>
      {stats.performances === 0 ? (
        <Text testID="me-stats-empty" variant="muted">
          {t('statsEmpty')}
        </Text>
      ) : (
        <View>
          <View className="flex-row flex-wrap">
            <Stat testID="me-stats-songs" value={stats.songs} label={t('statSongs', { count: stats.songs })} full={t('songs', { count: stats.songs })} />
            <Stat testID="me-stats-performances" value={stats.performances} label={t('statPerformances', { count: stats.performances })} full={t('performances', { count: stats.performances })} />
            <Stat testID="me-stats-nights" value={stats.nights} label={t('statNights', { count: stats.nights })} full={t('nights', { count: stats.nights })} />
            <Stat testID="me-stats-venues" value={stats.venues} label={t('statVenues', { count: stats.venues })} full={t('venues', { count: stats.venues })} />
          </View>
          {topArtist ? <Fact testID="me-stats-top-artist" label={t('topArtistLabel')} value={topArtist} full={t('topArtist', { artist: topArtist })} /> : null}
          {stats.mostSung ? (
            <Fact
              testID="me-stats-most-sung"
              label={t('mostSungLabel')}
              value={t('mostSungValue', { song: isolate(stats.mostSung.title), count: stats.mostSung.count })}
              full={t('mostSung', { song: isolate(stats.mostSung.title), count: stats.mostSung.count })}
            />
          ) : null}
          {stats.greatShare !== null ? (
            <Text testID="me-stats-great" variant="muted" className="border-t border-border pt-2">
              {t('greatShare', { percent: Math.round(stats.greatShare * 100) })}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
