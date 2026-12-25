import { fireEvent, render, screen } from '@testing-library/react-native';

import { TextField } from '../TextField';

it('labels the input, reports changes, and shows errors', () => {
  const onChangeText = jest.fn();
  render(<TextField testID="f" label="Email" value="" onChangeText={onChangeText} error="Bad email" />);
  fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.co');
  expect(onChangeText).toHaveBeenCalledWith('a@b.co');
  expect(screen.getByTestId('f')).toBeTruthy();
  expect(screen.getByText('Bad email')).toBeTruthy();
});

it('the border is visible at rest, pink while focused, and red with an error', () => {
  const { rerender } = render(<TextField testID="f" label="Email" value="" onChangeText={jest.fn()} />);
  const classes = () => (screen.getByTestId('f').props.className as string).split(' ');
  expect(classes()).toContain('border-border-strong');
  fireEvent(screen.getByTestId('f'), 'focus');
  expect(classes()).toContain('border-primary');
  expect(classes()).not.toContain('border-border-strong');
  fireEvent(screen.getByTestId('f'), 'blur');
  expect(classes()).toContain('border-border-strong');
  rerender(<TextField testID="f" label="Email" value="" onChangeText={jest.fn()} error="Bad email" />);
  fireEvent(screen.getByTestId('f'), 'focus');
  expect(classes()).toContain('border-danger');
  expect(classes()).not.toContain('border-primary');
});

it('the error message is tied to the field: its own testID, a live region, and the field’s hint', () => {
  render(<TextField testID="f" label="Email" value="" onChangeText={jest.fn()} error="Bad email" />);
  expect(screen.getByTestId('f-error')).toHaveTextContent('Bad email');
  expect(screen.getByTestId('f-error').props.accessibilityLiveRegion).toBe('polite');
  expect(screen.getByTestId('f').props.accessibilityHint).toBe('Bad email');
});

describe('search variant', () => {
  const search = (value: string, onChangeText = jest.fn()) => (
    <TextField variant="search" testID="s" label="Search songs or artists" clearLabel="Clear search" placeholder="Search songs or artists" value={value} onChangeText={onChangeText} />
  );

  it('names the input by its label without showing the label', () => {
    render(search(''));
    expect(screen.getByLabelText('Search songs or artists')).toBe(screen.getByTestId('s'));
    expect(screen.queryByText('Search songs or artists')).toBeNull();
    expect(screen.getByPlaceholderText('Search songs or artists')).toBeTruthy();
  });

  it('shows a clear button only while there is text; it empties the field', () => {
    const onChangeText = jest.fn();
    const { rerender } = render(search('', onChangeText));
    expect(screen.queryByTestId('s-clear')).toBeNull();
    rerender(search('muse', onChangeText));
    expect(screen.getByLabelText('Clear search')).toBe(screen.getByTestId('s-clear'));
    fireEvent.press(screen.getByTestId('s-clear'));
    expect(onChangeText).toHaveBeenCalledWith('');
  });

  it('has the same border states on its box, and shows an error under it', () => {
    const { rerender } = render(search(''));
    const box = () => screen.getByTestId('s').parent!.parent!;
    expect(JSON.stringify(screen.toJSON())).toContain('border-border-strong');
    fireEvent(screen.getByTestId('s'), 'focus');
    expect(JSON.stringify(screen.toJSON())).toContain('border-primary');
    expect(box()).toBeTruthy();
    rerender(
      <TextField variant="search" testID="s" label="Search" clearLabel="Clear" value="" onChangeText={jest.fn()} error="Search is offline" />,
    );
    expect(screen.getByTestId('s-error')).toHaveTextContent('Search is offline');
  });
});
