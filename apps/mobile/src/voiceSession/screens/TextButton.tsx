import { Tappable, Text } from '@nomad/ui';

export type TextButtonProps = { testID: string; label: string; onPress: () => void; disabled?: boolean };

/** A quiet action beside the screen's one primary button: plain words, a full-size touch target, no fill. */
export function TextButton({ testID, label, onPress, disabled = false }: TextButtonProps) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-11 items-center justify-center px-3 ${disabled ? 'opacity-50' : ''}`}
    >
      <Text variant="label" className="text-center">
        {label}
      </Text>
    </Tappable>
  );
}
