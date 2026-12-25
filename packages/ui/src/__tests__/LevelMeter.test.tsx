import { render, screen } from '@testing-library/react-native';

import { LevelMeter, litBars } from '../LevelMeter';

describe('LevelMeter', () => {
  it('lights no bar in silence, at least one for any sound, and all of them at full level', () => {
    expect(litBars(0, 16)).toBe(0);
    expect(litBars(0.01, 16)).toBe(1);
    expect(litBars(0.5, 16)).toBe(8);
    expect(litBars(1, 16)).toBe(16);
    expect(litBars(7, 16)).toBe(16);
    expect(litBars(-1, 16)).toBe(0);
    expect(litBars(Number.NaN, 16)).toBe(0);
  });

  it('reports the level to screen readers as a progress bar', () => {
    render(<LevelMeter testID="meter" level={0.5} accessibilityLabel="Microphone level" bars={10} />);
    const meter = screen.getByTestId('meter');
    expect(meter.props.accessibilityRole).toBe('progressbar');
    expect(meter.props.accessibilityLabel).toBe('Microphone level');
    expect(meter.props.accessibilityValue).toEqual({ min: 0, max: 10, now: 5 });
    expect(screen.getByTestId('meter-bar-4').props.className).toContain('bg-text');
    expect(screen.getByTestId('meter-bar-5').props.className).toContain('bg-surface-raised');
  });
});
