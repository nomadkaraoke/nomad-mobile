import { fireEvent, render, screen } from '@testing-library/react-native';

import { ActionTile, MenuRow } from '../Actions';

describe('ActionTile', () => {
  it('shows its short label, reads the full one, and reports the on state', () => {
    const onPress = jest.fn();
    render(<ActionTile testID="save" icon="heart" label="Saved" accessibilityLabel="Saved to My songs" selected onPress={onPress} />);
    expect(screen.getByText('Saved')).toBeTruthy();
    const tile = screen.getByTestId('save');
    expect(tile.props.accessibilityLabel).toBe('Saved to My songs');
    expect(tile.props.accessibilityState).toEqual({ disabled: false, selected: true });
    fireEvent.press(tile);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled', () => {
    const onPress = jest.fn();
    render(<ActionTile testID="save" icon="heart-outline" label="Save" disabled onPress={onPress} />);
    fireEvent.press(screen.getByTestId('save'));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByTestId('save').props.accessibilityState.disabled).toBe(true);
  });
});

describe('MenuRow', () => {
  it('is a labelled button; a muted row is quieter but still works', () => {
    const onPress = jest.fn();
    render(<MenuRow testID="hide" icon="eye-off-outline" label="Not for me" tone="muted" onPress={onPress} />);
    expect(screen.getByText('Not for me').props.className).toContain('text-muted');
    fireEvent.press(screen.getByTestId('hide'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows a spinner and ignores taps while busy', () => {
    const onPress = jest.fn();
    render(<MenuRow testID="tonight" icon="moon-outline" label="Request tonight" busy onPress={onPress} />);
    expect(screen.getByTestId('tonight-spinner')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tonight'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
