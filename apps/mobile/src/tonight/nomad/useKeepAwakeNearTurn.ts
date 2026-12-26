import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

import { STALE_AFTER_S } from './Freshness';

const TAG = 'tonight-near-turn';

/**
 * Whether the screen may be held on right now. Every part must hold: the Tonight tab is in front, the app is in the
 * foreground, the singer is near the mic, the night is live (not read-only: the box out of reach, or requests
 * paused) and the last /me is a fresh, successful read. "Near the mic" comes from /me, so once that stops arriving
 * (or its last poll failed) the phone goes back to sleeping normally instead of staying lit on an old answer.
 */
export function keepAwakeNow(a: {
  focused: boolean;
  foreground: boolean;
  nearTurn: boolean;
  readOnly: boolean;
  /** The last /me poll failed. */
  failed: boolean;
  /** When /me last arrived (0 = never). */
  updatedAt: number;
  now: number;
}): boolean {
  if (!a.focused || !a.foreground || !a.nearTurn || a.readOnly || a.failed) return false;
  return a.updatedAt > 0 && a.now - a.updatedAt <= STALE_AFTER_S * 1000;
}

/**
 * Holds the screen on while `on`: the night screen passes `keepAwakeNow` (the Tonight tab is in front, the app is in
 * the foreground, the data is live and the singer is 3 or fewer from the mic, or on stage). A phone left face up on the table then isn't asleep when
 * the turn comes. Never all night: it lets go as soon as any of those stops being true, so it costs no battery
 * while the singer is far back in line. A device that can't keep awake just carries on.
 */
export function useKeepAwakeNearTurn(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    void Promise.resolve()
      .then(() => activateKeepAwakeAsync(TAG))
      .catch(() => undefined);
    return () => {
      void Promise.resolve()
        .then(() => deactivateKeepAwake(TAG))
        .catch(() => undefined);
    };
  }, [on]);
}
