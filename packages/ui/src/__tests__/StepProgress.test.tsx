import { render, screen } from '@testing-library/react-native';

import { StepProgress } from '../StepProgress';

describe('StepProgress', () => {
  it('fills the segments up to the current step and reads as a progress bar', () => {
    render(<StepProgress testID="steps" current={2} total={3} accessibilityLabel="Step 2 of 3" />);
    const bar = screen.getByTestId('steps');
    expect(bar.props.accessibilityLabel).toBe('Step 2 of 3');
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 3, now: 2 });
    expect(screen.getByTestId('steps-segment-1').props.className).toContain('bg-text');
    expect(screen.getByTestId('steps-segment-2').props.className).toContain('bg-surface-raised');
  });

  it('clamps a step outside the sequence', () => {
    render(<StepProgress testID="steps" current={9} total={3} accessibilityLabel="Step 3 of 3" />);
    expect(screen.getByTestId('steps').props.accessibilityValue.now).toBe(3);
  });
});
