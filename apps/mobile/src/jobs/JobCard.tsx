import { retryJob, type JobSummary } from '@nomad/api-gen';
import { jobPhase } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Button, Tappable, Text } from '@nomad/ui';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Image, View } from 'react-native';

import { CompactProgress } from './JobProgress';
import { creditShortage, DEFAULT_COST } from '../credits/balance';
import { openWebHandoff } from './openWebHandoff';
import { youtubeId, youtubeThumbnail } from '../media/youtube';

type Kind = 'working' | 'review' | 'duration' | 'web' | 'done' | 'failed' | 'cancelled';

/** error_details.code gen's audio-download worker sets when a torrent never started (web: StalledDownloadNotice). */
export const STALLED_DOWNLOAD_CODE = 'audio_download_stalled';

const isStalledDownload = (job: JobSummary) =>
  job.status === 'failed' && job.error_details?.code === STALLED_DOWNLOAD_CODE;

/** jobPhase lumps cancelled into failed and every needs-you status together; the card needs them apart. */
export function cardKind(status: string): Kind {
  if (status === 'cancelled') return 'cancelled';
  const phase = jobPhase(status);
  if (phase !== 'needsUser') return phase;
  if (status === 'awaiting_review' || status === 'in_review') return 'review';
  if (status === 'awaiting_duration_confirm') return 'duration';
  return 'web';
}

/**
 * One job on the Make tab (spec §4.6, mockup phone 5). `linked={false}` on the job screen itself, where a working
 * card has nowhere further to go.
 */
export function JobCard({ job, linked = true }: { job: JobSummary; linked?: boolean }) {
  const t = useTranslations('jobs');
  const id = job.job_id;
  const kind = cardKind(job.status);

  const heading = (
    <View className="gap-0.5">
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="shrink font-bold">{job.title || t('untitled')}</Text>
        {kind === 'review' || kind === 'duration' || kind === 'web' ? (
          <Badge testID={`job-needs-you-${id}`} tone="gold" label={t('needsYou')} />
        ) : null}
        {kind === 'done' ? <Badge testID={`job-ready-${id}`} tone="green" label={t('ready')} /> : null}
      </View>
      {job.artist ? <Text variant="muted">{job.artist}</Text> : null}
    </View>
  );

  if (kind === 'done') {
    const videoId = job.state_data?.youtube_url ? youtubeId(job.state_data.youtube_url) : null;
    return (
      <Tappable
        testID={`job-card-${id}`}
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/job/[id]', params: { id } })}
        className="flex-row items-center gap-3 rounded-lg border border-border bg-card p-3"
      >
        {videoId ? (
          // 16:9 thumbnail so a finished song is recognisable at a glance; decorative (the title follows).
          <Image
            testID={`job-thumb-${id}`}
            source={{ uri: youtubeThumbnail(videoId) }}
            accessibilityElementsHidden
            importantForAccessibility="no"
            className="h-14 w-24 rounded-md bg-border"
            resizeMode="cover"
          />
        ) : null}
        <View className="flex-1">{heading}</View>
      </Tappable>
    );
  }

  // Working: compact, and the whole card opens the job screen, where the five steps live.
  if (kind === 'working' && linked) return <WorkingCard job={job} heading={heading} />;

  const gold = kind === 'review' || kind === 'duration' || kind === 'web';
  return (
    // collapsable={false}: a job that becomes cancelled dims this plain View; see PickCard for why that needs pinning.
    <View
      testID={`job-card-${id}`}
      collapsable={false}
      className={`gap-2 rounded-lg border bg-card p-3 ${gold ? 'border-gold/40' : 'border-border'} ${kind === 'cancelled' ? 'opacity-60' : ''}`}
    >
      {heading}
      {kind === 'working' ? <CompactProgress job={job} /> : null}
      {kind === 'review' ? (
        <>
          <Text variant="muted">{t('reviewBody')}</Text>
          {/* The native review (Phase 2): the web stays reachable from its menu. */}
          <Button testID={`job-review-${id}`} label={t('reviewLyrics')} onPress={() => router.push({ pathname: '/review/[id]', params: { id } })} />
        </>
      ) : null}
      {kind === 'web' ? <WebHandoffAction id={id} label={t('finishOnWeb')} testID={`job-web-${id}`} /> : null}
      {kind === 'duration' ? (
        <>
          <Text variant="muted">{t('durationBody')}</Text>
          <Button
            testID={`job-confirm-${id}`}
            label={t('confirmCost')}
            onPress={() => router.push({ pathname: '/job/duration/[id]', params: { id } })}
          />
        </>
      ) : null}
      {kind === 'failed' ? isStalledDownload(job) ? <StalledDownload job={job} /> : <Failed job={job} /> : null}
      {kind === 'cancelled' ? (
        <Text variant="muted" testID={`job-cancelled-${id}`}>
          {t('cancelled')}
        </Text>
      ) : null}
    </View>
  );
}

function Badge({ label, tone, testID }: { label: string; tone: 'gold' | 'green'; testID: string }) {
  const cls = tone === 'gold' ? 'bg-gold/15 text-gold' : 'bg-success/15 text-success';
  return (
    <Text testID={testID} className={`overflow-hidden rounded-full px-2 py-0.5 text-xs font-bold ${cls}`}>
      {label}
    </Text>
  );
}

function WorkingCard({ job, heading }: { job: JobSummary; heading: ReactNode }) {
  const id = job.job_id;
  return (
    <Tappable
      testID={`job-card-${id}`}
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/job/[id]', params: { id } })}
      className="gap-2 rounded-lg border border-border bg-card p-3"
    >
      {heading}
      <CompactProgress job={job} />
    </Tappable>
  );
}

/**
 * Trying a failed job again costs its credit again (it was refunded). When gen answers 402 (not enough credits,
 * or a balance below zero), go to the credits screen, which says what is needed and why; returns whether it did.
 * Afterwards the person is back on this card to try again.
 */
function sendToCreditsOn402(e: unknown, job: JobSummary, queryClient: QueryClient): boolean {
  const shortage = creditShortage(e);
  if (!shortage) return false;
  // The credits screen reads the balance; make sure it is the one gen just judged.
  void queryClient.invalidateQueries({ queryKey: ['me'] });
  router.push({
    pathname: '/credits',
    params: {
      returnTo: '/(tabs)/make',
      need: String(shortage.required ?? DEFAULT_COST),
      ...(job.title ? { title: job.title } : {}),
    },
  });
  return true;
}

type WebHandoffActionProps = { id: string; label: string; testID: string; variant?: 'primary' | 'secondary' };

/** Opens the job on the website (signed-in handoff) for the needs-you steps the app doesn't do natively. */
function WebHandoffAction({ id, label, testID, variant }: WebHandoffActionProps) {
  const t = useTranslations('jobs');
  const queryClient = useQueryClient();
  const open = useMutation({ mutationFn: () => openWebHandoff(id, queryClient) });
  return (
    <>
      <Button testID={testID} variant={variant} label={label} loading={open.isPending} onPress={() => open.mutate()} />
      {open.isError ? (
        <Text variant="error" testID={`${testID}-error`}>
          {t('openFailed')}
        </Text>
      ) : null}
    </>
  );
}

/** After a retry: the list, and the job screen's own copy (it doesn't poll a failed job, so it would stay "failed"). */
function refreshJob(queryClient: QueryClient, id: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ['jobs'] }),
    queryClient.invalidateQueries({ queryKey: ['job', id] }),
  ]);
}

/**
 * A failed job whose torrent never started (its only source was offline): no raw error, just
 * Keep trying (gen waits up to an hour) or choose different audio on the website.
 */
function StalledDownload({ job }: { job: JobSummary }) {
  const t = useTranslations('jobs');
  const queryClient = useQueryClient();
  const id = job.job_id;
  const keepTrying = useMutation({
    mutationFn: () => retryJob(id, { keepTrying: true }),
    onError: (e) => void sendToCreditsOn402(e, job, queryClient),
    onSettled: () => refreshJob(queryClient, id),
  });
  return (
    <>
      <View testID={`job-stalled-${id}`} className="gap-1">
        <Text className="font-semibold text-gold">{t('stalledTitle')}</Text>
        <Text variant="muted">{job.error_details?.keep_trying ? t('stalledBodyExtended') : t('stalledBody')}</Text>
      </View>
      {job.credit_refunded ? (
        <Text variant="muted" testID={`job-refunded-${id}`}>
          {t('refunded')}
        </Text>
      ) : null}
      <Button
        testID={`job-keep-trying-${id}`}
        label={t('keepTrying')}
        loading={keepTrying.isPending}
        onPress={() => keepTrying.mutate()}
      />
      {keepTrying.isError && !creditShortage(keepTrying.error) ? (
        <Text variant="error" testID={`job-keep-trying-error-${id}`}>
          {t('retryFailed')}
        </Text>
      ) : null}
      <WebHandoffAction id={id} label={t('chooseAudioOnWeb')} testID={`job-web-${id}`} variant="secondary" />
    </>
  );
}

function Failed({ job }: { job: JobSummary }) {
  const t = useTranslations('jobs');
  const tc = useTranslations('common');
  const queryClient = useQueryClient();
  const id = job.job_id;
  const [open, setOpen] = useState(false);
  const retry = useMutation({
    mutationFn: () => retryJob(id),
    onError: (e) => void sendToCreditsOn402(e, job, queryClient),
    onSettled: () => refreshJob(queryClient, id),
  });
  return (
    <>
      <Text>{t('failed')}</Text>
      {job.credit_refunded ? (
        <Text variant="muted" testID={`job-refunded-${id}`}>
          {t('refunded')}
        </Text>
      ) : null}
      {job.error_message ? (
        <Tappable
          testID={`job-error-${id}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((o) => !o)}
          className="min-h-11 justify-center gap-1"
        >
          <Text variant="muted">{`${open ? '▾' : '▸'} ${t('details')}`}</Text>
          {open ? (
            <Text variant="muted" testID={`job-error-text-${id}`} selectable>
              {job.error_message}
            </Text>
          ) : null}
        </Tappable>
      ) : null}
      <Button
        testID={`job-retry-${id}`}
        variant="secondary"
        label={tc('retry')}
        loading={retry.isPending}
        onPress={() => retry.mutate()}
      />
      {retry.isError && !creditShortage(retry.error) ? (
        <Text variant="error" testID={`job-retry-error-${id}`}>
          {t('retryFailed')}
        </Text>
      ) : null}
    </>
  );
}
