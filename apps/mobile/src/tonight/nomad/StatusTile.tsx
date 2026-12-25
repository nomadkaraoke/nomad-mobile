import type { MeResult, NowResult } from '@nomad/api-kjbox';
import { isolate, useTranslations } from '@nomad/i18n';
import { Text } from '@nomad/ui';
import { View } from 'react-native';

import { isLive, nextSong, songParts, splitWait, turnSummary, type TurnSummary } from './model';

/** Summaries a Your-songs row would say again in its own status line (a make-it's row says more, so it keeps its line). */
const ROW_REPEATS: ReadonlySet<TurnSummary['kind']> = new Set(['onStage', 'next', 'afterThis', 'almost', 'position', 'pending', 'queued']);

/** Whether the hero already says what this summary's row would: the row then drops its status line. */
export const heroCoversRow = (kind: TurnSummary['kind']): boolean => ROW_REPEATS.has(kind);

/**
 * The night home's hero: "when am I up?" in large type (spec §4.1 Your songs, A.44, A.47). A place in line shows the
 * number and the rough wait ("#10", "about 41 min"); from two away it shows what to do instead ("You're next. Get
 * ready!"). Green at 3 or fewer from the mic. Nothing when the singer has no live song of their own.
 *
 * `showSong` names the song. The night screen turns it off when that song is the first row of Your songs right
 * below, so the title and status are each on screen once.
 */
export function StatusTile({ me, now, showSong = true }: { me: MeResult; now?: NowResult; showSong?: boolean }) {
  const t = useTranslations('tonight.night');
  const song = nextSong(me);
  const live = me.songs.filter((s) => s.owner !== 'friend' && isLive(s));
  if (!song || !live.length) return null;
  const { summary, urgent } = turnSummary(me, Boolean(now?.now_singing));
  const { title, artist } = songParts(song.request);
  const songLine = artist ? t('songByArtist', { title: isolate(title), artist: isolate(artist) }) : title;
  const label = live.length > 1 ? t('status.labelOf', { count: live.length }) : t('status.label');
  const sentence = summary.kind === 'position' ? t('status.position', { position: summary.position, wait: t('wait', splitWait(summary.etaS)) }) : t(`status.${summary.kind}`);
  // Instructions and the place in line are green once it is nearly time; waiting states stay neutral.
  const tone = urgent ? 'text-success' : '';

  return (
    <View testID="tonight-status-tile" className={`gap-1 rounded-xl border p-4 ${urgent ? 'border-success bg-success/15' : 'border-border bg-card'}`}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text variant="muted">{label}</Text>
        {urgent && summary.kind !== 'onStage' ? (
          <Text testID="tonight-status-urgent" variant="caption" className="text-success">
            {t('status.urgent')}
          </Text>
        ) : null}
      </View>
      {/* The wrapper names the turn state (tonight-status-onStage, -next, -position, …) for E2E in any language. */}
      <View testID={`tonight-status-${summary.kind}`}>
        {summary.kind === 'position' ? (
          // One element for screen readers (and E2E): it reads as the sentence "#10 in line · about 41 min".
          <View testID="tonight-status-summary" accessible accessibilityRole="text" accessibilityLabel={sentence}>
            <Text testID="tonight-status-place" variant="display" className={tone} style={TABULAR}>
              {t('status.place', { position: summary.position })}
            </Text>
            <Text testID="tonight-status-wait" variant="title" className={tone}>
              {t('status.waitAbout', { wait: t('wait', splitWait(summary.etaS)) })}
            </Text>
          </View>
        ) : (
          <Text testID="tonight-status-summary" variant="title" className={tone}>
            {sentence}
          </Text>
        )}
      </View>
      {showSong ? (
        <Text testID="tonight-status-song" variant="bodyStrong">
          {songLine}
        </Text>
      ) : null}
    </View>
  );
}

/** Figures that don't change width as the number ticks down. */
const TABULAR = { fontVariant: ['tabular-nums' as const] };

/** "Now on stage: Sam · Up next: Riley" (A.44), one or two plain lines under the hero. */
export function StageTile({ now }: { now: NowResult }) {
  const t = useTranslations('tonight.night');
  const who = (e: NonNullable<NowResult['now_singing']>) => isolate(e.display_name || e.first_name);
  return (
    <View testID="tonight-stage-tile" className="gap-0.5">
      {now.now_singing ? (
        <View className="flex-row flex-wrap items-baseline gap-x-2">
          <Text variant="muted">{t('stage.label')}</Text>
          <Text testID="tonight-stage-now" variant="bodyStrong" className="shrink">
            {who(now.now_singing)}
          </Text>
          {now.now_singing.song_artist ? (
            <Text variant="muted" numberOfLines={1} className="shrink">
              {isolate(now.now_singing.song_artist)}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text testID="tonight-stage-now" variant="muted">
          {now.queued_count ? t('stage.between') : t('stage.empty')}
        </Text>
      )}
      {now.up_next ? (
        <Text testID="tonight-stage-next" variant="muted">
          {t('stage.upNext', { name: who(now.up_next) })}
        </Text>
      ) : null}
    </View>
  );
}
