import {
  resolveQuery,
  type RecSection as RecSectionData,
  type RecSong,
  type ResolveResponse,
  type SongGroup,
} from "@nomad/api-decide";
import { activeFilterCount, withoutVoiceFilters } from "@nomad/core";
import { useTranslations } from "@nomad/i18n";
import { Button, List, Screen, Tappable, Text, TextField, type ListHandle } from "@nomad/ui";
import { router, useIsFocused, type Href } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  View,
} from "react-native";

import { useShowRelayNote } from "../../auth/relayNote";
import { openSignIn } from "../../auth/signInUi";
import { useAuth } from "../../auth/store";
import { NextStepCard } from "../../discover/components/NextStepCard";
import { PicksState } from "../../discover/components/PicksState";
import { QuizCard } from "../../discover/components/QuizCard";
import { markQuizAutoOpened, shouldAutoOpenQuiz, takeHeldRelayNote } from "../../discover/quizAutoOpen";
import { FilterBar } from "../../discover/components/FilterBar";
import { RecSection, sectionTestId } from "../../discover/components/RecSection";
import { RecSongRow } from "../../discover/components/RecSongRow";
import { SignInCard } from "../../discover/components/SignInCard";
import { AddToSetlistSheet } from "../../me/AddToSetlistSheet";
import { useLovedOverrides } from "../../me/lovedOverrides";
import { useMeOutbox } from "../../me/meOutbox";
import { MarkSungSheet } from "../../me/MarkSungSheet";
import { SongMenuSheet } from "../../discover/components/SongMenuSheet";
import { useRecFilters } from "../../discover/filtersStore";
import { useRecommendations } from "../../discover/useRecommendations";
import { useSongFeedback } from "../../discover/useSongFeedback";
import { useStateToast } from "../../ui/useStateToast";
import { MakeBar } from "../../find/components/MakeBar";
import { MissingCard } from "../../find/components/MissingCard";
import { NoResults } from "../../find/components/NoResults";
import { OfflineBanner } from "../../find/components/OfflineBanner";
import { SimilarList, SongGroupRow } from "../../find/components/SimilarList";
import { SongCard } from "../../find/components/SongCard";
import { VersionList } from "../../find/components/VersionList";
import { WhichOne } from "../../find/components/WhichOne";
import { LIBRARY_LABEL_KEY, useLibraryFilter } from "../../find/library";
import {
  describeOutcome,
  makeOfferWhere,
  NO_CHOICE,
  searchOutcome,
  type Choice,
  type Outcome,
} from "../../find/outcome";
import { currentSid, logEvent, renewSid } from "../../find/searchSession";
import { MIN_QUERY_CHARS, useSearch } from "../../find/useSearch";
import { useTapGuard } from "../../find/useTapGuard";
import {
  identifiedIntent,
  useMakeIntent,
  type SongIdentity,
} from "../../make/intentStore";
import { openYouTubeUrl } from "../../media/youtube";
import { track } from "../../observability";
import { useOfflineIndex } from "../../offline/offlineIndex";
import { useVoiceStore } from "../../voice/voiceStore";
import { useFlushVoiceOnDiscoverMount } from "../../voice/useVoiceProfile";
import { Loading } from "../../ui/Loading";

/** `also`: the other song_keys the card merged with this one, so the song page lists the same versions. */
const openSong = (songKey: string, also: string[] = []) => {
  Keyboard.dismiss();
  renewSid(); // a pick ends the search session
  const extra = also.filter((k) => k !== songKey);
  router.push({
    pathname: "/song/[id]",
    params: extra.length ? { id: songKey, also: JSON.stringify(extra) } : { id: songKey },
  });
};

/**
 * Make it on an identified song (the missing card, spec §4.1 outcome 2; a "Make it" picks row): exactly that
 * artist/title, then sign-in or make.
 */
const makeIdentified = (
  song: Required<SongIdentity>,
  signedIn: boolean,
  where: "missing_card" | "picks" = "missing_card",
) => {
  logEvent("make_offer_tap", {
    where,
    song_key: song.song_key,
  });
  renewSid();
  Keyboard.dismiss();
  useMakeIntent.getState().set(identifiedIntent(song));
  if (signedIn) router.push("/make/new");
  else openSignIn("/make/new");
};

const openMakeAny = () => {
  Keyboard.dismiss();
  router.push({ pathname: "/song/[id]", params: { id: "new" } });
};

/** A picks list item: a section header, or one of its songs. */
type PicksItem =
  | { kind: "header"; section: RecSectionData }
  | { kind: "row"; section: RecSectionData; song: RecSong; index: number };

/** What sits where the picks go: a card or state above the popular list, or the picks themselves. */
/** Lets the sign-in sheet finish closing before the quiz modal opens over Discover. */
const QUIZ_AUTO_OPEN_DELAY_MS = 600;

type PicksMode = "signin" | "quiz" | "picks" | "loading" | "warming" | "error" | "offline";

type Describe = {
  open: boolean;
  text: string;
  loading: boolean;
  result: ResolveResponse | null;
  submitted: string;
  failed: boolean;
  /** The describe request itself couldn't reach decide (network / 5xx): not "we couldn't work out the song". */
  unreachable: boolean;
};
const DESCRIBE_CLOSED: Describe = {
  open: false,
  text: "",
  loading: false,
  result: null,
  submitted: "",
  failed: false,
  unreachable: false,
};

export default function DiscoverScreen() {
  useFlushVoiceOnDiscoverMount();
  const t = useTranslations();
  const [query, setQuery] = useState("");
  const search = useSearch(query);
  const offlineIndex = useOfflineIndex();
  const signedIn = useAuth((s) => s.state.status === "signedIn");
  const insets = useSafeAreaInsets();
  const popular = search.query.length < MIN_QUERY_CHARS;

  // Picks (spec §8.1): the persisted filters, edited from the FilterBar.
  const storedFilters = useRecFilters((s) => s.filters);
  // Singable and the fit sort need a voice profile on the phone (Phase 3c); without one they don't apply.
  const hasVoice = useVoiceStore((s) => s.profile !== null);
  const filters = hasVoice ? storedFilters : withoutVoiceFilters(storedFilters);
  const library = useLibraryFilter((s) => s.filter);
  const libraryName = t(LIBRARY_LABEL_KEY[library]);
  const recs = useRecommendations(filters);
  const feedback = useSongFeedback();
  // "Hidden from your picks · Undo", for as long as useSongFeedback keeps the hidden song (5 s).
  const hiddenSong = feedback.hidden;
  useStateToast(hiddenSong?.song_key ?? null, {
    message: t("discover.hiddenToast"),
    testID: "discover-hidden-toast",
    action: {
      label: t("discover.undo"),
      testID: "discover-hidden-undo",
      onPress: () => hiddenSong && feedback.undoHide(hiddenSong),
    },
  });
  const [menuSong, setMenuSong] = useState<RecSong | null>(null);
  const [setlistSong, setSetlistSong] = useState<RecSong | null>(null);
  const [sungSong, setSungSong] = useState<RecSong | null>(null);
  const [pulling, setPulling] = useState(false);
  const filtersActive = activeFilterCount(filters) > 0 || library !== "any";
  // "No range data yet" only when Singable is the one filter narrowing the picks: with genre/decade/library on
  // too, the empty list may be those filters' doing, so the usual "nothing matches" (with Clear) is shown.
  const onlySingable =
    filters.singable && activeFilterCount({ ...filters, singable: false }) === 0 && library === "any";
  // A filter change while the picks are scrolled down swaps the data under FlashList's scroll offset, and the
  // rows stayed unrendered (a blank list) until the next scroll (Singable on, seen on iOS): start the new
  // picks from the top.
  const picksList = useRef<ListHandle>(null);
  const filtersKey = JSON.stringify([filters, library]);
  const lastFiltersKey = useRef(filtersKey);
  useEffect(() => {
    if (lastFiltersKey.current === filtersKey) return;
    lastFiltersKey.current = filtersKey;
    picksList.current?.scrollToTop({ animated: false });
  }, [filtersKey]);
  // The live picks replacing the last ones swap the data the same way.
  const wasLastPicks = useRef(recs.showingLastPicks);
  useEffect(() => {
    if (wasLastPicks.current && !recs.showingLastPicks) picksList.current?.scrollToTop({ animated: false });
    wasLastPicks.current = recs.showingLastPicks;
  }, [recs.showingLastPicks]);
  const picks: PicksMode = !signedIn
    ? "signin"
    : recs.data
      ? recs.data.hasProfile
        ? "picks"
        : "quiz"
      : recs.offlineEmpty
        ? "offline"
        : recs.warming
        ? "warming"
        : recs.status === "error"
          ? "error"
          : "loading";
  // Picks on screen: once per focus of this tab (leaving and coming back counts again).
  const tabFocused = useIsFocused();
  const recsSeen = useRef(false);
  useEffect(() => {
    if (!tabFocused) recsSeen.current = false;
    else if (picks === "picks" && !recsSeen.current) {
      recsSeen.current = true;
      track("recs_viewed");
    }
  }, [tabFocused, picks]);
  // Signed in from the card with no profile yet: the quiz opens once by itself (closing it leaves the quiz card).
  const email = useAuth((s) => (s.state.status === "signedIn" ? s.state.session.email : null));
  const hasProfile = recs.data?.hasProfile;
  // Apple's hidden-email note from that sign-in waits for the quiz: its modal would cover the toast.
  const relayNote = useRef(useShowRelayNote());
  const showRelayNote = () => relayNote.current();
  const quizAutoOpened = useRef(false);
  const picksFailed = picks === "error" || picks === "offline";
  useEffect(() => {
    if (!email || !tabFocused) return;
    if (hasProfile === undefined) {
      // No answer is coming, so no quiz either.
      if (picksFailed && takeHeldRelayNote()) showRelayNote();
      return;
    }
    if (quizAutoOpened.current || !shouldAutoOpenQuiz(email, hasProfile)) {
      // Back from the quiz, or it isn't opening.
      quizAutoOpened.current = false;
      if (takeHeldRelayNote()) showRelayNote();
      return;
    }
    // After the sign-in sheet has finished closing: iOS drops a modal presented while another is dismissing.
    const timer = setTimeout(() => {
      // Remembered only now: a cancelled timer (the tab lost focus) must not use up the account's one auto-open.
      markQuizAutoOpened(email);
      quizAutoOpened.current = true;
      router.push("/discover/quiz" as Href);
    }, QUIZ_AUTO_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [email, hasProfile, tabFocused, picksFailed]);
  // The bar stays up while a filtered load is pending or failed, so a filter that returns nothing can be undone.
  const showFilterBar =
    signedIn && (picks === "picks" || (activeFilterCount(filters) > 0 && picks !== "quiz" && picks !== "signin"));
  const picksItems = useMemo<PicksItem[]>(
    () =>
      recs.data?.sections.flatMap((section) => [
        { kind: "header" as const, section },
        ...section.songs.map((song, index) => ({ kind: "row" as const, section, song, index })),
      ]) ?? [],
    [recs.data],
  );
  // The identification, groups and resolve answer the current query (never the previous query's card).
  const fresh = search.resultsQuery === search.query;

  // Choices (Undo, Not it?, a picked chip) belong to the answer they were made on.
  const [choiceState, setChoiceState] = useState<{
    key: string;
    choice: Choice;
  }>({ key: "", choice: NO_CHOICE });
  const [describe, setDescribe] = useState<Describe>(DESCRIBE_CLOSED);
  const [searchFocused, setSearchFocused] = useState(false);
  const describing = describe.result !== null && describe.submitted !== "";
  const answerSource = describing ? "describe" : "search";
  const answerQuery = describing ? describe.submitted : search.query;
  const answerKey = `${answerSource}:${answerQuery}`;
  // Only the latest describe request may land: typing in the search box or submitting again bumps it.
  const describeRequest = useRef(0);
  useEffect(
    () => () => {
      describeRequest.current = -1; // unmounted: drop any answer still in flight
    },
    [],
  );
  const choice = choiceState.key === answerKey ? choiceState.choice : NO_CHOICE;
  const choose = (patch: Partial<Choice>) =>
    setChoiceState({ key: answerKey, choice: { ...choice, ...patch } });

  const describeResult = describing
    ? describeOutcome(describe.result!, describe.submitted, choice)
    : null;
  const outcome: Outcome | null = describing
    ? describeResult
    : !popular && fresh
      ? searchOutcome(
          search.identification,
          search.groups,
          search.resolve,
          search.query,
          choice,
        )
      : null;

  // The Gemini resolve is running for a query the cloud found nothing for.
  const figuringOut =
    !describing &&
    fresh &&
    search.loading &&
    search.source === "cloud" &&
    search.groups.length === 0 &&
    search.identification?.status === "none";
  // "No songs found" only for a real, empty answer: when search couldn't run (nothing to show, or an error
  // banner is up) the empty list is not a result.
  const noResultsAreReal =
    describing || (search.source !== "none" && search.error === null);
  const where = outcome && !figuringOut ? makeOfferWhere(outcome) : null;
  const guard = useTapGuard(
    `${answerKey}|${search.source}|${fresh}|${outcome?.kind ?? ""}|${search.groups.map((g) => g.song_key).join(",")}`,
  );

  // "Make any song" starts from the song this answer identified (kjbox prefillMake, spec §4.3): the card's
  // song, else the resolve's artist/title split; a new query with none empties every field the user hasn't
  // edited. Edited fields are never touched.
  const resolveSplit = describing ? describe.result?.split : search.resolve?.split;
  const prefillFrom: SongIdentity | null =
    outcome?.kind === "song" || outcome?.kind === "missing"
      ? outcome.song
      : resolveSplit
        ? { artist: resolveSplit.artist, title: resolveSplit.title }
        : null;
  // Only once this screen has an answer (or the popular list); primitive deps so a re-render never re-fills.
  const prefillActive = (popular && !describing) || outcome !== null;
  const prefillArtist = prefillFrom?.artist ?? null;
  const prefillTitle = prefillFrom?.title ?? "";
  const prefillSongKey = prefillFrom?.song_key;
  useEffect(() => {
    if (!prefillActive) return;
    useMakeIntent.getState().prefill(
      prefillArtist === null
        ? null
        : {
            artist: prefillArtist,
            title: prefillTitle,
            ...(prefillSongKey ? { song_key: prefillSongKey } : {}),
          },
    );
  }, [prefillActive, prefillArtist, prefillTitle, prefillSongKey]);

  // Every make offer shown is logged once per answer (spec §5.6, kjbox D11).
  useEffect(() => {
    if (where)
      logEvent("make_offer_shown", {
        where,
        source: answerSource,
        q: answerQuery,
      });
  }, [where, answerSource, answerQuery]);

  // The search field never takes focus by itself: on Android a resumed activity can hand focus back to
  // it (or a sheet can leave the keyboard up), covering the tab bar. Focus only on the user's tap.
  // Only while Discover is on screen: with the sign-in code screen on top, coming back from the mail
  // app must keep the code field focused.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    Keyboard.dismiss();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") Keyboard.dismiss();
    });
    return () => sub?.remove(); // jest-expo's AppState mock returns no subscription
  }, [focused]);

  const onQuery = (text: string) => {
    setQuery(text);
    describeRequest.current += 1;
    if (describe.result || describe.failed || describe.unreachable || describe.loading) {
      setDescribe((d) => ({
        ...d,
        loading: false,
        result: null,
        submitted: "",
        failed: false,
        unreachable: false,
      }));
    }
  };

  const closeDescribe = () => {
    describeRequest.current += 1;
    setDescribe(DESCRIBE_CLOSED);
  };

  const clearFilters = () => {
    useRecFilters.getState().clear();
    useLibraryFilter.getState().set("any");
  };

  const refreshPicks = async () => {
    setPulling(true);
    try {
      await recs.refetch();
    } finally {
      setPulling(false);
    }
  };

  const openPick = (section: RecSectionData, song: RecSong) => {
    if (section.id === "make_it") makeIdentified(song, signedIn, "picks");
    else openSong(song.song_key);
  };

  const picksCard =
    picks === "signin" ? (
      <SignInCard onSignIn={() => openSignIn("/discover")} />
    ) : picks === "quiz" ? (
      <QuizCard onStart={() => router.push("/discover/quiz" as Href)} />
    ) : picks === "picks" ? null : (
      <PicksState kind={picks} onRetry={() => void recs.refetch()} />
    );

  const makeFromBar = () => {
    logEvent("make_offer_tap", { where: "make_bar" });
    openMakeAny();
  };

  const submitDescribe = () => {
    const text = describe.text.trim();
    if (!text) return;
    Keyboard.dismiss();
    logEvent("describe_submit", { chars: text.length });
    const request = ++describeRequest.current;
    const current = () => describeRequest.current === request;
    setDescribe((d) => ({ ...d, loading: true, failed: false, unreachable: false }));
    resolveQuery(text, currentSid()).then(
      (result) => {
        if (!current()) return;
        // An answer with no outcome is a failure: keep result/submitted empty so the screen isn't "describing" nothing.
        const nothing = describeOutcome(result, text, NO_CHOICE) === null;
        setDescribe((d) => ({
          ...d,
          loading: false,
          result: nothing ? null : result,
          submitted: nothing ? "" : text,
          failed: nothing,
          unreachable: false,
        }));
      },
      (e: unknown) => {
        if (!current()) return;
        // A 4xx is decide refusing this description; anything else (network, 5xx) means it never answered.
        const status = (e as { status?: unknown } | null)?.status;
        const refused = typeof status === "number" && status >= 400 && status < 500;
        setDescribe((d) => ({
          ...d,
          loading: false,
          result: null,
          submitted: "",
          failed: refused,
          unreachable: !refused,
        }));
      },
    );
  };

  const renderOutcome = (o: Outcome) => {
    switch (o.kind) {
      case "song":
        return (
          <>
            <SongCard
              song={o.song}
              announce={o.announce}
              onOpen={guard(() => openSong(o.song.song_key, o.keys))}
              onUndo={guard(() => {
                logEvent("keep_typed", { song_key: o.song.song_key });
                choose({ keepTyped: true });
              })}
              onNotIt={
                o.canNotIt
                  ? guard(() => {
                      logEvent("not_it", { song_key: o.song.song_key });
                      choose({ notIt: true, picked: null });
                    })
                  : undefined
              }
            />
            {o.group && o.group.versions.length > 0 ? (
              <VersionList
                key={o.group.song_key}
                versions={o.group.versions}
                total={o.group.version_count}
                onShowAll={guard(() => openSong(o.song.song_key, o.keys))}
                openUrl={guard((url: string) => {
                  logEvent("open_youtube", { song_key: o.song.song_key });
                  openYouTubeUrl(url).catch(() => {});
                })}
              />
            ) : null}
            <SimilarList
              groups={o.others}
              heading="similar"
              cap={3}
              onOpen={guard((g: SongGroup) => openSong(g.song_key))}
            />
          </>
        );
      case "missing":
        return (
          <>
            <MissingCard
              song={o.song}
              offline={search.offline}
              onMake={guard(() => makeIdentified(o.song, signedIn))}
            />
            <SimilarList
              groups={o.others}
              heading="similar"
              cap={3}
              onOpen={guard((g: SongGroup) => openSong(g.song_key))}
            />
          </>
        );
      case "choose":
        return (
          <>
            <WhichOne
              heading={o.heading}
              candidates={o.candidates}
              onPick={guard((i: number) => {
                logEvent("pick_candidate", {
                  i,
                  song_key: o.candidates[i]?.song_key,
                });
                choose({ picked: i });
              })}
            />
            <SimilarList
              groups={o.groups}
              heading="results"
              cap={null}
              onOpen={guard((g: SongGroup) => openSong(g.song_key))}
            />
          </>
        );
      case "list":
        return o.groups.length > 0 ? (
          <SimilarList
            groups={o.groups}
            heading="results"
            cap={null}
            onOpen={guard((g: SongGroup) => openSong(g.song_key))}
          />
        ) : noResultsAreReal ? (
          <NoResults
            query={describing ? describe.submitted : search.query}
            library={library === "any" ? null : libraryName}
            onAllLibraries={() => useLibraryFilter.getState().set("any")}
            onDescribe={describe.open ? undefined : () => setDescribe((d) => ({ ...d, open: true }))}
          />
        ) : null;
    }
  };

  const status = (
    <>
      {search.warmingUp ? (
        <Text variant="muted" testID="discover-warming">
          {t("discover.warmingUp")}
        </Text>
      ) : null}
      {search.error ? (
        <View className="items-start gap-2">
          <Text variant="error">
            {search.error === "rejected"
              ? t("discover.rejected")
              : t("discover.unreachable")}
          </Text>
          <Button
            testID="discover-retry"
            label={t("common.retry")}
            variant="secondary"
            onPress={search.retry}
          />
        </View>
      ) : null}
    </>
  );

  return (
    <Screen testID="discover-screen">
      {search.offline ? (
        <OfflineBanner
          status={offlineIndex.status}
          downloadedAt={offlineIndex.downloadedAt}
          onDownload={() => void offlineIndex.download()}
        />
      ) : null}
      <View className="gap-2">
        <TextField
          variant="search"
          testID="discover-search-input"
          label={t("find.searchPlaceholder")}
          placeholder={t("find.searchPlaceholder")}
          clearLabel={t("find.clearSearch")}
          value={query}
          onChangeText={onQuery}
          onFocusChange={setSearchFocused}
          autoCapitalize="none"
        />
        {describe.open ? (
          <View className="gap-2">
            <TextField
              testID="describe-input"
              label={t("discover.describeLabel")}
              placeholder={t("discover.describePlaceholder")}
              value={describe.text}
              onChangeText={(text) => setDescribe((d) => ({ ...d, text }))}
              returnKeyType="search"
              onSubmitEditing={submitDescribe}
            />
            <View className="flex-row items-center gap-4">
              <View className="flex-1">
                <Button
                  testID="describe-submit"
                  label={t("discover.describeSubmit")}
                  onPress={submitDescribe}
                  loading={describe.loading}
                  disabled={describe.text.trim() === ""}
                />
              </View>
              <Tappable
                testID="describe-cancel"
                accessibilityRole="button"
                onPress={closeDescribe}
                className="min-h-11 justify-center"
              >
                <Text variant="label">{t("common.cancel")}</Text>
              </Tappable>
            </View>
          </View>
        ) : searchFocused && query === "" ? (
          // Only while the empty field is in use: the other way in is the no-results state.
          <Tappable
            testID="describe-link"
            accessibilityRole="button"
            onPress={() => setDescribe((d) => ({ ...d, open: true }))}
            className="min-h-11 justify-center"
          >
            <Text variant="label" className="text-primary">
              {t("discover.describeLink")}
            </Text>
          </Tappable>
        ) : null}
      </View>
      <FilterBar
        filters={filters}
        onChange={(patch) => useRecFilters.getState().set(patch)}
        library={library}
        onLibrary={(next) => useLibraryFilter.getState().set(next)}
        picks={popular && !describing && showFilterBar}
        onClearAll={clearFilters}
      />
      {describe.loading ? (
        <Text variant="muted" testID="discover-figuring-out">
          {t("discover.figuringOut")}
        </Text>
      ) : describe.failed ? (
        <Text variant="muted" testID="describe-nothing">
          {t("discover.describeNothing")}
        </Text>
      ) : describe.unreachable ? (
        <Text variant="error" testID="describe-unreachable">
          {search.offline
            ? t("discover.needsConnection")
            : t("discover.unreachable")}
        </Text>
      ) : null}
      {/* The sticky make bar rides above the keyboard. Both platforms pad: Android is edge-to-edge (SDK 57,
          API 35), so adjustResize no longer shrinks the window and the bar sat under the keyboard. It stays
          mounted across popular ↔ results: a KAV mounted while the keyboard is already up never hears the
          keyboard event, so it wouldn't pad. KAV measures its frame relative to its parent (Screen's content,
          which starts at the top inset); the offset turns that into window coordinates. */}
      <KeyboardAvoidingView
        style={{ flex: 1, gap: 12 }}
        behavior="padding"
        keyboardVerticalOffset={insets.top}
      >
        {popular && !describing && picks === "picks" ? (
          <View className="flex-1">
            {recs.offlineSnapshot ? (
              <Text variant="muted" testID="discover-offline-picks" accessibilityLiveRegion="polite">
                {t("discover.offlinePicks")}
              </Text>
            ) : null}
            <List
              ref={picksList}
              testID="discover-picks"
              // New picks render from the top. FlashList's default holds the old rows' position, and when the picks
              // were replaced while Discover was at its top (back from an import: "Songs you know" gains rows above
              // the old first row) the viewport stayed blank until a scroll, with the new top rows above it
              // (connect-3 on both platforms).
              showNewRowsAtTop
              data={picksItems}
              keyExtractor={(it) =>
                it.kind === "header" ? `h:${it.section.id}` : `r:${it.section.id}:${it.song.song_key}`
              }
              getItemType={(it) => it.kind}
              extraData={feedback.loved}
              renderItem={(it) =>
                it.kind === "header" ? (
                  <RecSection section={it.section} />
                ) : (
                  <RecSongRow
                    song={it.song}
                    sectionId={it.section.id}
                    idPart={`${sectionTestId(it.section.id)}-${it.index}`}
                    loved={feedback.loved.has(it.song.song_key)}
                    onOpen={() => openPick(it.section, it.song)}
                    onMenu={() => setMenuSong(it.song)}
                  />
                )
              }
              ListEmptyComponent={
                onlySingable && recs.data?.voiceProfile ? (
                  <PicksState kind="singableEmpty" onClear={() => useRecFilters.getState().set({ singable: false })} />
                ) : filtersActive ? (
                  <PicksState
                    kind="empty"
                    onClear={clearFilters}
                    library={library === "any" ? undefined : libraryName}
                    onAllLibraries={library === "any" ? undefined : () => useLibraryFilter.getState().set("any")}
                  />
                ) : (
                  <PicksState kind="none" onAddArtists={() => router.push("/discover/quiz?step=3" as Href)} />
                )
              }
              // The one setup step worth doing next. Not over last picks shown offline: every step needs a connection.
              ListHeaderComponent={recs.offlineSnapshot ? undefined : <NextStepCard />}
              ListFooterComponent={
                <View className="py-4">
                  <Button
                    testID="discover-make-any"
                    label={t("find.makeAnySong")}
                    variant="secondary"
                    onPress={openMakeAny}
                  />
                </View>
              }
              refreshing={pulling}
              onRefresh={() => void refreshPicks()}
              onEndReached={() => {
                // One page at a time: a second call would cancel the one in flight.
                if (recs.hasNextPage && !recs.isFetchingNextPage) void recs.fetchNextPage();
              }}
            />
          </View>
        ) : popular && !describing ? (
          <>
            {picksCard}
            {status}
            {search.error ? null : (
              <Text variant="title">{t("find.popularHeading")}</Text>
            )}
            <View className="flex-1">
              <List
                testID="discover-list"
                data={fresh ? search.groups : []}
                keyExtractor={(s) => s.song_key}
                renderItem={(s, i) => (
                  <SongGroupRow
                    group={s}
                    testID={`song-row-${i}`}
                    onOpen={guard((g: SongGroup) => openSong(g.song_key))}
                  />
                )}
                ListEmptyComponent={
                  search.loading ? (
                    <Loading testID="discover-loading" searching />
                  ) : undefined
                }
                ListFooterComponent={
                  <View className="py-4">
                    <Button
                      testID="discover-make-any"
                      label={t("find.makeAnySong")}
                      variant="secondary"
                      onPress={openMakeAny}
                    />
                  </View>
                }
              />
            </View>
          </>
        ) : (
          <>
            <ScrollView
              testID="discover-results"
              className="flex-1"
              contentContainerClassName="gap-3 pb-4"
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {status}
              {figuringOut ? (
                <Text variant="muted" testID="discover-figuring-out">
                  {t("discover.figuringOut")}
                </Text>
              ) : outcome ? (
                renderOutcome(outcome)
              ) : (
                <>
                  {/* A new query's first answer hasn't landed: the previous rows stay (no card) under a spinner. */}
                  {search.loading ? (
                    <Loading testID="discover-loading" searching />
                  ) : null}
                  {(search.resultsQuery?.length ?? 0) >= MIN_QUERY_CHARS ? (
                    <View className="opacity-50" pointerEvents="none">
                      <SimilarList
                        groups={search.groups}
                        heading="results"
                        cap={null}
                        onOpen={() => {}}
                      />
                    </View>
                  ) : null}
                </>
              )}
            </ScrollView>
            {where === "make_bar" ? (
              <MakeBar offline={search.offline} onMake={guard(makeFromBar)} />
            ) : null}
          </>
        )}
      </KeyboardAvoidingView>
      <SongMenuSheet
        song={menuSong}
        onClose={() => setMenuSong(null)}
        onHide={feedback.hide}
        onLove={(song) => {
          // Not a toggle in useSongFeedback: a saved song's "Saved" un-saves (override + Me outbox, like Me's heart).
          if (!feedback.loved.has(song.song_key)) return feedback.love(song);
          useLovedOverrides.getState().set(song, false);
          useMeOutbox.getState().enqueue({ key: `love:${song.song_key}`, op: 'love', song_key: song.song_key, artist: song.artist, title: song.title, loved: false });
        }}
        saved={menuSong ? feedback.loved.has(menuSong.song_key) : false}
        onAddToSetlist={(song) => setSetlistSong(song)}
        onMarkSung={(song) => setSungSong(song)}
        onOpen={(song) => openSong(song.song_key)}
        disabled={recs.offlineSnapshot}
      />
      <AddToSetlistSheet song={setlistSong} onClose={() => setSetlistSong(null)} />
      <MarkSungSheet song={sungSong} onClose={() => setSungSong(null)} />
    </Screen>
  );
}
