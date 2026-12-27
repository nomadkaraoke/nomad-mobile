import { getSongDetail, type SongDetail } from '@nomad/api-decide';
import { libraryKey, offlineSongGroup } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { ArtTile, Button, Screen, Text, TextField } from '@nomad/ui';
import { useQueries, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { Share, View } from 'react-native';

import { openSignIn } from '../../auth/signInUi';
import { useAuth } from '../../auth/store';
import { VersionList } from '../../find/components/VersionList';
import { mergeVersionSets } from '../../find/outcome';
import { logEvent } from '../../find/searchSession';
import { toGroup } from '../../find/useSearch';
import { identifiedIntent, typedIntent, useMakeIntent, type MakeIntent } from '../../make/intentStore';
import { useOffline } from '../../net/useOffline';
import { openOfflineReader } from '../../offline/offlineIndex';
import { openYouTubeUrl } from '../../media/youtube';
import { useOfflineIndexStore } from '../../offline/offlineIndexStore';
import { SongCrowdLine } from '../../me/SongCrowdLine';
import { SongHistory } from '../../me/SongHistory';
import { SongLibraryActions } from '../../me/SongLibraryActions';
import { useSongTonightAction } from '../../tonight/other/SongTonightAction';
import { FooterScreen } from '../../ui/FooterScreen';
import { SongFitCard } from '../../voice/SongFitCard';
import { Loading } from '../../ui/Loading';

/** The song from the offline list on this phone, or null (no list, not in it, or a broken file). */
function offlineDetail(key: string): SongDetail | null {
  try {
    const db = openOfflineReader();
    const group = db ? offlineSongGroup(db, key) : null;
    if (!group) return null;
    const { song_key, artist, title, versions } = toGroup(group);
    return { song: { artist, title, song_key, popularity: null, karaoke: true }, versions };
  } catch {
    return null;
  }
}

/** Merges the versions of the other same-song keys into `main` (missing keys are skipped). */
function withAlso(main: SongDetail | null, also: (SongDetail | null | undefined)[]): SongDetail | null {
  const extra = also.filter((d): d is SongDetail => !!d);
  if (!main || extra.length === 0) return main;
  const { versions } = mergeVersionSets(
    [main, ...extra].map((d) => ({ versions: d.versions, version_count: d.versions.length })),
  );
  return { ...main, versions };
}

/** The `also` route param: a JSON array of song_keys, or nothing. */
function parseAlso(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

const isNotFound = (e: unknown) => (e as { status?: unknown } | null)?.status === 404;

const goMake = (intent: MakeIntent, signedIn: boolean) => {
  useMakeIntent.getState().set(intent);
  // Sign-in carries straight on into the make flow (spec §4.3).
  if (signedIn) router.push('/make/new');
  else openSignIn('/make/new');
};

/**
 * A song by its `song_key` (spec §4.2): a compact header, how it fits the singer and how others found it, a row of
 * actions, then its Community / Commercial versions from decide (or from the offline list when there's no
 * connection or decide can't be reached). One sticky primary by state: Request / Add tonight during a night, else
 * Play best version when one is on YouTube, else "Make it" with the canonical artist/title. With versions, Make it
 * stays under the list as the secondary.
 * `id=new` is "make any song": a free-text form pre-filled from Discover's current identification.
 *
 * Decide keys "Starlight" and "Starlight (Live)" separately. Discover's card merges every same-song group (R24)
 * and passes the other keys as `also`, so this page lists the same merged versions as the card.
 */
export default function SongScreen() {
  const { id, also } = useLocalSearchParams<{ id: string; also?: string }>();
  return id === 'new' ? <MakeAnySong /> : <KnownSong songKey={id} also={parseAlso(also)} />;
}

function MakeAnySong() {
  const t = useTranslations('song');
  const signedIn = useAuth((s) => s.state.status === 'signedIn');
  const draft = useMakeIntent((s) => s.draft);
  const edit = useMakeIntent((s) => s.edit);
  const intent = typedIntent(draft);
  const canMake = intent.artist !== '' && intent.title !== '';

  return (
    <Screen testID="song-screen" underHeader scroll>
      <TextField testID="song-artist" label={t('artistLabel')} value={draft.artist} onChangeText={(v) => edit('artist', v)} />
      <TextField testID="song-title" label={t('titleLabel')} value={draft.title} onChangeText={(v) => edit('title', v)} />
      <Button
        testID="song-make"
        label={t('makeIt')}
        onPress={() => canMake && goMake(typedIntent(draft), signedIn)}
        disabled={!canMake}
      />
    </Screen>
  );
}

function KnownSong({ songKey, also = [] }: { songKey: string; also?: string[] }) {
  const t = useTranslations();
  const signedIn = useAuth((s) => s.state.status === 'signedIn');
  const offline = useOffline();
  const run = useOfflineIndexStore((s) => s.run);

  // The offline list answers at once (and is all there is without a connection); decide's answer replaces it.
  const local = useQuery({
    queryKey: ['offline', 'song', run, songKey],
    queryFn: () => offlineDetail(songKey),
    staleTime: Infinity,
    retry: false,
  });
  const cloud = useQuery({
    queryKey: ['decide', 'song', songKey],
    queryFn: () => getSongDetail(songKey),
    enabled: !offline,
    // A 404 is "not on the server" (the key may only be in the offline list): not an error, never retried.
    retry: (count, e) => !isNotFound(e) && count < 1,
  });
  // The other keys the Discover card merged in: same sources, merged the same way.
  const alsoLocal = useQueries({
    queries: also.map((key) => ({
      queryKey: ['offline', 'song', run, key],
      queryFn: () => offlineDetail(key),
      staleTime: Infinity,
      retry: false,
    })),
  });
  const alsoCloud = useQueries({
    queries: also.map((key) => ({
      queryKey: ['decide', 'song', key],
      queryFn: () => getSongDetail(key),
      enabled: !offline && !!cloud.data,
      retry: false,
    })),
  });
  const notOnServer = cloud.isError && isNotFound(cloud.error);
  const detail = cloud.data
    ? withAlso(cloud.data, alsoCloud.map((q) => q.data))
    : withAlso(local.data ?? null, alsoLocal.map((q) => q.data));
  const fromOffline = !cloud.data && detail !== null;
  // Online, the offline list fills the page while decide loads without a note; it only says so when it is all
  // there is (no connection, or decide failed).
  const offlineNote = fromOffline ? (offline ? t('song.offlineNote') : cloud.isError && !notOnServer ? t('song.cloudErrorNote') : null) : null;
  const canMake = detail !== null && !offline;

  const offerLogged = useRef(false);
  useEffect(() => {
    if (!canMake || offerLogged.current) return;
    offerLogged.current = true;
    logEvent('make_offer_shown', { where: 'song_page', song_key: songKey });
  }, [canMake, songKey]);

  const onMake = () => {
    if (!detail || !canMake) return;
    logEvent('make_offer_tap', { where: 'song_page', song_key: songKey });
    goMake(identifiedIntent(detail.song), signedIn);
  };

  const openUrl = (url: string) => {
    logEvent('open_youtube', { where: 'song_page', song_key: songKey });
    openYouTubeUrl(url).catch(() => {});
  };

  // The best version a singer can play right now: decide ranks versions best first, and only some are on YouTube.
  const bestUrl = detail?.versions.find((v) => v.youtube_url)?.youtube_url ?? null;
  const tonight = useSongTonightAction(detail?.song ?? null);

  const onShare = () => {
    if (!detail) return;
    const text = t('discover.songValue', { title: detail.song.title, artist: detail.song.artist });
    void Share.share({ message: bestUrl ? `${text}\n${bestUrl}` : text }).catch(() => {});
  };

  // One sticky primary, by what the singer can do with this song right now: ask for it tonight, play a version
  // that exists, or make one. Offline there is none (each needs a connection), only the note.
  type Primary = 'tonight' | 'play' | 'make';
  const primary: Primary | null = !detail ? null : tonight ? 'tonight' : offline ? null : bestUrl ? 'play' : 'make';

  let body: ReactNode;
  if (detail) {
    const { song, versions } = detail;
    const hasVersions = versions.length > 0;
    body = (
      <>
        {offlineNote ? (
          <View testID="song-offline-note" className="rounded-lg bg-border px-3 py-2">
            <Text className="text-xs">{offlineNote}</Text>
          </View>
        ) : null}
        <View className="flex-row items-center gap-3">
          {/* Decide's catalog has no cover art yet, so the tile is generated. */}
          <ArtTile testID="song-art" title={song.title} size={72} />
          <View className="flex-1 gap-0.5">
            <Text variant="title">{song.title}</Text>
            <Text variant="muted" className="text-base">
              {song.artist}
            </Text>
          </View>
        </View>
        {/* What only this app knows about the song: whether it suits this singer, and how others found it. */}
        <View testID="song-facts" className="gap-2">
          <SongFitCard songKey={songKey} />
          <SongCrowdLine songKey={songKey} />
        </View>
        <SongLibraryActions song={song} signedIn={signedIn} onShare={onShare} />
        {hasVersions ? (
          <VersionList key={song.song_key} versions={versions} total={versions.length} openUrl={openUrl} />
        ) : (
          <View className="gap-0.5">
            <Text testID="song-badge" variant="bodyStrong">
              {t('song.noVersion')}
            </Text>
            <Text variant="muted">{t('song.noKaraokeHint')}</Text>
          </View>
        )}
        {/* Make it is the sticky primary when nothing else is; otherwise it stays here, clearly second. */}
        {primary !== 'make' && !offline ? (
          <View testID="song-make-own" className="gap-2">
            <Text variant="muted">{t('song.makeOwnHint')}</Text>
            <Button testID="song-make" variant="secondary" label={t('song.makeIt')} onPress={onMake} disabled={!canMake} />
          </View>
        ) : null}
        {signedIn ? <SongHistory libraryKey={libraryKey(song.artist, song.title, song.song_key)} /> : null}
      </>
    );
  } else if (local.isLoading || (!offline && cloud.isLoading)) {
    body = <Loading testID="song-loading" />;
  } else if (offline) {
    body = (
      <Text testID="song-offline-missing" variant="muted">
        {t('song.offlineMissing')}
      </Text>
    );
  } else {
    body = (
      <>
        <Text variant="error">{t('common.error')}</Text>
        <Button testID="song-retry" label={t('common.retry')} variant="secondary" onPress={() => void cloud.refetch()} />
      </>
    );
  }

  const footer = !detail ? undefined : primary === 'tonight' && tonight ? (
    <View className="gap-2">
      <Button testID="song-tonight-action" label={tonight.label} onPress={tonight.onPress} loading={tonight.busy} />
      {tonight.error ? (
        <Text testID="song-tonight-action-error" variant="error" accessibilityLiveRegion="polite">
          {tonight.error}
        </Text>
      ) : null}
    </View>
  ) : primary === 'play' && bestUrl ? (
    <Button testID="song-play-best" label={t('song.playBest')} onPress={() => openUrl(bestUrl)} />
  ) : primary === 'make' ? (
    <Button testID="song-make" label={t('song.makeIt')} onPress={onMake} disabled={!canMake} />
  ) : (
    <Text testID="song-make-offline" variant="muted">
      {t('discover.needsConnection')}
    </Text>
  );

  return (
    <FooterScreen testID="song-screen" footer={footer}>
      {body}
    </FooterScreen>
  );
}
