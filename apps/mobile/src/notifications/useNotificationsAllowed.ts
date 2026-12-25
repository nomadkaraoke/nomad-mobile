import { useQuery } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

const KEY = ['notifications-allowed'] as const;

/**
 * Whether the OS lets the app show notifications right now: `null` until known. Read-only (never asks). Checked
 * again whenever the app comes back to the foreground, which is also where an answered permission prompt or a
 * trip to Settings ends up.
 */
export function useNotificationsAllowed(): boolean | null {
  const query = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      try {
        return (await Notifications.getPermissionsAsync()).granted;
      } catch {
        return false;
      }
    },
    staleTime: 0,
  });
  const { refetch } = query;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => sub.remove();
  }, [refetch]);
  return query.data ?? null;
}
