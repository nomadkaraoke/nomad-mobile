import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { cancelAnimation, withRepeat, withTiming } from 'react-native-reanimated';

import { Skeleton, SkeletonRows } from '../Skeleton';

let reduceMotion = false;
let onReduceMotion: ((v: boolean) => void) | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  reduceMotion = false;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockImplementation(async () => reduceMotion);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((_: string, cb: (v: boolean) => void) => {
    onReduceMotion = cb;
    return { remove: jest.fn() };
  }) as unknown as typeof AccessibilityInfo.addEventListener);
});

it('a block takes its size from the caller and is hidden from screen readers', async () => {
  render(<Skeleton testID="sk" className="h-6 w-20 rounded" />);
  await act(async () => {});
  const node = screen.getByTestId('sk', { includeHiddenElements: true });
  expect(node.props.className).toBe('bg-surface-raised h-6 w-20 rounded');
  expect(node.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
});

it('pulses forever, back and forth', async () => {
  render(<Skeleton testID="sk" />);
  await act(async () => {});
  expect((withTiming as jest.Mock).mock.calls[0][0]).toBeLessThan(1);
  expect(withRepeat).toHaveBeenCalledWith(expect.anything(), -1, true);
});

it('does not animate with reduce motion, nor before the setting is known', async () => {
  reduceMotion = true;
  const { unmount } = render(<SkeletonRows testID="rows" label="Loading" />);
  expect(withRepeat).not.toHaveBeenCalled();
  await act(async () => {});
  expect(withRepeat).not.toHaveBeenCalled();
  act(() => onReduceMotion?.(false));
  expect(withRepeat).toHaveBeenCalledTimes(1);
  unmount();
  expect(cancelAnimation).toHaveBeenCalled();
});

describe('SkeletonRows', () => {
  it('is one busy "loading" element carrying the caller’s testID and label', async () => {
    render(<SkeletonRows testID="make-loading" label="Loading your songs…" />);
    await act(async () => {});
    const box = screen.getByTestId('make-loading');
    expect(box.props).toMatchObject({ accessible: true, accessibilityRole: 'progressbar', accessibilityState: { busy: true } });
    expect(screen.getByLabelText('Loading your songs…')).toBe(box);
  });

  it('draws `count` rows (four by default), one animation for the lot', async () => {
    const { rerender } = render(<SkeletonRows testID="rows" label="Loading" />);
    await act(async () => {});
    expect(screen.getAllByTestId(/^rows-row-/)).toHaveLength(4);
    expect(withRepeat).toHaveBeenCalledTimes(1);
    rerender(<SkeletonRows testID="rows" label="Loading" count={2} />);
    expect(screen.getAllByTestId(/^rows-row-/)).toHaveLength(2);
  });

  it('card rows are bordered like the cards they stand in for; art rows start with a square', async () => {
    const { rerender } = render(<SkeletonRows testID="rows" label="Loading" card count={1} />);
    await act(async () => {});
    expect(screen.getByTestId('rows-row-0').props.className).toContain('border-border');
    rerender(<SkeletonRows testID="rows" label="Loading" art count={1} />);
    expect(screen.getByTestId('rows-row-0').props.className).not.toContain('border-border');
    expect(JSON.stringify(screen.toJSON())).toContain('size-12');
  });
});
