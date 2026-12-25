import { Ionicons } from '@expo/vector-icons';
import { I18nManager } from 'react-native';

import { colors } from './tokens';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Where an icon's colour comes from: always a token, never a one-off hex. */
const TONES = {
  text: colors.text,
  muted: colors.muted,
  primary: colors.primary,
  primaryFg: colors.primaryFg,
  success: colors.success,
  gold: colors.gold,
  danger: colors.danger,
} as const;

export type IconTone = keyof typeof TONES;

/** 16 beside caption and label text, 20 beside body text, 24 standing alone. */
export type IconSize = 16 | 20 | 24;

export type IconProps = {
  name: IconName;
  size?: IconSize;
  tone?: IconTone;
  /** For icons that point along the reading direction (chevron-forward, arrow-forward): flipped in Arabic and Hebrew. */
  mirrorInRTL?: boolean;
  testID?: string;
};

const MIRRORED = { transform: [{ scaleX: -1 }] } as const;

/**
 * An Ionicons pictogram beside text that already says what it means, so it is hidden from screen readers. Use it
 * in place of an emoji or a text glyph (✓, ▶, →) in a label; put the words in the label, not in the icon.
 */
export function Icon({ name, size = 20, tone = 'text', mirrorInRTL, testID }: IconProps) {
  return (
    <Ionicons
      testID={testID}
      name={name}
      size={size}
      color={TONES[tone]}
      style={mirrorInRTL && I18nManager.isRTL ? MIRRORED : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
