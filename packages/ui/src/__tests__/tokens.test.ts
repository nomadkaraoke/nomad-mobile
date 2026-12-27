import { readFileSync } from 'fs';
import { join } from 'path';

import { colors } from '../tokens';

// WCAG 2.x relative luminance and contrast ratio.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const blend = (fg: string, alpha: number, bg: string) =>
  '#' +
  [1, 3, 5]
    .map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * alpha + parseInt(bg.slice(i, i + 2), 16) * (1 - alpha)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('');
const tint = (colour: string, alpha: number) => blend(colour, alpha, colors.card);

const AA_TEXT = 4.5;
const AA_BOUNDARY = 3;

describe('WCAG AA contrast', () => {
  it.each([
    ['text on bg', colors.text, colors.bg, 15.22],
    ['text on card', colors.text, colors.card, 13.82],
    ['text on surface-raised', colors.text, colors.surfaceRaised, 10.78],
    ['muted on bg', colors.muted, colors.bg, 7.6],
    ['muted on card', colors.muted, colors.card, 6.9],
    ['muted on surface-raised', colors.muted, colors.surfaceRaised, 5.38],
    ['muted on a primary/15 tint', colors.muted, tint(colors.primary, 0.15), 5.36],
    ['muted on a gold/15 tint', colors.muted, tint(colors.gold, 0.15), 4.68],
    ['muted on a success/15 tint', colors.muted, tint(colors.success, 0.15), 5.35],
    ['primary on bg', colors.primary, colors.bg, 8.13],
    ['primary on card', colors.primary, colors.card, 7.38],
    ['primary on surface-raised', colors.primary, colors.surfaceRaised, 5.76],
    ['primary-fg on primary', colors.primaryFg, colors.primary, 8.13],
    ['primary-fg on danger', colors.primaryFg, colors.danger, 6.93],
    ['gold on card', colors.gold, colors.card, 13.28],
    ['gold on a gold/15 tint', colors.gold, tint(colors.gold, 0.15), 9.01],
    ['orange on card', colors.orange, colors.card, 7.69],
    ['success on card', colors.success, colors.card, 7.64],
    ['success on a success/15 tint', colors.success, tint(colors.success, 0.15), 5.93],
    ['danger on bg', colors.danger, colors.bg, 6.93],
    ['danger on card', colors.danger, colors.card, 6.29],
    ['danger on a danger/15 tint', colors.danger, tint(colors.danger, 0.15), 5.03],
    ['purple on bg', colors.purple, colors.bg, 7.05],
    ['purple on card', colors.purple, colors.card, 6.4],
    ['purple on a purple/20 tint', colors.purple, tint(colors.purple, 0.2), 4.59],
  ])('%s is at least 4.5:1', (_pair, fg, bg, ratio) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(fg, bg)).toBeCloseTo(ratio, 1);
  });

  it.each([
    ['border-strong on bg', colors.borderStrong, colors.bg, 3.6],
    ['border-strong on card', colors.borderStrong, colors.card, 3.27],
  ])('%s is at least 3:1 (a control edge: text field, code box, chip)', (_pair, fg, bg, ratio) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(AA_BOUNDARY);
    expect(contrast(fg, bg)).toBeCloseTo(ratio, 1);
  });

  it('the hairline `border` is below 3:1 everywhere, so it is never the edge of a control', () => {
    for (const bg of [colors.bg, colors.card, colors.surfaceRaised]) expect(contrast(colors.border, bg)).toBeLessThan(AA_BOUNDARY);
  });
});

describe('control edges at rest use border-strong', () => {
  // Chips and code boxes are `card` filled and sit on `bg`: the edge must reach 3:1 against both.
  const src = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');
  const borderClasses = (file: string) => [...src(file).matchAll(/\bborder-(border-strong|border|primary|danger)\b/g)].map((m) => m[0]);

  it.each(['Chip.tsx', 'CodeField.tsx', 'TextField.tsx'])('%s never draws its edge with the hairline token', (file) => {
    expect(borderClasses(file)).toContain('border-border-strong');
    expect(borderClasses(file)).not.toContain('border-border');
  });

  it('surface-raised separates from the card under it more than the card does from the page', () => {
    expect(contrast(colors.surfaceRaised, colors.card)).toBeGreaterThan(contrast(colors.card, colors.bg));
  });
});

it('the type scale tokens give each large Text variant its size and line height', () => {
  const css = readFileSync(join(__dirname, '../../../../apps/mobile/global.css'), 'utf8');
  const px = (name: string) => Number(new RegExp(`--text-${name}:\\s*([\\d.]+)rem`).exec(css)![1]) * 16;
  const line = (name: string) => {
    const [, a, b] = new RegExp(`--text-${name}--line-height:\\s*calc\\((\\d+) / (\\d+)\\)`).exec(css)!;
    return { line: Number(a), size: Number(b) };
  };
  expect([px('display'), line('display')]).toEqual([48, { line: 56, size: 48 }]);
  expect([px('screen-title'), line('screen-title')]).toEqual([32, { line: 40, size: 32 }]);
  expect([px('title'), line('title')]).toEqual([22, { line: 28, size: 22 }]);
  expect([px('subtitle'), line('subtitle')]).toEqual([18, { line: 24, size: 18 }]);
});

it('matches the Uniwind @theme in apps/mobile/global.css colour for colour', () => {
  const css = readFileSync(join(__dirname, '../../../../apps/mobile/global.css'), 'utf8');
  const theme = css.slice(css.indexOf('@theme'));
  const fromCss: Record<string, string> = {};
  for (const [, name, value] of theme.matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    fromCss[name!.replace(/-([a-z])/g, (_m: string, c: string) => c.toUpperCase())] = value!.toLowerCase();
  }
  const fromTokens = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, v.toLowerCase()]));
  expect(fromCss).toEqual(fromTokens);
});
