import { useCallback } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export type AnnounceOptions = {
  /**
   * The text is also in a view with `accessibilityLiveRegion`, which TalkBack already reads: announce on iOS only,
   * so Android doesn't hear it twice.
   */
  hasLiveRegion?: boolean;
};

/** Speaks `message` to the screen reader (VoiceOver has no live regions; TalkBack does). */
export function announce(message: string, { hasLiveRegion = false }: AnnounceOptions = {}): void {
  if (!message) return;
  if (hasLiveRegion && Platform.OS !== 'ios') return;
  AccessibilityInfo.announceForAccessibility(message);
}

/**
 * Returns `announce(message, options?)` for changes a sighted person would see happen (a toast, a status line,
 * a result arriving). Pass `hasLiveRegion` when the text also sits in an `accessibilityLiveRegion` view.
 */
export function useAnnounce(): (message: string, options?: AnnounceOptions) => void {
  return useCallback((message: string, options?: AnnounceOptions) => announce(message, options), []);
}
