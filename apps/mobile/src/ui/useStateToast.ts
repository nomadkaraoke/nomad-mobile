import { useToast, type ToastOptions } from '@nomad/ui';
import { useEffect, useRef } from 'react';

/**
 * Shows a toast for as long as `key` is set, for toasts whose lifetime is owned by state elsewhere (an undo
 * window with its own timer): the toast appears when the key appears, is replaced when the key changes, and goes
 * when the key clears or the caller unmounts. `options` are read when the toast is shown or its action is pressed.
 */
export function useStateToast(key: string | null, options: Omit<ToastOptions, 'duration'>): void {
  const toast = useToast();
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    if (key === null) return;
    const { action, ...rest } = latest.current;
    const id = toast.show({
      ...rest,
      duration: null,
      action: action ? { ...action, onPress: () => latest.current.action?.onPress() } : undefined,
    });
    return () => toast.hide(id);
  }, [key, toast]);
}
