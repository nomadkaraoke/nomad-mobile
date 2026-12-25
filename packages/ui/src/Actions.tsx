import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator } from 'react-native';

import { Tappable } from './Tappable';
import { Text } from './Text';
import { colors } from './tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

export type ActionTileProps = {
  testID: string;
  icon: IconName;
  /** A word or two under the icon ("Save", "Share"); translated by the caller. */
  label: string;
  /** The full phrase for screen readers when the label is clipped short ("Save to My songs"). */
  accessibilityLabel?: string;
  onPress: () => void;
  /** The action is already on (a saved song): the icon turns pink. Pass the filled icon and the "on" label too. */
  selected?: boolean;
  disabled?: boolean;
};

/**
 * One of a row of equal actions on a thing (save, add to a setlist, share): an icon over a short label. Put two
 * to four side by side in a `flex-row gap-2` container; each takes an equal share of the width.
 */
export function ActionTile({ testID, icon, label, accessibilityLabel, onPress, selected, disabled }: ActionTileProps) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled), selected: Boolean(selected) }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-16 flex-1 items-center justify-center gap-1 rounded-lg bg-surface-raised px-1 py-2 ${disabled ? 'opacity-50' : ''}`}
    >
      <Ionicons name={icon} size={22} color={selected ? colors.primary : colors.text} />
      <Text variant="caption" className="text-center text-text" numberOfLines={2}>
        {label}
      </Text>
    </Tappable>
  );
}

export type MenuRowProps = {
  testID: string;
  icon: IconName;
  label: string;
  onPress: () => void;
  /** `muted` for the action people rarely want, kept last ("Not for me"). */
  tone?: 'default' | 'muted';
  disabled?: boolean;
  /** A spinner in place of the icon while the action runs. */
  busy?: boolean;
};

/** One action in a menu sheet: an icon and a label on a full-width row. */
export function MenuRow({ testID, icon, label, onPress, tone = 'default', disabled, busy }: MenuRowProps) {
  const muted = tone === 'muted';
  const inactive = Boolean(disabled || busy);
  return (
    <Tappable
      testID={testID}
      feedback="fill"
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      onPress={onPress}
      className={`min-h-12 flex-row items-center gap-3 py-2 ${disabled ? 'opacity-50' : ''}`}
    >
      {busy ? (
        <ActivityIndicator testID={`${testID}-spinner`} color={colors.muted} />
      ) : (
        <Ionicons name={icon} size={20} color={muted ? colors.muted : colors.text} />
      )}
      <Text variant={muted ? 'muted' : 'body'} className={muted ? 'flex-1 text-base' : 'flex-1'}>
        {label}
      </Text>
    </Tappable>
  );
}
