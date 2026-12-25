import { useContext, useEffect, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { Tappable } from './Tappable';
import { Text } from './Text';
import { announce } from './useAnnounce';

export type ToastAction = { label: string; onPress: () => void; testID: string };

export type ToastOptions = {
  /** One line, translated by the caller. */
  message: string;
  /** One action at the end of the bar ("Undo"). Pressing it closes the toast. */
  action?: ToastAction;
  /** How long it stays, in ms (default 4000). `null` keeps it until `hide` is called. */
  duration?: number | null;
  /** testID of the bar (default "toast"). */
  testID?: string;
};

/** How long a toast stays when the caller doesn't say. */
export const TOAST_MS = 4_000;

type Shown = ToastOptions & { id: number };
type State = { toast: Shown | null; bottomOffset: number; lift: number };

let state: State = { toast: null, bottomOffset: 0, lift: 0 };
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const stopTimer = () => {
  if (timer) clearTimeout(timer);
  timer = null;
};

/**
 * The app's one toast: a newer one replaces whatever is showing. A module-level store, so anything can show a
 * toast without a provider; `ToastHost` draws it.
 */
export const toast = {
  /** Shows a toast and returns its id (for `hide`). */
  show(options: ToastOptions): number {
    stopTimer();
    const id = nextId++;
    set({ ...state, toast: { ...options, id } });
    const duration = options.duration === undefined ? TOAST_MS : options.duration;
    if (duration !== null) {
      timer = setTimeout(() => {
        timer = null;
        toast.hide(id);
      }, duration);
    }
    return id;
  },
  /** Hides the toast with this id if it is still the one showing; with no id, whatever is showing. */
  hide(id?: number): void {
    if (!state.toast || (id !== undefined && state.toast.id !== id)) return;
    stopTimer();
    set({ ...state, toast: null });
  },
  /** Space to leave under the toast besides the safe area: the tab bar's height while the tabs are showing. */
  setBottomOffset(px: number): void {
    if (state.bottomOffset !== px) set({ ...state, bottomOffset: px });
  },
  /** Extra space under the toast, on top of the bottom offset: a screen's own pinned footer. */
  setLift(px: number): void {
    if (state.lift !== px) set({ ...state, lift: px });
  },
};

/** `useToast().show({ message, action?, duration?, testID? })`; `hide(id)` closes it early. */
export function useToast(): Pick<typeof toast, 'show' | 'hide'> {
  return toast;
}

/** While mounted (and `active`), toasts sit `px` higher: the tabs layout passes its tab bar's height. */
export function useToastBottomOffset(px: number, active = true): void {
  useEffect(() => {
    if (!active) return;
    toast.setBottomOffset(px);
    return () => toast.setBottomOffset(0);
  }, [px, active]);
}

/** While mounted (and `active`), toasts sit `px` higher still: a screen passes the height of its pinned footer. */
export function useToastLift(px: number, active = true): void {
  useEffect(() => {
    if (!active) return;
    toast.setLift(px);
    return () => toast.setLift(0);
  }, [px, active]);
}

/** Gap between the toast and whatever is under it (the tab bar, or the bottom safe area). */
const GAP = 8;

/**
 * Draws the current toast: one bar across the bottom, above the tab bar and the safe area, on the raised surface
 * so it separates from the page. Mount once, after the navigator, inside the SafeAreaProvider. TalkBack reads it
 * through the live region; VoiceOver has none, so iOS gets an announcement.
 */
export function ToastHost() {
  const { toast: current, bottomOffset, lift } = useSyncExternalStore(subscribe, () => state, () => state);
  const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const id = current?.id;
  const message = current?.message;

  useEffect(() => {
    if (id !== undefined && message) announce(message, { hasLiveRegion: true });
  }, [id, message]);

  // A host that goes away (tests, a reload) takes its toast with it.
  useEffect(() => () => toast.hide(), []);

  if (!current) return null;
  const { action } = current;
  return (
    <View
      pointerEvents="box-none"
      className="absolute start-0 end-0 px-4"
      style={{ bottom: bottomInset + bottomOffset + lift + GAP }}
    >
      <View
        testID={current.testID ?? 'toast'}
        accessibilityLiveRegion="polite"
        className="min-h-12 flex-row items-center gap-3 rounded-xl bg-surface-raised px-4 py-1"
      >
        <Text className="flex-1 py-2">{current.message}</Text>
        {action ? (
          <Tappable
            testID={action.testID}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              toast.hide(current.id);
              action.onPress();
            }}
            className="min-h-11 justify-center"
          >
            <Text variant="label" className="font-bold text-primary">
              {action.label}
            </Text>
          </Tappable>
        ) : null}
      </View>
    </View>
  );
}
