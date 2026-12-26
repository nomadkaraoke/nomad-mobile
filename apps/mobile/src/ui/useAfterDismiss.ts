import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * For a sheet whose rows open something else (another sheet, an alert, a screen): iOS drops a Modal or Alert
 * presented while another Modal is dismissing, so what follows must start from the sheet's `onDismiss`.
 * `then(fn)` runs `fn` once the sheet has closed (at once on Android, where `onDismiss` never fires); pass
 * `onDismiss` to the sheet.
 */
export function useAfterDismiss(): { then: (fn: () => void) => void; onDismiss: () => void } {
  const after = useRef<(() => void) | null>(null);
  const then = useCallback((fn: () => void) => {
    if (Platform.OS === 'ios') after.current = fn;
    else fn();
  }, []);
  const onDismiss = useCallback(() => {
    const next = after.current;
    after.current = null;
    next?.();
  }, []);
  return { then, onDismiss };
}
