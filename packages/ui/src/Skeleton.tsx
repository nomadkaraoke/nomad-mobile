import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useReduceMotion } from './useReduceMotion';

/** One slow breath: placeholders fade to half and back. */
const PULSE_MS = 900;
const DIM = 0.45;

/** 1 → DIM → 1 forever on the UI thread; a constant 1 with reduce motion (or before the setting is known). */
function usePulse() {
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = 1;
    if (reduceMotion !== false) return;
    opacity.value = withRepeat(withTiming(DIM, { duration: PULSE_MS, easing: Easing.inOut(Easing.ease) }), -1, true);
    return () => cancelAnimation(opacity);
  }, [opacity, reduceMotion]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

export type SkeletonProps = {
  /** Size and shape: `h-4 w-40 rounded`. */
  className?: string;
  testID?: string;
};

/** One grey placeholder block, standing in for a line of text or a picture that is still loading. */
export function Skeleton({ className, testID }: SkeletonProps) {
  const pulse = usePulse();
  return (
    <Animated.View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={pulse}
      className={`bg-surface-raised ${className ?? 'h-4 rounded'}`}
    />
  );
}

export type SkeletonRowsProps = {
  /** The loading testID flows already wait on. */
  testID: string;
  /** What is loading, translated by the caller: all a screen reader hears. */
  label: string;
  count?: number;
  /** A square before each row's lines, for lists whose rows start with artwork. */
  art?: boolean;
  /** Each row drawn as a bordered card, for lists of cards (the Make tab). */
  card?: boolean;
};

// Line widths vary by row so the placeholder reads as a list of different songs, not a table.
const TITLE_WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-2/3'] as const;
const DETAIL_WIDTHS = ['w-1/3', 'w-1/4', 'w-2/5', 'w-1/4'] as const;

/**
 * Placeholder rows for a list whose shape is known (title over a shorter line), shown where the list will be so
 * nothing jumps when it arrives. One pulse for the whole block; one "loading" element for screen readers.
 */
export function SkeletonRows({ testID, label, count = 4, art, card }: SkeletonRowsProps) {
  const pulse = usePulse();
  return (
    <Animated.View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={pulse}
      className="w-full gap-3"
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          testID={`${testID}-row-${i}`}
          className={`flex-row items-center gap-3 ${card ? 'rounded-lg border border-border bg-card p-3' : 'py-1'}`}
        >
          {art ? <View className="size-12 rounded-md bg-surface-raised" /> : null}
          <View className="flex-1 gap-2">
            <View className={`h-4 rounded bg-surface-raised ${TITLE_WIDTHS[i % TITLE_WIDTHS.length]}`} />
            <View className={`h-3 rounded bg-surface-raised ${DETAIL_WIDTHS[i % DETAIL_WIDTHS.length]}`} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}
