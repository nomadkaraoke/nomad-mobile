import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

const TAG = 'tonight-near-turn';

/**
 * Holds the screen on while `on`: the night screen passes "the Tonight tab is in front, the app is in the foreground
 * and the singer is 3 or fewer from the mic, or on stage". A phone left face up on the table then isn't asleep when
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
