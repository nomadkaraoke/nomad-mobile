import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { StartText, Text } from '../Text';

const align = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style)?.textAlign;

it("aligns to the start of the line: 'left', which React Native mirrors to the right in RTL", () => {
  render(<Text>Hello</Text>);
  expect(align('Hello')).toBe('left');
});

it('leaves an explicit alignment class alone, and a caller style still wins', () => {
  render(
    <>
      <Text className="text-center">Mid</Text>
      <Text style={{ textAlign: 'right' }}>End</Text>
    </>,
  );
  expect(align('Mid')).toBeUndefined();
  expect(align('End')).toBe('right');
});

describe('StartText', () => {
  it('is start-aligned like Text, with no variant classes of its own', () => {
    render(
      <>
        <StartText className="text-xs text-muted">Plain</StartText>
        <StartText className="text-center">Centred</StartText>
      </>,
    );
    expect(align('Plain')).toBe('left');
    expect(screen.getByText('Plain').props.className).toBe('text-xs text-muted');
    expect(align('Centred')).toBeUndefined();
  });
});

describe('type variants', () => {
  it.each([
    ['display', 'text-display', 1.3],
    ['screenTitle', 'text-screen-title', 1.5],
    ['title', 'text-title', 1.8],
    ['subtitle', 'text-subtitle', 2],
    ['body', 'text-base', 2],
    ['bodyStrong', 'text-base', 2],
    ['muted', 'text-sm', 2],
    ['label', 'text-sm', 2],
    ['caption', 'text-xs', 1.6],
    ['error', 'text-sm', 2],
  ] as const)('%s uses %s and scales to at most %s×', (variant, size, scale) => {
    render(<Text variant={variant}>Sample</Text>);
    const node = screen.getByText('Sample');
    expect(node.props.className.split(' ')).toContain(size);
    expect(node.props.maxFontSizeMultiplier).toBe(scale);
  });

  it('title variants are headings for screen readers; the rest are not', () => {
    render(
      <>
        <Text variant="screenTitle">Tab</Text>
        <Text variant="title">Page</Text>
        <Text variant="subtitle">Section</Text>
        <Text>Body</Text>
      </>,
    );
    expect(screen.getByText('Tab').props.accessibilityRole).toBe('header');
    expect(screen.getByText('Page').props.accessibilityRole).toBe('header');
    expect(screen.getByText('Section').props.accessibilityRole).toBeUndefined();
    expect(screen.getByText('Body').props.accessibilityRole).toBeUndefined();
  });

  it('a caller can make a subtitle a heading, or lift the scale cap', () => {
    render(
      <Text variant="subtitle" accessibilityRole="header" maxFontSizeMultiplier={0}>
        Section
      </Text>,
    );
    expect(screen.getByText('Section').props).toMatchObject({ accessibilityRole: 'header', maxFontSizeMultiplier: 0 });
  });

  it("puts the caller's classes after the variant's, so they win", () => {
    render(<Text variant="title" className="text-base">Small title</Text>);
    expect(screen.getByText('Small title').props.className).toMatch(/text-title .*text-base/);
  });
});

it('screenTitle (a tab root\'s title) is the 32 / 40 size and a heading', () => {
  render(<Text variant="screenTitle" testID="t">Tonight</Text>);
  expect(screen.getByTestId('t').props.className).toContain('text-screen-title');
  expect(screen.getByTestId('t').props.accessibilityRole).toBe('header');
});
