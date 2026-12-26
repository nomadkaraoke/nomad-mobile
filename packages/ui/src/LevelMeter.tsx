import { View } from 'react-native';

export type LevelMeterProps = {
  testID: string;
  /** How loud the input is right now, 0 (silence) to 1. */
  level: number;
  /** What the meter shows, translated by the caller ("Microphone level"). */
  accessibilityLabel: string;
  /** How many bars the meter has. */
  bars?: number;
};

/** Bar heights rise from the start to the end of the row, so a louder sound reads as a taller, longer run. */
const MIN_BAR = 8;
const MAX_BAR = 28;

/** How many of `bars` are lit at `level` (clamped to 0..1; any sound at all lights the first bar). */
export function litBars(level: number, bars: number): number {
  const clamped = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  return clamped === 0 ? 0 : Math.max(1, Math.round(clamped * bars));
}

/**
 * A live input level as a row of bars: proof that the microphone hears something before any note is detected.
 * Plain views, redrawn by the caller's state (a few times a second is enough); no animation of its own.
 */
export function LevelMeter({ testID, level, accessibilityLabel, bars = 16 }: LevelMeterProps) {
  const lit = litBars(level, bars);
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: bars, now: lit }}
      className="flex-row items-end justify-center gap-1"
      style={{ height: MAX_BAR }}
    >
      {Array.from({ length: bars }, (_, i) => (
        <View
          key={i}
          testID={`${testID}-bar-${i}`}
          className={`w-1.5 rounded-full ${i < lit ? 'bg-text' : 'bg-surface-raised'}`}
          style={{ height: MIN_BAR + ((MAX_BAR - MIN_BAR) * i) / Math.max(1, bars - 1) }}
        />
      ))}
    </View>
  );
}
