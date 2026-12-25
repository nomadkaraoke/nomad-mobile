import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';

import { Tappable, touchSlop } from '../Tappable';

/** The Pressable that Tappable renders: the first element under it carrying the testID. */
const pressable = () => screen.UNSAFE_getAllByProps({ testID: 't' }).filter((n) => n.type !== Tappable)[0]!;
const styleOf = (pressed: boolean) => StyleSheet.flatten(pressable().props.style({ pressed }));
const layout = (width: number, height: number) =>
  fireEvent(screen.getByTestId('t'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height } } });

const onPlatform = (os: 'ios' | 'android', run: () => void) => {
  const original = Platform.OS;
  Platform.OS = os;
  try {
    run();
  } finally {
    Platform.OS = original;
  }
};

it('passes the testID, accessibility props and presses through', () => {
  const onPress = jest.fn();
  render(
    <Tappable testID="t" accessibilityRole="link" accessibilityLabel="Open" accessibilityState={{ expanded: true }} onPress={onPress}>
      <Text>Open</Text>
    </Tappable>,
  );
  const node = screen.getByTestId('t');
  expect(node.props).toMatchObject({ accessibilityRole: 'link', accessibilityLabel: 'Open' });
  expect(node.props.accessibilityState).toMatchObject({ expanded: true });
  fireEvent.press(node);
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('does not fire while disabled', () => {
  const onPress = jest.fn();
  render(<Tappable testID="t" disabled onPress={onPress} />);
  fireEvent.press(screen.getByTestId('t'));
  expect(onPress).not.toHaveBeenCalled();
});

describe('pressed feedback', () => {
  it('iOS dims while pressed, keeping the caller’s style', () => {
    render(<Tappable testID="t" style={{ width: 10 }} onPress={jest.fn()} />);
    expect(styleOf(true)).toEqual({ width: 10, opacity: 0.6 });
    expect(styleOf(false)).toEqual({ width: 10 });
    expect(pressable().props.android_ripple).toBeUndefined();
  });

  it('fill puts the raised surface behind a row instead of dimming it', () => {
    render(<Tappable testID="t" feedback="fill" onPress={jest.fn()} />);
    expect(styleOf(true)).toEqual({ backgroundColor: '#2e2e2e' });
  });

  it('none shows nothing, and neither does a disabled control', () => {
    const { rerender } = render(<Tappable testID="t" feedback="none" onPress={jest.fn()} />);
    expect(styleOf(true)).toBeUndefined();
    rerender(<Tappable testID="t" disabled onPress={jest.fn()} />);
    expect(styleOf(true)).toBeUndefined();
  });

  it('a style function still gets the press state', () => {
    render(<Tappable testID="t" style={({ pressed }) => ({ height: pressed ? 2 : 1 })} onPress={jest.fn()} />);
    expect(styleOf(true)).toEqual({ height: 2, opacity: 0.6 });
    expect(styleOf(false)).toEqual({ height: 1 });
  });

  it('Android ripples (clipped to the shape) and does not dim', () => {
    onPlatform('android', () => {
      render(<Tappable testID="t" className="rounded-lg" onPress={jest.fn()} />);
      expect(pressable().props.android_ripple).toMatchObject({ foreground: true });
      expect(pressable().props.className).toBe('overflow-hidden rounded-lg');
      expect(styleOf(true)).toBeUndefined();
    });
  });

  it('Android with feedback none has no ripple and leaves the classes alone', () => {
    onPlatform('android', () => {
      render(<Tappable testID="t" feedback="none" className="absolute" onPress={jest.fn()} />);
      expect(pressable().props.android_ripple).toBeUndefined();
      expect(pressable().props.className).toBe('absolute');
    });
  });
});

describe('touch target', () => {
  it('touchSlop grows each axis to the minimum and is undefined when big enough', () => {
    expect(touchSlop(44, 44, 44)).toBeUndefined();
    expect(touchSlop(44, 44, 48)).toEqual({ top: 2, bottom: 2, left: 2, right: 2 });
    expect(touchSlop(200, 20, 44)).toEqual({ top: 12, bottom: 12, left: 0, right: 0 });
    expect(touchSlop(21, 300, 44)).toEqual({ top: 0, bottom: 0, left: 12, right: 12 });
  });

  it('a small control gets the missing area as hit slop once it is laid out (44 pt on iOS)', () => {
    const onLayout = jest.fn();
    render(<Tappable testID="t" onLayout={onLayout} onPress={jest.fn()} />);
    expect(pressable().props.hitSlop).toBeUndefined();
    layout(120, 20);
    expect(pressable().props.hitSlop).toEqual({ top: 12, bottom: 12, left: 0, right: 0 });
    expect(onLayout).toHaveBeenCalledTimes(1);
    layout(120, 48);
    expect(pressable().props.hitSlop).toBeUndefined();
  });

  it('a hitSlop from the caller is used as given, zero included', () => {
    const { rerender } = render(<Tappable testID="t" hitSlop={8} onPress={jest.fn()} />);
    layout(10, 10);
    expect(pressable().props.hitSlop).toBe(8);
    rerender(<Tappable testID="t" hitSlop={0} onPress={jest.fn()} />);
    layout(10, 10);
    expect(pressable().props.hitSlop).toBe(0);
  });
});
