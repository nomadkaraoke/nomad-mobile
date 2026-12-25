import { logSearchEvent, type ArtistTitle, type MeResult, type SearchSong, type SearchVersion } from '@nomad/api-kjbox';
import { isolate, useTranslations } from '@nomad/i18n';
import { Button, colors, Tappable, Text, TextField, useToast } from '@nomad/ui';
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IdeasPanel } from '../log/IdeasPanel';
import { DuetPicker } from '../manage/DuetPicker';
import { FriendBanner } from '../manage/FriendBanner';
import { useNightStore } from '../nightStore';
import { nightKey } from '../nomad/queries';
import { PreviewSheet, versionPreview } from '../preview/PreviewSheet';
import { usePreviewStore } from '../preview/previewStore';
import { CorrectionBanner } from './CorrectionBanner';
import { errorCopy } from './errorCopy';
import { MakeBar } from './MakeBar';
import { NoKaraokeCard } from './NoKaraokeCard';
import { defaultChoice, useRequestFlowScope, useRequestStore } from './requestStore';
import { ResultsList, songIdentity } from './ResultsList';
import { useSendRequest } from './sendRequest';
import { confidentSong, KJBOX_MIN_QUERY, showMakeBar, songMissing, useKjboxSearch } from './useKjboxSearch';
import { useListArm } from './useListArm';
import { VersionInfoSheet } from './VersionInfoSheet';

/** Near-misses under a no-karaoke card (A.31). */
export const SIMILAR_CAP = 3;

/** The make-it route E7 implements (ruling E5-R7): search only navigates there with the artist and title. */
export const MAKE_ROUTE = '/tonight/make';

export type SearchScreenProps = {
  /** Route params: change mode (A.39) or a song for a friend (A.10). */
  change?: { id: number; title: string };
  friend?: string;
  /** Starts with this query (the song page's "Request tonight" when nothing matched). */
  initialQuery?: string;
};

type Where = 'missing_card' | 'sticky_bar' | 'empty';

/** Tonight's request search (spec §4.1 Search, Versions, Auto-correct, No karaoke version). */
export function SearchScreen({ change, friend, initialQuery }: SearchScreenProps) {
  const t = useTranslations('tonight.request');
  const tAll = useTranslations();
  const night = useNightStore((s) => s.active);
  const code = night?.kind === 'nomad' ? night.code : null;
  const nightId = night?.kind === 'nomad' ? night.nightId : undefined;
  useRequestFlowScope();
  const mode = useRequestStore((s) => s.mode);
  const replaces = useRequestStore((s) => s.replaces);
  const friendName = useRequestStore((s) => s.friendName);
  // Duet partners (spec §4.1, ruling E6-R7): up to 3, picked from tonight's singers before the song is requested,
  // since Request now sends at once. Not offered on a change (the song keeps its own singers).
  const partners = useRequestStore((s) => s.partners);
  const [pickingPartners, setPickingPartners] = useState(false);
  const userKey = useNightStore((s) => s.userKey);
  const queryClient = useQueryClient();
  const tSong = useTranslations('tonight.night.song');
  const tDuet = useTranslations('tonight.manage.duet');

  // The route params set the flow once, when the screen opens.
  const changeId = change?.id;
  const changeTitle = change?.title;
  useEffect(() => {
    const store = useRequestStore.getState();
    if (changeId !== undefined) store.startChange({ id: changeId, title: changeTitle ?? '' });
    else if (friend) store.startFriend(friend);
    else store.clear();
  }, [changeId, changeTitle, friend]);
  // "Cancel: it's for me" sticks: coming back to this screen never turns the request back into the friend's.
  const forMe = useRef(false);
  // Back from a screen pushed over search (Make it, the sign-in sheet): the route still says whose song this is and
  // which one it replaces, so the flow is put back if anything reset it meanwhile. Without this, one tap would send
  // the song as the singer's own new request. Only a mismatch is touched, so partners and the pick stay.
  useFocusEffect(
    useCallback(() => {
      const store = useRequestStore.getState();
      if (changeId !== undefined) {
        if (store.mode !== 'change' || store.replaces?.id !== changeId) store.startChange({ id: changeId, title: changeTitle ?? '' });
      } else if (friend && !forMe.current) {
        if (store.mode !== 'friend' || store.friendName !== friend.trim()) store.startFriend(friend);
      } else if (store.mode !== 'new') {
        store.clear();
      }
    }, [changeId, changeTitle, friend]),
  );

  const [q, setQuery] = useState(initialQuery ?? '');
  const s = useKjboxSearch(q);
  const arm = useListArm();
  const [info, setInfo] = useState<SearchVersion | null>(null);
  const focused = useIsFocused();
  const toast = useToast();
  // Whether this screen can still show a send's failure itself (it is mounted and in front), and what it lists.
  const here = useRef({ mounted: true, focused, shown: s.shown });
  useEffect(() => {
    here.current = { mounted: true, focused, shown: s.shown };
  }, [focused, s.shown]);
  useEffect(
    () => () => {
      here.current = { ...here.current, mounted: false };
    },
    [],
  );
  // ▶ on a version row (spec §4.1 Preview, ruling E10-R1/R2).
  const preview = (song: SearchSong, v: SearchVersion) => {
    if (!code) return;
    void usePreviewStore.getState().open(code, nightId, { owner: 'search', title: song.title, artist: song.artist, ...versionPreview(song, v) });
  };

  const settled = s.resultsQuery === s.query && s.query.length >= KJBOX_MIN_QUERY;
  const missing = settled && songMissing(s);
  const bar = settled && !missing && showMakeBar(s);
  const offerMake = s.makeEnabled && !s.simpleMode && mode !== 'change';
  const empty =
    settled && !s.loading && !s.resolving && !s.fetchingIdentified && !s.error && s.shown.length === 0 && !missing;
  // The rows are the identified song's own search (not the typed text's): say whose they are.
  const identifiedRows = !(s.correction && !s.undone) && s.identifiedSongs.length > 0;
  const meant = confidentSong(s);
  const missingSong = missing ? confidentSong(s) : null;

  const log = (action: string, data?: Record<string, unknown>) => {
    if (code) void logSearchEvent(code, { sid: s.sid, action, q: s.query, night_id: nightId, ...(data ? { data } : {}) });
  };

  // make_offer_shown once per query and placement (A.32: offers logged by placement).
  const loggedShown = useRef(new Set<string>());
  const shownWhere: Where | null = !offerMake ? null : missing ? 'missing_card' : bar ? 'sticky_bar' : empty ? 'empty' : null;
  useEffect(() => {
    if (!shownWhere) return;
    const k = `${s.query}\u0000${shownWhere}`;
    if (loggedShown.current.has(k)) return;
    loggedShown.current.add(k);
    log('make_offer_shown', { where: shownWhere });
  });

  const makePrefill = (): ArtistTitle => {
    const song = confidentSong(s);
    if (song) return { artist: song.artist, title: song.title };
    if (s.correction && !s.undone) return s.correction.corrected;
    return { artist: '', title: s.query };
  };
  const make = (where: Where) => {
    log('make_offer_tap', { where });
    const { artist, title } = makePrefill();
    // The made song is for the same people as a request from here: the friend and the duet partners go as params
    // (the make screen may be reopened from its own link after sign-in, when this screen's flow is gone).
    const params = {
      artist,
      title,
      ...(mode === 'friend' && friendName ? { friend: friendName } : {}),
      ...(mode !== 'change' && partners.length ? { partners: JSON.stringify(partners) } : {}),
    };
    router.push({ pathname: MAKE_ROUTE as never, params });
  };

  // Request sends at once (no confirm step). One send at a time: a double tap, or a tap on another row while one is
  // on its way, is ignored; a failure shows under the song it was for and the same tap retries.
  const send = useSendRequest();
  const busy = useRef(false);
  const [sending, setSending] = useState<string | null>(null);
  // Keyed by the song, never the row number: another search puts another song on that row.
  const [sendError, setSendError] = useState<{ song: string; text: string } | null>(null);
  // A new query is a new list: the last send's failure doesn't follow the singer into it.
  const setQ = (next: string) => {
    setQuery(next);
    setSendError(null);
  };
  const choose = async (song: SearchSong, version: SearchVersion | 'auto', sendKey: string) => {
    if (busy.current) return;
    busy.current = true;
    setSending(sendKey);
    setSendError(null);
    const pick = useRequestStore.getState().pick(song, version, s.query);
    log('request_song', { song: `${song.title} — ${song.artist}`, source_type: version === 'auto' ? 'kj_pick' : version.source });
    const out = await send(pick);
    if (out.ok) return; // the screen is on its way back to Tonight
    busy.current = false;
    setSending(null);
    if (!out.error) return;
    // The failure shows under its song while this screen is in front and still lists it. Otherwise (the singer went
    // back, opened another screen, or searched for something else) it is said as a toast: a request that didn't go
    // through must never fail silently.
    const id = songIdentity(song);
    const { mounted, focused: inFront, shown } = here.current;
    if (mounted && inFront && shown.some((x) => songIdentity(x) === id)) setSendError({ song: id, text: out.error });
    else toast.show({ testID: 'tonight-send-error-toast', message: out.error });
  };

  const ownName = night?.kind === 'nomad' ? queryClient.getQueryData<MeResult>([...nightKey(night, userKey), 'me'])?.me.name : undefined;
  const [pa = '', pb = '', ...prest] = partners.map((n) => isolate(n));
  const withLine =
    partners.length === 0
      ? null
      : partners.length === 1
        ? tSong('with1', { a: pa })
        : partners.length === 2
          ? tSong('with2', { a: pa, b: pb })
          : tSong('with3', { a: pa, b: pb, c: prest.join(', ') });
  const offerDuet = mode !== 'change' && night?.kind === 'nomad' && (s.shown.length > 0 || partners.length > 0);

  const err = s.error ? errorCopy(s.error) : null;

  return (
    <SafeAreaView testID="tonight-search" style={{ flex: 1, backgroundColor: colors.bg }} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerClassName="gap-3 p-4 pb-24" keyboardShouldPersistTaps="handled">
        {mode === 'change' && replaces ? (
          <View testID="tonight-replacing" className="gap-1 rounded-xl border border-gold/40 bg-gold/10 p-3">
            <Text className="font-semibold">{t('replacing', { title: isolate(replaces.title) })}</Text>
            <Text variant="muted">{t('replacingHint')}</Text>
            <Tappable testID="tonight-replacing-keep" accessibilityRole="button" hitSlop={8} onPress={() => router.back()}>
              <Text className="text-sm font-semibold text-primary">{t('keepSong')}</Text>
            </Tappable>
          </View>
        ) : null}
        {mode === 'friend' && friendName ? (
          // "Cancel: it's for me" turns this back into a request for yourself (A.14).
          <FriendBanner
            name={friendName}
            onCancel={() => {
              forMe.current = true;
              useRequestStore.getState().clear();
            }}
          />
        ) : null}
        <TextField
          testID="tonight-search-input"
          label={t('searchLabel')}
          placeholder={t('placeholder')}
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCapitalize="none"
          returnKeyType="search"
        />
        {q.trim().length === 0 && mode !== 'change' ? <IdeasPanel onPick={setQ} /> : null}
        {q.trim().length > 0 && q.trim().length < KJBOX_MIN_QUERY ? (
          <Text variant="muted">{t('minChars')}</Text>
        ) : null}
        {s.loading ? (
          <View testID="tonight-searching" className="flex-row items-center gap-2">
            <ActivityIndicator size="small" />
            <Text variant="muted">{t('searching')}</Text>
          </View>
        ) : null}
        {err ? (
          <View testID="tonight-search-error" className="gap-2">
            <Text variant="error">{tAll(err.key, err.values)}</Text>
            <Button testID="tonight-search-retry" variant="secondary" label={t('retry')} onPress={s.retry} />
          </View>
        ) : null}
        {settled ? (
          <CorrectionBanner
            resolving={s.resolving}
            correction={s.correction}
            undone={s.undone}
            onUndo={s.undo}
            onRedo={s.redo}
            alternatives={s.alternatives}
            onAlternative={(a) => setQ(`${a.artist} ${a.title}`)}
          />
        ) : null}
        {missingSong ? <NoKaraokeCard song={missingSong} offerMake={offerMake} onMake={() => make('missing_card')} /> : null}
        {empty ? (
          <View testID="tonight-empty" className="gap-2">
            <Text className="font-semibold">{t('emptyTitle')}</Text>
            {offerMake ? (
              <Button testID="tonight-empty-make" label={t('emptyMake')} onPress={() => make('empty')} />
            ) : (
              <Text testID="tonight-ask-host" variant="muted">
                {s.simpleMode ? t('emptySimple') : t('askHost')}
              </Text>
            )}
          </View>
        ) : null}
        {offerDuet ? (
          <View testID="tonight-duet-line" className="flex-row flex-wrap items-center gap-x-2">
            <Text testID="tonight-duet-partners" variant="muted">
              {withLine ?? t('duetPrompt')}
            </Text>
            <Tappable
              testID="tonight-duet-open"
              accessibilityRole="button"
              disabled={sending !== null}
              onPress={() => setPickingPartners(true)}
              className="min-h-11 justify-center"
            >
              <Text variant="label" className="text-primary">
                {partners.length ? tDuet('edit') : tDuet('add')}
              </Text>
            </Tappable>
          </View>
        ) : null}
        {s.shown.length > 0 ? (
          <ResultsList
            songs={s.shown}
            arm={arm}
            simpleMode={s.simpleMode}
            cap={missing ? SIMILAR_CAP : null}
            heading={
              missing
                ? { text: t('similarHeading'), testID: 'tonight-similar-heading' }
                : identifiedRows && meant
                  ? {
                      text: t('karaokeFor', { song: t('songByArtist', { title: isolate(meant.title), artist: isolate(meant.artist) }) }),
                      testID: 'tonight-identified-heading',
                    }
                  : undefined
            }
            swap={mode === 'change'}
            quiet={missing}
            sending={sending}
            sendError={sendError}
            onRequest={(song, key) => void choose(song, defaultChoice(song), key)}
            onPickVersion={(song, v, key) => void choose(song, v, key)}
            onInfo={setInfo}
            onPreview={preview}
          />
        ) : null}
      </ScrollView>
      {bar && offerMake ? (
        <View className="absolute bottom-4 left-4 right-4">
          <MakeBar onMake={() => make('sticky_bar')} />
        </View>
      ) : null}
      <VersionInfoSheet version={info} onClose={() => setInfo(null)} />
      <PreviewSheet owner="search" focused={focused} />
      {night?.kind === 'nomad' ? (
        <DuetPicker
          visible={pickingPartners}
          night={night}
          userKey={userKey}
          selected={partners}
          onChange={(names) => useRequestStore.getState().setPartners(names)}
          onClose={() => setPickingPartners(false)}
          exclude={ownName ? [ownName] : []}
        />
      ) : null}
    </SafeAreaView>
  );
}
