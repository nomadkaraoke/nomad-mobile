import { render, screen } from '@testing-library/react-native';
import { I18nManager, StyleSheet } from 'react-native';

import { Icon } from '../Icon';
import { colors } from '../tokens';

// The real set renders nothing until its font has loaded; the props it is given are what this checks.
jest.mock('@expo/vector-icons', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return { Ionicons: (props: Record<string, unknown>) => createElement(View, props) };
});

const icon = (id: string) => screen.getByTestId(id, { includeHiddenElements: true });


afterEach(() => {
  I18nManager.isRTL = false;
});

it('is hidden from screen readers: the text beside it carries the meaning', () => {
  render(<Icon testID="i" name="camera-outline" />);
  expect(icon('i').props.accessibilityElementsHidden).toBe(true);
  expect(icon('i').props.importantForAccessibility).toBe('no');
});

it('takes its size from the 16 / 20 / 24 scale and its colour from a token', () => {
  render(<Icon testID="i" name="checkmark" size={16} tone="success" />);
  expect(icon('i').props).toEqual(expect.objectContaining({ name: 'checkmark', size: 16, color: colors.success }));
});

it('a directional icon mirrors in RTL only when asked to', () => {
  const tree = (
    <>
      <Icon testID="plain" name="chevron-forward" />
      <Icon testID="mirrored" name="chevron-forward" mirrorInRTL />
    </>
  );
  const transform = (id: string) => StyleSheet.flatten(icon(id).props.style)?.transform;
  const { unmount } = render(tree);
  expect(transform('plain')).toBeUndefined();
  expect(transform('mirrored')).toBeUndefined();
  unmount();
  I18nManager.isRTL = true;
  render(tree);
  expect(transform('plain')).toBeUndefined();
  expect(transform('mirrored')).toEqual([{ scaleX: -1 }]);
});
