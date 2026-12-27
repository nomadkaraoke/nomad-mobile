import { Icon, Tappable } from '@nomad/ui';

export type ArrowButtonProps = { testID: string; direction: 'up' | 'down'; label: string; disabled: boolean; onPress: () => void };

/** A 44pt bordered move up / down button; the arrow is hidden from screen readers, the label carries the meaning. */
export function ArrowButton({ testID, direction, label, disabled, onPress }: ArrowButtonProps) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`h-11 w-11 items-center justify-center rounded-md border border-border ${disabled ? 'opacity-30' : ''}`}
    >
      <Icon name={direction === 'up' ? 'chevron-up' : 'chevron-down'} />
    </Tappable>
  );
}
