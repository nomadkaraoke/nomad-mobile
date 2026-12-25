import { act, fireEvent, screen } from '@testing-library/react-native';

import { FRESHNESS_TICK_MS, RefreshButton, StaleLine, STALE_AFTER_S } from '../../../tonight/nomad/Freshness';
import { renderTonight } from '../../../test-utils/tonightFixtures';

afterEach(() => jest.useRealTimers());

it('says nothing while the data is under a minute old, then "Updated N min ago" (never claims fresh when stale, A.48)', () => {
  jest.useFakeTimers({ now: 1_000_000 });
  renderTonight(<StaleLine updatedAt={1_000_000 - 3_000} />);
  expect(screen.queryByTestId('tonight-freshness')).toBeNull();
  act(() => jest.advanceTimersByTime(FRESHNESS_TICK_MS * 10));
  // 53 s old: still live.
  expect(screen.queryByTestId('tonight-freshness')).toBeNull();
  expect(STALE_AFTER_S).toBe(60);
  act(() => jest.advanceTimersByTime(FRESHNESS_TICK_MS * 2));
  expect(screen.getByTestId('tonight-freshness')).toHaveTextContent('Updated 1 min ago');
  act(() => jest.advanceTimersByTime(120_000));
  expect(screen.getByTestId('tonight-freshness')).toHaveTextContent('Updated 3 min ago');
});

it('nothing loaded yet shows no age', () => {
  renderTonight(<StaleLine updatedAt={0} />);
  expect(screen.queryByTestId('tonight-freshness')).toBeNull();
});

it('Refresh is a small labelled icon button; busy and reorder mode disable it', () => {
  const onRefresh = jest.fn();
  const { rerender } = renderTonight(<RefreshButton onRefresh={onRefresh} />);
  const button = screen.getByTestId('tonight-refresh');
  expect(button.props.accessibilityLabel).toBe('Refresh');
  expect(button.props.className).toContain('h-11 w-11');
  fireEvent.press(button);
  expect(onRefresh).toHaveBeenCalledTimes(1);
  rerender(<RefreshButton onRefresh={onRefresh} refreshing />);
  expect(screen.getByTestId('tonight-refresh')).toBeDisabled();
  rerender(<RefreshButton onRefresh={onRefresh} disabled />);
  expect(screen.getByTestId('tonight-refresh')).toBeDisabled();
});
