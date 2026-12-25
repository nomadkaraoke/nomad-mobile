import { View } from 'react-native';

export type StepProgressProps = {
  testID: string;
  /** The step being shown, counted from 1. */
  current: number;
  total: number;
  /** Read by screen readers, translated by the caller ("Step 2 of 3"). */
  accessibilityLabel: string;
};

/**
 * Where a short, fixed sequence of steps stands: one segment per step, filled up to and including the current one.
 * For a handful of steps; a long or open-ended sequence wants words instead.
 */
export function StepProgress({ testID, current, total, accessibilityLabel }: StepProgressProps) {
  const now = Math.min(total, Math.max(0, current));
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: total, now }}
      className="flex-row gap-1.5"
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          testID={`${testID}-segment-${i}`}
          className={`h-1 flex-1 rounded-full ${i < now ? 'bg-text' : 'bg-surface-raised'}`}
        />
      ))}
    </View>
  );
}
