import { useState, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  type Insets,
  type LayoutChangeEvent,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors } from './tokens';

export type TappableProps = Omit<PressableProps, 'children' | 'testID'> & {
  /** Required: Maestro targets testIDs. */
  testID: string;
  className?: string;
  children?: ReactNode;
  /**
   * What a touch looks like on iOS: `opacity` dims the whole control (buttons, links, cards), `fill` puts a raised
   * surface behind it (flat rows), `none` shows nothing (a backdrop). Android always ripples, except with `none`.
   */
  feedback?: 'opacity' | 'fill' | 'none';
};

/** The smallest comfortable target: Apple's 44 pt, Material's 48 dp. */
export const MIN_TOUCH_TARGET = Platform.OS === 'android' ? 48 : 44;

const RIPPLE = { color: 'rgba(255, 255, 255, 0.16)', foreground: true } as const;
const PRESSED_OPACITY = { opacity: 0.6 } as const;
const PRESSED_FILL = { backgroundColor: colors.surfaceRaised } as const;

/** The slop that grows a `width` × `height` control to the minimum target on each axis; undefined when none is needed. */
export function touchSlop(width: number, height: number, min: number = MIN_TOUCH_TARGET): Insets | undefined {
  const x = Math.max(0, Math.ceil((min - width) / 2));
  const y = Math.max(0, Math.ceil((min - height) / 2));
  return x === 0 && y === 0 ? undefined : { top: y, bottom: y, left: x, right: x };
}

/**
 * The app's pressable: every touch shows (a ripple on Android, a dim or a fill on iOS), and a control smaller than
 * the minimum target gets the missing touch area as hit slop, measured from its own layout. Pass `hitSlop` to set
 * it yourself (`hitSlop={0}` for controls packed too tightly to grow, like an A to Z index).
 */
export function Tappable({ feedback = 'opacity', className, style, hitSlop, onLayout, disabled, children, ...rest }: TappableProps) {
  const [slop, setSlop] = useState<Insets | undefined>(undefined);
  const measure = hitSlop === undefined || hitSlop === null;

  const handleLayout = (e: LayoutChangeEvent) => {
    onLayout?.(e);
    if (!measure) return;
    const { width, height } = e.nativeEvent.layout;
    const next = touchSlop(width, height);
    setSlop((prev) => (prev?.top === next?.top && prev?.left === next?.left ? prev : next));
  };

  const shown = feedback !== 'none' && !disabled;
  const ripple = shown && Platform.OS === 'android';
  const pressedStyle = shown && Platform.OS === 'ios' ? (feedback === 'fill' ? PRESSED_FILL : PRESSED_OPACITY) : null;

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      hitSlop={measure ? slop : hitSlop}
      onLayout={handleLayout}
      android_ripple={ripple ? RIPPLE : undefined}
      // Clips the ripple to rounded corners. First in the list, so a caller's overflow class still wins.
      className={ripple ? `overflow-hidden ${className ?? ''}` : className}
      style={(state: PressableStateCallbackType): StyleProp<ViewStyle> => {
        const own = typeof style === 'function' ? style(state) : style;
        return state.pressed && pressedStyle ? [own, pressedStyle] : own;
      }}
    >
      {children}
    </Pressable>
  );
}
