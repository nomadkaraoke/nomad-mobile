import { Ionicons } from '@expo/vector-icons';
import { BrandIcon, colors, Text, type BrandId, Tappable } from '@nomad/ui';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

export type ConnectCardProps = {
  testID: string;
  /** The service's logo in the leading slot. */
  brand?: BrandId;
  /** For a way in that isn't one service (a screenshot, a link): an outline icon in the leading slot. */
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Small logos after the name, for a row that takes more than one service (playlist links). */
  alsoBrands?: readonly BrandId[];
  title: string;
  detail: string;
  /** What a tap does ("Connect", "Add"), shown at the end of the row until the source has data. */
  actionLabel: string;
  /** Shown in place of the action once the source is connected or has imported data. */
  connectedLabel?: string | null;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  children?: ReactNode;
};

/**
 * One row of the Connect hub's list: icon, name, one line on what it gives and how long it takes, then the action
 * or a Connected status. `children` sit under the pressable part (secondary links, errors).
 */
export function ConnectCard({
  testID,
  brand,
  icon,
  alsoBrands,
  title,
  detail,
  actionLabel,
  connectedLabel,
  busy,
  disabled,
  onPress,
  children,
}: ConnectCardProps) {
  const inactive = Boolean(disabled || busy);
  const trailing = connectedLabel ?? actionLabel;
  return (
    <View className="border-b border-border py-2">
      <Tappable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${detail}, ${trailing}`}
        accessibilityState={{ disabled: inactive, busy: Boolean(busy) }}
        disabled={inactive}
        onPress={onPress}
        // A connected row that can't be pressed again is not dimmed: its status is the point.
        className={`min-h-14 flex-row items-center gap-3 ${disabled && !connectedLabel ? 'opacity-50' : ''}`}
      >
        <View className="w-7 items-center">
          {brand ? <BrandIcon brand={brand} size={28} /> : icon ? <Ionicons name={icon} size={24} color={colors.muted} /> : null}
        </View>
        <View className="flex-1 gap-0.5">
          <View className="flex-row items-center gap-2">
            <Text variant="bodyStrong" className="shrink">
              {title}
            </Text>
            {alsoBrands?.map((b) => <BrandIcon key={b} brand={b} size={16} />)}
          </View>
          <Text variant="muted">{detail}</Text>
        </View>
        {busy ? (
          <ActivityIndicator testID={`${testID}-busy`} />
        ) : connectedLabel ? (
          <View testID={`${testID}-connected`} className="flex-row items-center gap-1">
            <Ionicons name="checkmark" size={16} color={colors.muted} />
            <Text variant="muted">{connectedLabel}</Text>
          </View>
        ) : (
          <View testID={`${testID}-action`} className="rounded-full border border-border-strong px-3 py-1">
            <Text variant="label">{actionLabel}</Text>
          </View>
        )}
      </Tappable>
      {children}
    </View>
  );
}
