import { getJob, type JobDetail } from '@nomad/api-gen';
import { useTranslations } from '@nomad/i18n';
import { Button, NomadLoader, Screen, Tappable, Text, useAnnounce } from '@nomad/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import type { File } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { jobStep } from '@nomad/core';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Share, View } from 'react-native';

import { cachedJobSummary } from '../../jobs/cachedJob';
import { cardKind, JobCard } from '../../jobs/JobCard';
import { CanCloseLine, ProgressBar, SlowLine, StepList } from '../../jobs/JobProgress';
import { isUnfinished, jobsPoll } from '../../jobs/useMyJobs';
import { discardMp4, downloadMp4, fetchMp4, Mp4ArchivedError, signedMp4Url } from '../../jobs/downloadMp4';
import { copiedFeedback } from '../../jobs/readyUi';
import { openYouTube, youtubeId, youtubeShortUrl, youtubeThumbnail, youtubeTitle } from '../../media/youtube';

type Transfer =
  | { kind: 'idle' | 'saved' | 'denied' | 'archived' | 'failed' }
  | { kind: 'busy'; progress: number | null };

/**
 * Ready screen (spec §4.7): the YouTube video is the hero (thumbnail, gen's title, the youtu.be link)
 * with Copy link and Share. Without a YouTube link the MP4 plays in the app. Download MP4 saves the
 * 720p render to Photos either way. No QR code: KJs are unlikely to scan one.
 */
export default function ReadyScreen() {
  const t = useTranslations('ready');
  const tc = useTranslations('common');
  const tJobs = useTranslations('jobs');
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();

  const job = useQuery({
    queryKey: ['job', id],
    queryFn: (): Promise<JobDetail> => getJob(id),
    // The Make tab's copy shows the YouTube block at once while the full job loads.
    placeholderData: (): JobDetail | undefined => {
      const summary = cachedJobSummary(queryClient, id);
      return summary && { ...summary, download_urls: undefined };
    },
    // An unfinished job keeps this screen live: the steps move on, and it becomes the ready screen when done.
    refetchInterval: (query) => (query.state.data && isUnfinished(query.state.data) ? jobsPoll.intervalMs : false),
  });

  // The Make tab's list learns of a change seen here (finished, needs you) without waiting for its own poll.
  const status = job.data?.status;
  const lastStatus = useRef(status);
  useEffect(() => {
    if (lastStatus.current !== undefined && status !== undefined && lastStatus.current !== status) {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
    }
    lastStatus.current = status;
  }, [status, queryClient]);

  const [transfer, setTransfer] = useState<Transfer>({ kind: 'idle' });
  // The MP4 fetched for in-app playback; Download saves it without fetching again.
  const [local, setLocal] = useState<File | null>(null);
  const busy = transfer.kind === 'busy';
  // A late progress event (after the save, or after a failure) must not bring the progress line back.
  const onProgress = (progress: number | null) =>
    setTransfer((prev) => (prev.kind === 'busy' ? { kind: 'busy', progress } : prev));

  // The player's cached MP4 goes when it's replaced or the screen closes (Photos keeps its own copy).
  useEffect(() => {
    if (!local) return;
    return () => discardMp4(local);
  }, [local]);

  const fail = (e: unknown) => setTransfer({ kind: e instanceof Mp4ArchivedError ? 'archived' : 'failed' });

  const onDownload = async () => {
    setTransfer({ kind: 'busy', progress: null });
    try {
      setTransfer({ kind: await downloadMp4(id, { onProgress, cached: local ?? undefined }) });
    } catch (e) {
      fail(e);
    }
  };

  const onPlay = async () => {
    setTransfer({ kind: 'busy', progress: null });
    try {
      setLocal(await fetchMp4(id, onProgress));
      setTransfer({ kind: 'idle' });
    } catch (e) {
      fail(e);
    }
  };

  if (!job.data) {
    return (
      <Screen testID="ready-screen" underHeader>
        {job.isError ? (
          <>
            <Text variant="error">{tc('error')}</Text>
            <Button testID="ready-reload" variant="secondary" label={tc('retry')} onPress={() => void job.refetch()} />
          </>
        ) : (
          <NomadLoader testID="ready-loading" label={tJobs('loading')} />
        )}
      </Screen>
    );
  }

  const data: JobDetail = job.data;
  if (data.status !== 'complete') return <Unfinished job={data} />;

  const ytId = data.state_data?.youtube_url ? youtubeId(data.state_data.youtube_url) : null;
  const signed = signedMp4Url(data);
  const playUri = signed ?? local?.uri ?? null;

  return (
    <Screen testID="ready-screen" underHeader scroll>
      <View className="gap-1">
        <Text testID="ready-heading" variant="title">
          {t('heading')}
        </Text>
        {ytId ? (
          <Text testID="ready-next-step" variant="muted">
            {t('giveToKj')}
          </Text>
        ) : null}
      </View>
      {ytId ? (
        <YouTubeBlock id={ytId} title={youtubeTitle(data)} />
      ) : job.isPlaceholderData ? (
        <NomadLoader testID="ready-loading" label={tc('loading')} />
      ) : playUri ? (
        <Player uri={playUri} />
      ) : (
        <Tappable
          testID="ready-play"
          accessibilityRole="button"
          accessibilityLabel={t('play')}
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={() => void onPlay()}
          className="aspect-video items-center justify-center rounded-lg border border-border bg-card"
        >
          {busy ? <ActivityIndicator /> : <Text className="font-semibold">{t('play')}</Text>}
        </Tappable>
      )}

      {!ytId ? (
        <Text variant="subtitle" numberOfLines={2}>
          {data.title}
        </Text>
      ) : null}

      <Button testID="ready-download" variant="secondary" label={t('downloadMp4')} disabled={busy} onPress={() => void onDownload()} />
      <TransferStatus transfer={transfer} />
    </Screen>
  );
}

/**
 * A job that isn't finished (spec §4.6; Phase 7): the live steps while it is being made, the action when it needs
 * the singer, or what went wrong. The screen's query keeps polling, so this turns into the ready screen by itself.
 */
function Unfinished({ job }: { job: JobDetail }) {
  const t = useTranslations('ready');
  const tTabs = useTranslations('tabs');
  const tJobs = useTranslations('jobs');
  const id = job.job_id;
  const kind = cardKind(job.status);

  if (kind === 'working') {
    return (
      <Screen testID="ready-screen" underHeader scroll>
        <View className="gap-1">
          <Text variant="title">{job.title || tJobs('untitled')}</Text>
          {job.artist ? <Text variant="muted">{job.artist}</Text> : null}
        </View>
        <View testID="ready-not-ready" className="gap-3">
          <Text variant="subtitle">{tJobs('makingTitle')}</Text>
          <ProgressBar job={job} />
          <StepList job={job} />
          <SlowLine job={job} />
          {/* Before the lyrics step, so "Needs you" isn't a surprise later. */}
          {jobStep(job.status).step < 3 ? (
            <Text variant="muted" testID="ready-may-ask-lyrics">
              {tJobs('mayAskLyrics')}
            </Text>
          ) : null}
          <CanCloseLine id={id} />
        </View>
      </Screen>
    );
  }

  if (kind === 'review') {
    return (
      <Screen testID="ready-screen" underHeader>
        <Text variant="title">{job.title}</Text>
        <Text variant="muted">{tJobs('reviewBody')}</Text>
        <Button
          testID="ready-review"
          label={tJobs('reviewLyrics')}
          onPress={() => router.push({ pathname: '/review/[id]', params: { id } })}
        />
      </Screen>
    );
  }

  // A finished status that isn't "complete" (prep only): nothing to show here yet.
  if (kind === 'done') {
    return (
      <Screen testID="ready-screen" underHeader>
        <Text variant="title">{job.title}</Text>
        <Text variant="muted" testID="ready-not-ready">
          {t('notReady', { tab: tTabs('make') })}
        </Text>
      </Screen>
    );
  }

  // Needs a cost confirm or the website, failed or cancelled: the Make tab's card, with its own actions.
  return (
    <Screen testID="ready-screen" underHeader scroll>
      <JobCard job={job} linked={false} />
    </Screen>
  );
}

function YouTubeBlock({ id, title }: { id: string; title: string }) {
  const t = useTranslations('ready');
  const url = youtubeShortUrl(id);
  const announce = useAnnounce();
  // "Copied" replaces the button's label in place for a few seconds: no toast, and nothing moves.
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const onCopy = async () => {
    await Clipboard.setStringAsync(url);
    setCopied(true);
    announce(t('copied'));
    // Copying again restarts the timer.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), copiedFeedback.ms);
  };

  // Android shares only `message`; iOS shares `url` alongside it, so the link goes in once.
  const onShare = () =>
    void Share.share({ url, message: Platform.OS === 'ios' ? title : `${title}\n${url}` }).catch(() => {});

  return (
    <View testID="ready-youtube" className="gap-3">
      <Tappable
        testID="ready-youtube-open"
        accessibilityRole="link"
        accessibilityLabel={t('openInYouTube')}
        onPress={() => void openYouTube(id)}
        className="gap-2"
      >
        <View className="items-center justify-center overflow-hidden rounded-lg bg-card">
          <Image
            testID="ready-youtube-thumbnail"
            source={{ uri: youtubeThumbnail(id) }}
            accessibilityIgnoresInvertColors
            style={{ width: '100%', aspectRatio: 16 / 9 }}
          />
          {/* A play mark, so the picture reads as a video that opens. */}
          <View
            testID="ready-youtube-play-mark"
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="absolute size-16 items-center justify-center rounded-full bg-black/60"
          >
            <Ionicons name="play" size={30} color="#FFFFFF" />
          </View>
        </View>
        <Text testID="ready-youtube-title" numberOfLines={2} className="text-lg font-bold">
          {title}
        </Text>
        <Text variant="label" className="text-primary">
          {t('openInYouTube')}
        </Text>
      </Tappable>
      <View className="flex-row">
        <Text testID="ready-youtube-link" selectable style={{ flexShrink: 1 }} className="text-2xl font-semibold text-primary">
          {`youtu.be/${id}`}
        </Text>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1">
          {/* The testID follows the state, so flows and tests can wait for "Copied" as they did for the old toast. */}
          <Button
            testID={copied ? 'ready-copied' : 'ready-copy'}
            label={copied ? t('copied') : t('copyLink')}
            onPress={() => void onCopy()}
          />
        </View>
        <View className="flex-1">
          <Button testID="ready-share" variant="secondary" label={t('share')} onPress={onShare} />
        </View>
      </View>
    </View>
  );
}

function Player({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return (
    <VideoView
      testID="ready-player"
      player={player}
      nativeControls
      contentFit="contain"
      style={{ width: '100%', aspectRatio: 16 / 9 }}
    />
  );
}

function TransferStatus({ transfer }: { transfer: Transfer }) {
  const t = useTranslations('ready');
  switch (transfer.kind) {
    case 'busy':
      return (
        <Text testID="ready-progress" variant="muted" accessibilityLiveRegion="polite">
          {transfer.progress === null
            ? t('downloadingNoSize')
            : t('downloading', { percent: Math.round(transfer.progress * 100) })}
        </Text>
      );
    case 'saved':
      return (
        <Text testID="ready-saved" accessibilityLiveRegion="polite" className="font-semibold text-success">
          {Platform.OS === 'android' ? t('savedGallery') : t('saved')}
        </Text>
      );
    case 'denied':
      return (
        <View testID="ready-denied" className="gap-2">
          <Text variant="muted">{t('permissionDenied')}</Text>
          <Button testID="ready-open-settings" variant="secondary" label={t('openSettings')} onPress={() => void Linking.openSettings()} />
        </View>
      );
    case 'archived':
      return (
        <Text testID="ready-archived" variant="muted">
          {t('archived')}
        </Text>
      );
    case 'failed':
      return (
        <Text testID="ready-download-failed" variant="error">
          {t('downloadFailed')}
        </Text>
      );
    default:
      return null;
  }
}
