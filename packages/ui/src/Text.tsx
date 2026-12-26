import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

/**
 * The type scale (Phase 7): size / line height in pt. The four largest sizes are theme tokens in
 * apps/mobile/global.css (`--text-title` and friends); the rest are Tailwind's own, whose bundled line heights
 * already match. A caller's `className` comes last, so its classes still win.
 */
const VARIANTS = {
  /** 48 / 56: a single big readout (a live note, a count). */
  display: 'text-display font-bold text-text',
  /** 32 / 40: the title at the top of a tab. */
  screenTitle: 'text-screen-title font-bold text-text',
  /** 22 / 28: a page or sheet title. */
  title: 'text-title font-bold text-text',
  /** 18 / 24: a section heading. */
  subtitle: 'text-subtitle font-semibold text-text',
  /** 16 / 24 */
  body: 'text-base text-text',
  /** 16 / 24: a row's main line (a song title). */
  bodyStrong: 'text-base font-semibold text-text',
  /** 14 / 20: supporting text. */
  muted: 'text-sm text-muted',
  /** 14 / 20: text links and chip labels. */
  label: 'text-sm font-semibold text-text',
  /** 12 / 16: badges and metadata. */
  caption: 'text-xs font-semibold text-muted',
  /** 14 / 20 */
  error: 'text-sm text-danger',
} as const;

export type TextVariant = keyof typeof VARIANTS;

/**
 * How far the OS text size may scale each variant. Big type is capped sooner: at the largest accessibility sizes
 * it would otherwise fill the screen, while body text keeps growing to 200%.
 */
export const MAX_FONT_SCALE: Record<TextVariant, number> = {
  display: 1.3,
  screenTitle: 1.5,
  title: 1.8,
  subtitle: 2,
  body: 2,
  bodyStrong: 2,
  muted: 2,
  label: 2,
  caption: 1.6,
  error: 2,
};

/** Variants a screen reader lists as headings. */
const HEADINGS: ReadonlySet<TextVariant> = new Set(['screenTitle', 'title']);

export type TextProps = RNTextProps & { variant?: TextVariant; className?: string };
export type StartTextProps = RNTextProps & { className?: string };

const START = { textAlign: 'left' } as const;
const EXPLICIT_ALIGN = /(^|\s)text-(left|right|center|justify)(\s|$)/;

/**
 * React Native's Text aligned to the start of the line, with only the caller's classes. The default ("auto",
 * iOS natural alignment) left paragraphs left-aligned under forced RTL (ar, he); an explicit 'left' is
 * mirrored to the right by React Native when I18nManager.isRTL (checked on the simulator). An explicit
 * text-left/right/center/justify class keeps its own alignment.
 */
export function StartText({ className, style, ...rest }: StartTextProps) {
  const start = className && EXPLICIT_ALIGN.test(className) ? null : START;
  return <RNText className={className} style={start ? [start, style] : style} {...rest} />;
}

/**
 * Start-aligned text (see StartText) in one of the app's type variants. Title variants are headings for screen
 * readers, and every variant caps how far the OS text size scales it; both can be overridden by props.
 */
export function Text({ variant = 'body', className, ...rest }: TextProps) {
  return (
    <StartText
      className={`${VARIANTS[variant]} ${className ?? ''}`}
      accessibilityRole={HEADINGS.has(variant) ? 'header' : undefined}
      maxFontSizeMultiplier={MAX_FONT_SCALE[variant]}
      {...rest}
    />
  );
}
