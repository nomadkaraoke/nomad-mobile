import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Button } from '../Button';
import { Tappable } from '../Tappable';

it('fires onPress, but not when disabled or loading', () => {
  const onPress = jest.fn();
  const { rerender } = render(<Button testID="b" label="Go" onPress={onPress} />);
  fireEvent.press(screen.getByTestId('b'));
  expect(onPress).toHaveBeenCalledTimes(1);
  rerender(<Button testID="b" label="Go" onPress={onPress} disabled />);
  fireEvent.press(screen.getByTestId('b'));
  rerender(<Button testID="b" label="Go" onPress={onPress} loading />);
  fireEvent.press(screen.getByTestId('b'));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('shows the label, and a spinner instead while loading', () => {
  const { rerender } = render(<Button testID="b" label="Go" onPress={jest.fn()} />);
  expect(screen.getByText('Go')).toBeTruthy();
  rerender(<Button testID="b" label="Go" onPress={jest.fn()} loading />);
  expect(screen.queryByText('Go')).toBeNull();
  expect(screen.getByTestId('b-spinner')).toBeTruthy();
});

it('primary labels are bold on the dark-on-pink foreground; secondary labels use body text', () => {
  const { rerender } = render(<Button testID="b" label="Go" onPress={jest.fn()} />);
  expect(screen.getByText('Go').props.className).toEqual(expect.stringContaining('text-primary-fg'));
  expect(screen.getByText('Go').props.className).toEqual(expect.stringContaining('font-bold'));
  rerender(<Button testID="b" label="Go" variant="secondary" onPress={jest.fn()} />);
  expect(screen.getByText('Go').props.className).toEqual(expect.stringContaining('text-text'));
  expect(screen.getByText('Go').props.className).not.toEqual(expect.stringContaining('text-primary-fg'));
});

it('pads its label vertically, so a label that wraps (long German copy) is not jammed against the edges', () => {
  render(<Button testID="b" label="Warten auf den Abschluss der Musik-Trennung…" onPress={jest.fn()} />);
  expect(screen.getByTestId('b').props.className).toEqual(expect.stringContaining('py-2.5'));
  expect(screen.getByTestId('b').props.className).toEqual(expect.stringContaining('min-h-12'));
});

it('danger is a red button with the dark label', () => {
  render(<Button testID="b" label="Delete account" variant="danger" onPress={jest.fn()} />);
  expect(screen.getByTestId('b').props.className).toEqual(expect.stringContaining('bg-danger'));
  expect(screen.getByText('Delete account').props.className).toEqual(expect.stringContaining('text-primary-fg'));
});

it('shows a pressed state on iOS and not while disabled', () => {
  const { rerender } = render(<Button testID="b" label="Go" onPress={jest.fn()} />);
  const styleOf = (pressed: boolean) => StyleSheet.flatten(
      screen.UNSAFE_getAllByProps({ testID: 'b' }).filter((n) => n.type !== Tappable && n.type !== Button)[0]!.props.style({ pressed }),
    );
  expect(styleOf(true)).toMatchObject({ opacity: 0.6 });
  expect(styleOf(false)?.opacity).toBeUndefined();
  rerender(<Button testID="b" label="Go" onPress={jest.fn()} disabled />);
  expect(styleOf(true)?.opacity).toBeUndefined();
});
