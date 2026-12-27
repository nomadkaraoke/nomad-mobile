import { fireEvent, render, screen } from '@testing-library/react-native';

import { CodeField } from '../CodeField';

it('shows one box per digit and keeps only digits, up to the length', () => {
  const onChangeText = jest.fn();
  const { rerender } = render(<CodeField testID="c" label="Code" value="" onChangeText={onChangeText} />);
  fireEvent.changeText(screen.getByLabelText('Code'), '12 3-456');
  expect(onChangeText).toHaveBeenLastCalledWith('123456');
  // Autofill / paste next to digits already typed: the newest digits win.
  fireEvent.changeText(screen.getByLabelText('Code'), '12654321');
  expect(onChangeText).toHaveBeenLastCalledWith('654321');

  rerender(<CodeField testID="c" label="Code" value="123" onChangeText={onChangeText} />);
  expect(screen.getByTestId('c-box-0')).toHaveTextContent('1');
  expect(screen.getByTestId('c-box-2')).toHaveTextContent('3');
  expect(screen.getByTestId('c-box-3')).toHaveTextContent('');
  expect(screen.queryByTestId('c-box-6')).toBeNull();
});

it('calls onFilled once all digits are in', () => {
  const onFilled = jest.fn();
  render(<CodeField testID="c" label="Code" value="" onChangeText={() => {}} onFilled={onFilled} />);
  fireEvent.changeText(screen.getByTestId('c'), '12345');
  expect(onFilled).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByTestId('c'), '123456');
  expect(onFilled).toHaveBeenCalledWith('123456');
});

it('box edges: pink for the next digit, border-strong (3:1) for the rest, red when invalid', () => {
  const { rerender } = render(<CodeField testID="c" label="Code" value="12" onChangeText={() => {}} />);
  const edge = (i: number) => screen.getByTestId(`c-box-${i}`).props.className as string;
  expect(edge(0)).toContain('border-border-strong');
  expect(edge(2)).toContain('border-primary');
  expect(edge(5)).toContain('border-border-strong');
  rerender(<CodeField testID="c" label="Code" value="12" onChangeText={() => {}} invalid />);
  expect(edge(0)).toContain('border-danger');
});
