import type { MeResult } from '@nomad/api-kjbox';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { appStorage } from '../../storage';
import { entryIdOf, isLive, isOnStage, nextSong, songKey, songParts } from './model';

export type TurnState = 'up_next' | 'now_singing';

export type TurnAlert = { state: TurnState; title: string | null; artist: string | null };

/**
 * `bannerMs`: how long the "up next" line stays up (ruling E10-R3). `buzzes` / `buzzGapMs`: "You're on" buzzes this
 * many times, this far apart, because one buzz in a pocket in a loud bar is easy to miss. Mutable for tests.
 */
export const turnAlertTiming = { bannerMs: 10_000, buzzes: 3, buzzGapMs: 450 };

/**
 * The singer's turn right now, from `/me`: on stage (their own live song is now singing; a friend's never counts,
 * A.13) or up next: `next.position` 1, or 2 while someone is on stage (the box's "Up Next", the status tile's
 * "You're next, right after this song"). `key` names the rotation entry, so each entry alerts once per state.
 */
export function turnOf(
  me: MeResult | undefined,
  someoneOnStage = false,
): { key: string; state: TurnState; alert: TurnAlert } | null {
  if (!me) return null;
  const onStage = me.songs.find((s) => s.owner !== 'friend' && isLive(s) && isOnStage(s));
  if (onStage) {
    const { title, artist } = songParts(onStage.request);
    const id = entryIdOf(onStage);
    return { key: id != null ? `e${id}` : songKey(onStage), state: 'now_singing', alert: { state: 'now_singing', title, artist } };
  }
  if (me.next && (me.next.position <= 1 || (someoneOnStage && me.next.position === 2))) {
    const song = nextSong(me);
    const parts = song ? songParts(song.request) : null;
    return {
      key: `e${me.next.entry_id}`,
      state: 'up_next',
      alert: { state: 'up_next', title: parts?.title || null, artist: parts?.artist || null },
    };
  }
  return null;
}

/**
 * What is on screen (an external store, so the alert effect updates it like any other system it talks to, and the
 * takeover's host at the app root can read it): `banner` is the one-line "You're up next"; `takeover` is the
 * full-screen "You're on", which stays until OK or until the singer is no longer on stage. `held` keeps the takeover
 * out of the way while the post-song survey is open.
 */
export const useTurnStore = create<{ banner: TurnAlert | null; takeover: TurnAlert | null; held: boolean; name: string | null }>(() => ({
  banner: null,
  takeover: null,
  held: false,
  name: null,
}));
const setBanner = (banner: TurnAlert | null) => useTurnStore.setState({ banner });

export const dismissTurnBanner = () => setBanner(null);
export const dismissTurnTakeover = () => useTurnStore.setState({ takeover: null });

let buzzTimers: ReturnType<typeof setTimeout>[] = [];
const stopBuzzing = () => {
  buzzTimers.forEach(clearTimeout);
  buzzTimers = [];
};
const buzzOnce = () => {
  try {
    void Promise.resolve(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)).catch(() => undefined);
  } catch {
    /* no haptics engine: the alert still shows */
  }
};
/** One buzz for "up next"; a short pattern for "you're on". */
function buzz(state: TurnState): void {
  stopBuzzing();
  buzzOnce();
  if (state !== 'now_singing') return;
  for (let i = 1; i < turnAlertTiming.buzzes; i += 1) buzzTimers.push(setTimeout(buzzOnce, i * turnAlertTiming.buzzGapMs));
}

const firedKey = (userKey: string | null, nightId: string) => `tonight.turnAlerts.v1.${userKey ?? 'anon'}.${nightId}`;

function loadFired(key: string): Set<string> {
  try {
    const raw = appStorage.getString(key);
    const v: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * Whether the app is in the foreground, and since when (ms epoch). An app that starts in the foreground counts from
 * 0: everything it has fetched was fetched in the foreground. `inactive` (a call, Control Center) counts as foreground.
 */
function useForegroundSince(): { foreground: boolean; since: number } {
  const [state, setState] = useState(() => {
    const foreground = AppState.currentState !== 'background';
    return { foreground, since: foreground ? 0 : Date.now() };
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      const foreground = s !== 'background';
      setState((prev) => (prev.foreground === foreground ? prev : { foreground, since: foreground ? Date.now() : prev.since }));
    });
    return () => sub?.remove(); // jest-expo's AppState mock returns no subscription
  }, []);
  return state;
}

/**
 * Turn awareness in the app (spec §4.4, ruling E10-R3): when the singer becomes up next, one haptic and a one-line
 * banner; when they're on, a buzz pattern and the full-screen takeover. Once per entry per state. Only while the app
 * is in the foreground, and only on `/me` data received in the foreground (`dataUpdatedAt` at or after the last
 * return), so a stale cache never buzzes on return; the refetch on return alerts if the turn still holds. The fired
 * set is kept per user and night in MMKV, so a restart never alerts twice. The banner hides after 10 s or when
 * dismissed; the takeover stays until OK or until the singer is no longer on stage. `hold` (the survey is open)
 * keeps the takeover off screen meanwhile.
 */
export function useTurnAlerts(
  me: MeResult | undefined,
  dataUpdatedAt: number,
  userKey: string | null,
  nightId: string,
  someoneOnStage = false,
  hold = false,
) {
  const { foreground, since } = useForegroundSince();
  const fresh = dataUpdatedAt >= since;
  const alert = useTurnStore((s) => s.banner);
  const takeover = useTurnStore((s) => s.takeover);
  const turn = turnOf(me, someoneOnStage);
  const turnId = turn ? `${turn.key}:${turn.state}` : null;
  const name = me?.me.name ?? null;

  useEffect(() => {
    if (!foreground || !fresh || !turn || !turnId) return;
    const key = firedKey(userKey, nightId);
    const fired = loadFired(key);
    if (fired.has(turnId)) return;
    fired.add(turnId);
    appStorage.set(key, JSON.stringify([...fired]));
    if (turn.state === 'now_singing') useTurnStore.setState({ banner: null, takeover: turn.alert });
    else setBanner(turn.alert);
    buzz(turn.state);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- turnId captures the turn; the alert text rides along
  }, [turnId, foreground, fresh, userKey, nightId]);

  // The state ended (the song finished, or the host moved things): the takeover goes with it.
  const onStage = turn?.state === 'now_singing';
  useEffect(() => {
    if (!onStage) dismissTurnTakeover();
  }, [onStage]);

  useEffect(() => {
    useTurnStore.setState({ held: hold, name });
  }, [hold, name]);

  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setBanner(null), turnAlertTiming.bannerMs);
    return () => clearTimeout(timer);
  }, [alert]);
  // Neither outlives its night screen.
  useEffect(
    () => () => {
      stopBuzzing();
      useTurnStore.setState({ banner: null, takeover: null, held: false, name: null });
    },
    [],
  );

  return { alert, dismiss: dismissTurnBanner, takeover, dismissTakeover: dismissTurnTakeover };
}
