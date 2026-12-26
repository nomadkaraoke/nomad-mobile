// Screen's bottom inset: a pushed screen or a sheet keeps its last content clear of the home indicator / gesture bar.
import { render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { Screen } from '../Screen';
import { Text } from '../Text';

const INSETS = { top: 59, bottom: 34, left: 0, right: 0 };

function show(props: { underHeader?: boolean; bottomInset?: boolean }) {
  render(
    <SafeAreaInsetsContext.Provider value={INSETS}>
      <Screen testID="s" scroll {...props}>
        <Text>last line</Text>
      </Screen>
    </SafeAreaInsetsContext.Provider>,
  );
  return screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle as { paddingBottom?: number } | undefined;
}

it('pads the scroll content by the bottom inset under a native header', () => {
  expect(show({ underHeader: true })?.paddingBottom).toBe(16 + 34);
});

it('pads a sheet that asks for it, and leaves a tab root alone', () => {
  expect(show({ bottomInset: true })?.paddingBottom).toBe(16 + 34);
  expect(show({})).toBeUndefined();
});

it('can be turned off under a header', () => {
  expect(show({ underHeader: true, bottomInset: false })).toBeUndefined();
});
