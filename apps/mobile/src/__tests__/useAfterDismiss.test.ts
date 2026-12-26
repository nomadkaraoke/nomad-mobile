import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useAfterDismiss } from '../ui/useAfterDismiss';

const orig = Platform.OS;
afterEach(() => {
  Platform.OS = orig;
});

it('iOS: what follows a sheet waits for its onDismiss, and runs once', () => {
  Platform.OS = 'ios';
  const fn = jest.fn();
  const { result } = renderHook(() => useAfterDismiss());
  result.current.then(fn);
  expect(fn).not.toHaveBeenCalled();
  result.current.onDismiss();
  result.current.onDismiss();
  expect(fn).toHaveBeenCalledTimes(1);
});

it('Android: it runs at once (a Modal there never reports onDismiss)', () => {
  Platform.OS = 'android';
  const fn = jest.fn();
  const { result } = renderHook(() => useAfterDismiss());
  result.current.then(fn);
  expect(fn).toHaveBeenCalledTimes(1);
});
