import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { toast, TOAST_MS, ToastHost, useToast, useToastBottomOffset, useToastLift } from '../Toast';
import { announce, useAnnounce } from '../useAnnounce';

let announced: jest.SpyInstance;

beforeEach(() => {
  jest.useFakeTimers();
  announced = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  announced.mockClear();
});

afterEach(() => {
  act(() => toast.hide());
  toast.setBottomOffset(0);
  toast.setLift(0);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const show = (options: Parameters<typeof toast.show>[0]) => {
  let id = 0;
  act(() => {
    id = toast.show(options);
  });
  return id;
};

it('shows nothing until asked, then the message under the given testID', () => {
  render(<ToastHost />);
  expect(screen.queryByTestId('toast')).toBeNull();
  show({ message: 'Link copied', testID: 'ready-copied' });
  expect(screen.getByTestId('ready-copied')).toHaveTextContent('Link copied');
});

it('useToast().show is the same store', () => {
  const { result } = renderHook(() => useToast());
  render(<ToastHost />);
  act(() => void result.current.show({ message: 'Saved' }));
  expect(screen.getByTestId('toast')).toHaveTextContent('Saved');
});

it('goes away after its duration (4 s by default)', () => {
  render(<ToastHost />);
  show({ message: 'Saved' });
  act(() => jest.advanceTimersByTime(TOAST_MS - 1));
  expect(screen.getByTestId('toast')).toBeTruthy();
  act(() => jest.advanceTimersByTime(1));
  expect(screen.queryByTestId('toast')).toBeNull();

  show({ message: 'Copied', duration: 2000 });
  act(() => jest.advanceTimersByTime(2000));
  expect(screen.queryByTestId('toast')).toBeNull();
});

it('duration null stays until hidden', () => {
  render(<ToastHost />);
  const id = show({ message: 'Hidden from your picks', duration: null });
  act(() => jest.advanceTimersByTime(60_000));
  expect(screen.getByTestId('toast')).toBeTruthy();
  act(() => toast.hide(id));
  expect(screen.queryByTestId('toast')).toBeNull();
});

it('shows one at a time: a newer toast replaces the old one and restarts the clock', () => {
  render(<ToastHost />);
  const first = show({ message: 'First', testID: 'a' });
  act(() => jest.advanceTimersByTime(TOAST_MS - 500));
  show({ message: 'Second', testID: 'b' });
  expect(screen.queryByTestId('a')).toBeNull();
  expect(screen.getByTestId('b')).toHaveTextContent('Second');
  act(() => jest.advanceTimersByTime(1000));
  expect(screen.getByTestId('b')).toBeTruthy();
  act(() => toast.hide(first)); // the old owner's hide must not close the new toast
  expect(screen.getByTestId('b')).toBeTruthy();
});

it('the action runs, carries its own testID, and closes the toast', () => {
  const onUndo = jest.fn();
  render(<ToastHost />);
  show({ message: 'Hidden', testID: 'discover-hidden-toast', action: { label: 'Undo', testID: 'discover-hidden-undo', onPress: onUndo } });
  expect(screen.getByTestId('discover-hidden-undo').props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'Undo' });
  fireEvent.press(screen.getByTestId('discover-hidden-undo'));
  expect(onUndo).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('discover-hidden-toast')).toBeNull();
});

it('sits on the raised surface, above the safe area and the tab bar', () => {
  const insets = { top: 0, left: 0, right: 0, bottom: 34 };
  function Tabs() {
    useToastBottomOffset(49);
    return null;
  }
  const { rerender } = render(
    <SafeAreaInsetsContext.Provider value={insets}>
      {null}
      <ToastHost />
    </SafeAreaInsetsContext.Provider>,
  );
  show({ message: 'Saved' });
  const bottom = () => StyleSheet.flatten(screen.getByTestId('toast').parent!.parent!.props.style).bottom;
  expect(screen.getByTestId('toast').props.className).toContain('bg-surface-raised');
  expect(bottom()).toBe(34 + 8);
  rerender(
    <SafeAreaInsetsContext.Provider value={insets}>
      <Tabs />
      <ToastHost />
    </SafeAreaInsetsContext.Provider>,
  );
  expect(bottom()).toBe(34 + 49 + 8);
  rerender(
    <SafeAreaInsetsContext.Provider value={insets}>
      {null}
      <ToastHost />
    </SafeAreaInsetsContext.Provider>,
  );
  expect(bottom()).toBe(34 + 8);
});

it('a screen with a pinned footer lifts the toast above it, on top of the tab bar offset, only while active', () => {
  const insets = { top: 0, left: 0, right: 0, bottom: 34 };
  function Page({ footer, active }: { footer: number; active: boolean }) {
    useToastBottomOffset(49);
    useToastLift(footer, active);
    return null;
  }
  const tree = (footer: number, active: boolean) => (
    <SafeAreaInsetsContext.Provider value={insets}>
      <Page footer={footer} active={active} />
      <ToastHost />
    </SafeAreaInsetsContext.Provider>
  );
  const { rerender, unmount } = render(tree(64, true));
  show({ message: 'Sent: Hello' });
  const bottom = () => StyleSheet.flatten(screen.getByTestId('toast').parent!.parent!.props.style).bottom;
  expect(bottom()).toBe(34 + 49 + 64 + 8);
  rerender(tree(64, false));
  expect(bottom()).toBe(34 + 49 + 8);
  rerender(tree(80, true));
  expect(bottom()).toBe(34 + 49 + 80 + 8);
  unmount();
  toast.setBottomOffset(0);
});

it('lets touches through around the bar', () => {
  render(<ToastHost />);
  show({ message: 'Saved' });
  expect(screen.getByTestId('toast').parent!.parent!.props.pointerEvents).toBe('box-none');
});

it('a host that unmounts takes its toast with it', () => {
  const { unmount } = render(<ToastHost />);
  show({ message: 'Saved' });
  unmount();
  render(<ToastHost />);
  expect(screen.queryByTestId('toast')).toBeNull();
});

describe('screen readers', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  it('is a live region (TalkBack) and announced once on iOS (VoiceOver has no live regions)', () => {
    render(<ToastHost />);
    show({ message: 'Hidden from your picks' });
    expect(screen.getByTestId('toast').props.accessibilityLiveRegion).toBe('polite');
    expect(announced).toHaveBeenCalledTimes(1);
    expect(announced).toHaveBeenCalledWith('Hidden from your picks');
  });

  it('is not announced a second time on Android, where the live region already speaks', () => {
    Platform.OS = 'android';
    render(<ToastHost />);
    show({ message: 'Hidden from your picks' });
    expect(announced).not.toHaveBeenCalled();
  });

  it('announce speaks on both platforms unless the text has a live region', () => {
    Platform.OS = 'android';
    announce('Your song is ready');
    expect(announced).toHaveBeenCalledWith('Your song is ready');
    announce('Saved', { hasLiveRegion: true });
    expect(announced).toHaveBeenCalledTimes(1);
    Platform.OS = 'ios';
    announce('Saved', { hasLiveRegion: true });
    expect(announced).toHaveBeenCalledTimes(2);
    announce('');
    expect(announced).toHaveBeenCalledTimes(2);
  });

  it('useAnnounce returns a stable function that announces', () => {
    const { result, rerender } = renderHook(() => useAnnounce());
    const first = result.current;
    rerender({});
    expect(result.current).toBe(first);
    result.current('Up next');
    expect(announced).toHaveBeenCalledWith('Up next');
  });
});
