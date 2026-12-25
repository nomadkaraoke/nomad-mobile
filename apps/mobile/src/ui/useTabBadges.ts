import type { JobSummary } from '@nomad/api-gen';
import type { MeResult } from '@nomad/api-kjbox';
import { jobPhase } from '@nomad/core';
import { useEffect, useState } from 'react';

import { useAuth } from '../auth/store';
import { useNightStore } from '../tonight/nightStore';
import { turnSummary } from '../tonight/nomad/model';
import { nightKey } from '../tonight/nomad/queries';
import { useCachedQueryData } from './useCachedQueryData';

/**
 * How many of the person's jobs are waiting on them (lyrics review, a cost to confirm, a step on the web), from
 * the jobs list the Make tab already loads and polls while anything is unfinished. Nothing is fetched for the
 * badge: before the Make tab has been opened in this launch there is no list, and so no badge.
 */
export function useMakeBadgeCount(): number {
  const email = useAuth((s) => (s.state.status === 'signedIn' ? s.state.session.email : null));
  const { data } = useCachedQueryData<JobSummary[]>(email ? ['jobs', email] : null);
  return data?.filter((job) => jobPhase(job.status) === 'needsUser').length ?? 0;
}

export type TonightBadge = 'onStage' | 'next' | null;

/**
 * Tonight's turn data is only polled while the Tonight tab is showing (ruling E4-R3), so on another tab the last
 * answer goes out of date. It is trusted for this long, then the badge goes: a missing badge is better than one
 * still saying "up next" after the song.
 */
export const TONIGHT_BADGE_FRESH_MS = 3 * 60_000;

/**
 * Whether the singer is on stage or up next at the Nomad night they joined, from the last "your songs" answer the
 * Tonight tab received. Nothing is fetched for the badge (see TONIGHT_BADGE_FRESH_MS).
 */
export function useTonightBadge(): TonightBadge {
  const night = useNightStore((s) => s.active);
  const userKey = useNightStore((s) => s.userKey);
  const nomad = night?.kind === 'nomad' ? night : null;
  const { data, updatedAt } = useCachedQueryData<MeResult>(nomad ? [...nightKey(nomad, userKey), 'me'] : null);
  const [now, setNow] = useState(() => Date.now());

  const kind = data ? turnSummary(data, false).summary.kind : null;
  const badge: TonightBadge = kind === 'onStage' || kind === 'next' ? kind : null;
  const expiresAt = updatedAt + TONIGHT_BADGE_FRESH_MS;

  useEffect(() => {
    if (!badge) return;
    const wait = expiresAt - Date.now();
    if (wait <= 0) {
      setNow(Date.now());
      return;
    }
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [badge, expiresAt]);

  return badge && now < expiresAt ? badge : null;
}
