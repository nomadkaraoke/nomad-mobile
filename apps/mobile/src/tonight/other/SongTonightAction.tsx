import { searchSongs } from '@nomad/api-kjbox';
import { sameSong } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Button, Text, useToast } from '@nomad/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import type { LogSong } from '../log/logStore';
import { useNightStore } from '../nightStore';
import { defaultChoice, useRequestStore, type PendingRequest } from '../request/requestStore';
import { useSendRequest, type SendOutcome } from '../request/sendRequest';
import { ADD_ROUTE } from './OtherNightScreen';

const norm = (s: string) => s.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();

/**
 * The one box group that is this song, or null when none or several are: the groups matching by artist + title
 * (`sameSong`, which also accepts a credit overlap such as "Muse feat. X"), narrowed to exact-artist matches when
 * there are any. Only a single survivor is preselected; anything else is the singer's choice in the results.
 */
export function unambiguousMatch<T extends { artist: string; title: string }>(groups: readonly T[], song: LogSong): T | null {
  const matches = groups.filter((g) => sameSong(g, song));
  const exact = matches.filter((g) => norm(g.artist) === norm(song.artist));
  const pool = exact.length > 0 ? exact : matches;
  return pool.length === 1 ? pool[0]! : null;
}

/**
 * "Request tonight" at a Nomad night: the box's search for "<artist> <title>"; an unambiguous match is requested at
 * once with its default version (one tap, like a search row: the Sent toast carries Undo). A send the box refused or
 * that didn't get through resolves with its message, to show under the button (the same tap retries, with the same
 * id while the outcome is unknown). Anything else (no match, several, a failed search) opens the results for that
 * query and resolves null.
 */
async function requestTonight(code: string, nightId: string, song: LogSong, send: (p: PendingRequest) => Promise<SendOutcome>): Promise<string | null> {
  const q = `${song.artist} ${song.title}`;
  try {
    const r = await searchSongs(code, q, undefined, nightId);
    const best = unambiguousMatch(r.songs ?? [], song);
    if (best) {
      const store = useRequestStore.getState();
      store.clear();
      const out = await send(store.pick(best, defaultChoice(best), q));
      // Sent (or the night ended under it): the send already went back to Tonight. Else: say why it didn't go.
      return out.ok ? null : out.error;
    }
  } catch {
    // The results screen shows the error and a retry.
  }
  router.push({ pathname: '/tonight/search' as never, params: { q } });
  return null;
}

export type TonightAction = {
  kind: 'nomad' | 'other';
  label: string;
  onPress: () => void;
  busy: boolean;
  /** Why the last "Request tonight" didn't go through (the box refused it, or it didn't get there). */
  error: string | null;
};

/**
 * A song's one Tonight action (spec §6.2, ruling E9-R5), or null outside a night: "Request tonight" during a Nomad
 * night (one tap sends an unambiguous match; anything else opens the results), "Add to tonight" during an Other night.
 * A failed send is kept in `error` and announced. `toastErrors` also shows it as a toast, for callers with nowhere to
 * put it (a row menu that has already closed).
 */
export function useSongTonightAction(song: LogSong | null, { toastErrors = false }: { toastErrors?: boolean } = {}): TonightAction | null {
  const t = useTranslations('tonight.other');
  const night = useNightStore((s) => s.active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = useSendRequest();
  const toast = useToast();
  if (!night || !song) return null;
  if (night.kind === 'other') {
    return {
      kind: 'other',
      label: t('addToTonight'),
      busy: false,
      error: null,
      onPress: () =>
        router.push({
          pathname: ADD_ROUTE as never,
          params: { artist: song.artist, title: song.title, ...(song.song_key ? { song_key: song.song_key } : {}) },
        }),
    };
  }
  return {
    kind: 'nomad',
    label: t('requestTonight'),
    busy,
    error,
    onPress: () => {
      if (busy) return;
      setBusy(true);
      setError(null);
      void requestTonight(night.code, night.nightId, song, send)
        .then((failed) => {
          if (!failed) return;
          setError(failed);
          if (toastErrors) toast.show({ message: failed, testID: 'song-tonight-action-error-toast' });
          // The toast announces itself; the inline text is a live region on Android, and iOS needs telling.
          else AccessibilityInfo.announceForAccessibility(failed);
        })
        .finally(() => setBusy(false));
    },
  };
}

/** The Tonight action as a button; nothing outside a night. `primary` where it is the screen's main action. */
export function SongTonightAction({
  song,
  testID = 'song-tonight-action',
  variant = 'secondary',
}: {
  song: LogSong;
  testID?: string;
  variant?: 'primary' | 'secondary';
}) {
  const action = useSongTonightAction(song);
  if (!action) return null;
  return (
    <View className="gap-2">
      <Button testID={testID} variant={variant} label={action.label} onPress={action.onPress} loading={action.busy} />
      {action.error ? (
        <Text testID={`${testID}-error`} variant="error" accessibilityLiveRegion="polite">
          {action.error}
        </Text>
      ) : null}
    </View>
  );
}
