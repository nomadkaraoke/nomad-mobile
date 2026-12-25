import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

export type CachedQuery<T> = { data: T | undefined; updatedAt: number };

/**
 * What the query cache holds for `key` right now, re-rendering when it changes, without becoming an observer of
 * the query: it never fetches, never keeps a poll alive and never changes the query's options. For UI that only
 * reflects data some screen is already loading (the tab bar's badges).
 */
export function useCachedQueryData<T>(key: QueryKey | null): CachedQuery<T> {
  const queryClient = useQueryClient();
  const subscribe = useCallback((onChange: () => void) => queryClient.getQueryCache().subscribe(onChange), [queryClient]);
  // Two primitive-or-cached snapshots (the data keeps its identity until it changes), so neither loops.
  const data = useSyncExternalStore(subscribe, () => (key ? queryClient.getQueryData<T>(key) : undefined));
  const updatedAt = useSyncExternalStore(subscribe, () => (key ? (queryClient.getQueryState(key)?.dataUpdatedAt ?? 0) : 0));
  return { data, updatedAt };
}
