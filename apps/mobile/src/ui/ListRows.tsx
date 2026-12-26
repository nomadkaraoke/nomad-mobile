import { Ionicons } from '@expo/vector-icons';
import { colors, Tappable, Text } from '@nomad/ui';
import { Children, type ReactNode } from 'react';
import { I18nManager, View } from 'react-native';

/**
 * A titled group of rows on a settings-style screen: a plain heading, then its rows in one bordered block with a
 * hairline between them. `testID` is on the block.
 */
export function ListSection({ title, testID, children }: { title?: string; testID?: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  if (rows.length === 0) return null;
  return (
    <View className="gap-2">
      {title ? (
        <Text accessibilityRole="header" variant="bodyStrong">
          {title}
        </Text>
      ) : null}
      <View testID={testID} className="overflow-hidden rounded-xl border border-border bg-card">
        {rows.map((row, i) => (
          <View key={i} className={i > 0 ? 'border-t border-border' : ''}>
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

export type ListRowProps = {
  testID: string;
  label: string;
  /** A second, muted line under the label. */
  hint?: string;
  /** The current value at the end of the row ("English"). */
  value?: string;
  /** With it the row is a button and shows a chevron; without it the row is plain text. */
  onPress?: () => void;
  /** `link` for a row that leaves the app (a web page, the mail app). */
  role?: 'button' | 'link';
  /** `danger` for a destructive row (Delete account): red label. */
  tone?: 'default' | 'danger';
  /** In place of the value and chevron (a switch). */
  trailing?: ReactNode;
};

/** One row of a ListSection: a label, an optional hint and value, and a chevron when it goes somewhere. */
export function ListRow({ testID, label, hint, value, onPress, role = 'button', tone = 'default', trailing }: ListRowProps) {
  const body = (
    <>
      <View className="flex-1 gap-0.5">
        <Text className={tone === 'danger' ? 'text-danger' : ''}>{label}</Text>
        {hint ? <Text variant="muted">{hint}</Text> : null}
      </View>
      {value ? (
        <Text testID={`${testID}-value`} variant="muted" numberOfLines={1} className="max-w-[55%] shrink">
          {value}
        </Text>
      ) : null}
      {trailing}
      {onPress && !trailing ? (
        <Ionicons
          name={role === 'link' ? 'open-outline' : I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'}
          size={18}
          color={colors.muted}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
    </>
  );
  const className = 'min-h-12 flex-row items-center gap-3 px-3 py-2.5';
  return onPress ? (
    <Tappable testID={testID} feedback="fill" accessibilityRole={role} onPress={onPress} className={className}>
      {body}
    </Tappable>
  ) : (
    <View testID={testID} className={className}>
      {body}
    </View>
  );
}
