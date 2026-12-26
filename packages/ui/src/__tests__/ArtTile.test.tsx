import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ArtTile, initials } from '../ArtTile';
import { colors } from '../tokens';

// The tile is decorative (hidden from screen readers), so queries must include hidden elements.
const H = { includeHiddenElements: true };

it('initials: first letters of the first two words, skipping punctuation and "The"', () => {
  expect(initials('Starlight')).toBe('S');
  expect(initials('Mr. Brightside')).toBe('MB');
  expect(initials('The Killers')).toBe('K');
  expect(initials('(I Can’t Get No) Satisfaction')).toBe('IC');
  expect(initials('  ')).toBe('');
  expect(initials('أهلا بك')).toBe('أب');
});

it('renders the title initials on a decorative tile, hidden from screen readers', () => {
  render(<ArtTile testID="art" title="Mr. Brightside" />);
  expect(screen.getByTestId('art', H)).toHaveTextContent('MB');
  expect(screen.getByTestId('art', H).props.accessibilityElementsHidden).toBe(true);
  expect(screen.getByTestId('art', H).props.importantForAccessibility).toBe('no-hide-descendants');
});

it('paints the brand gradient from the tokens (purple to translucent pink)', () => {
  render(<ArtTile testID="art" title="Starlight" />);
  const style = StyleSheet.flatten(screen.getByTestId('art', H).props.style);
  expect(style.experimental_backgroundImage).toBe(`linear-gradient(135deg, ${colors.purple}, ${colors.primary}80)`);
});

it('shows an image instead of initials when one is given', () => {
  render(<ArtTile testID="art" title="Starlight" imageUrl="https://example.com/a.jpg" />);
  expect(screen.getByTestId('art-image', H).props.source).toEqual({ uri: 'https://example.com/a.jpg' });
  expect(screen.queryByText('S', H)).toBeNull();
});

it('size makes a square tile with initials sized to it', () => {
  render(<ArtTile testID="art" title="Mr. Brightside" size={48} />);
  const style = StyleSheet.flatten(screen.getByTestId('art', H).props.style);
  expect(style).toMatchObject({ width: 48, height: 48 });
  expect(screen.getByTestId('art', H)).toHaveTextContent('MB');
});

it('initials: ignores the invisible direction marks isolate() wraps titles in', () => {
  expect(initials('\u2068Hello\u2069')).toBe('H');
  expect(initials('\u2068Rocket Man (I Think)\u2069')).toBe('RM');
  expect(initials('\u200FStarlight')).toBe('S');
});
