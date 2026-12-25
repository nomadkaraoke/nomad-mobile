import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { SongRow } from '../SongRow';

const H = { includeHiddenElements: true };

it('shows artwork, title, artist and at most two meta items', () => {
  render(
    <SongRow
      testID="row"
      title="Starlight"
      artist="Muse"
      meta={[{ label: 'Fits your voice', tone: 'fit', testID: 'm-fit' }, { label: 'KaraFun', testID: 'm-lib' }, { label: 'You know this', testID: 'm-reason' }]}
      onPress={() => {}}
    />,
  );
  expect(screen.getByText('Starlight')).toBeTruthy();
  expect(screen.getByText('Muse')).toBeTruthy();
  expect(screen.getByTestId('row-art', H)).toHaveTextContent('S');
  expect(screen.getByTestId('m-fit').props.className).toContain('text-success');
  expect(screen.getByTestId('m-lib').props.className).toContain('text-muted');
  expect(screen.queryByTestId('m-reason')).toBeNull();
});

it('reads the label it is given, so facts with no room on the row are still there', () => {
  render(<SongRow testID="row" title="Starlight" artist="Muse" accessibilityLabel="Starlight, Muse, You know this" onPress={() => {}} />);
  expect(screen.getByTestId('row').props.accessibilityLabel).toBe('Starlight, Muse, You know this');
});

it('press opens, long press and the menu button call their handlers', () => {
  const onPress = jest.fn();
  const onLongPress = jest.fn();
  const onMenu = jest.fn();
  render(
    <SongRow
      testID="row"
      title="Starlight"
      artist="Muse"
      onPress={onPress}
      onLongPress={onLongPress}
      menu={{ testID: 'row-menu', accessibilityLabel: 'More options for Starlight', onPress: onMenu }}
    />,
  );
  fireEvent.press(screen.getByTestId('row'));
  fireEvent(screen.getByTestId('row'), 'longPress');
  fireEvent.press(screen.getByLabelText('More options for Starlight'));
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(onLongPress).toHaveBeenCalledTimes(1);
  expect(onMenu).toHaveBeenCalledTimes(1);
});

it('takes a leading index and a trailing status, and can drop the artwork', () => {
  render(<SongRow testID="row" title="Starlight" artist="Muse" index={3} art={false} trailing={<Text testID="times">2×</Text>} onPress={() => {}} />);
  expect(screen.getByTestId('row-index')).toHaveTextContent('3');
  expect(screen.getByTestId('times')).toBeTruthy();
  expect(screen.queryByTestId('row-art', H)).toBeNull();
  expect(screen.queryByTestId('row-menu')).toBeNull();
});

it('without onPress the row is plain text, with its own actions and a footer', () => {
  const up = jest.fn();
  render(
    <SongRow
      testID="row"
      title="Hello"
      artist="Adele"
      accessibilityLabel="1. Hello, Adele"
      actions={<Text testID="row-up" onPress={up}>{'up'}</Text>}
      footer={<Text testID="row-footer">{'Request tonight'}</Text>}
    />,
  );
  expect(screen.getByTestId('row').props.accessibilityRole).toBeUndefined();
  expect(screen.getByTestId('row').props.accessibilityLabel).toBe('1. Hello, Adele');
  fireEvent.press(screen.getByTestId('row-up'));
  expect(up).toHaveBeenCalled();
  expect(screen.getByTestId('row-footer')).toBeTruthy();
});
