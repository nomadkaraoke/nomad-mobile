import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { ArtTile } from './ArtTile';
import { Tappable } from './Tappable';
import { Text } from './Text';
import { colors } from './tokens';

/**
 * One fact on a row's meta line. `fit` (green) is only for how a song fits the singer's voice, `caution` (gold) for
 * a fit that is a stretch; everything else, libraries included, is `neutral`.
 */
export type SongRowMeta = { label: string; tone?: 'neutral' | 'fit' | 'caution'; testID?: string };

export type SongRowMenu = { testID: string; accessibilityLabel: string; onPress: () => void };

export type SongRowProps = {
  testID: string;
  title: string;
  artist: string;
  /** The first two are shown, on one line. Put what matters most first. */
  meta?: readonly SongRowMeta[];
  /**
   * Read in place of the row's visible text. Callers pass everything known about the song here, including facts
   * the row has no room to show.
   */
  accessibilityLabel?: string;
  /** Opens the song. Without it the row is plain text (a list being reordered). */
  onPress?: () => void;
  /** Usually opens the same menu as the menu button. */
  onLongPress?: () => void;
  /** A position before the artwork (setlists, charts), shown as given. */
  index?: number;
  /** Generated artwork before the text. On by default. */
  art?: boolean;
  /** After the text, before the menu button: a status ("3×", a saved mark). Translated by the caller. */
  trailing?: ReactNode;
  /** Controls of the row's own, after the text and outside its pressable (move up / down while reordering). */
  actions?: ReactNode;
  /** A menu button at the end of the row. */
  menu?: SongRowMenu;
  /** One action under the row's text, inside the row (a setlist's "Request tonight"). */
  footer?: ReactNode;
};

export const SONG_ROW_ART = 48;
export const SONG_ROW_MAX_META = 2;

const TONE = { neutral: 'text-muted', fit: 'text-success', caution: 'text-gold' } as const;

/**
 * The app's song row: artwork, title, artist and one line of at most two facts, with room for a trailing status
 * and a menu button. The same row for picks, search results and a singer's own songs.
 */
export function SongRow({ testID, title, artist, meta = [], accessibilityLabel, onPress, onLongPress, index, art = true, trailing, actions, menu, footer }: SongRowProps) {
  const shown = meta.slice(0, SONG_ROW_MAX_META);
  const body = (
    <>
      {index !== undefined ? (
        <Text testID={`${testID}-index`} variant="muted" className="min-w-6 text-center">
          {index}
        </Text>
      ) : null}
      {art ? <ArtTile testID={`${testID}-art`} title={title} size={SONG_ROW_ART} /> : null}
      <View className="flex-1">
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="muted" numberOfLines={1}>
          {artist}
        </Text>
        {shown.length > 0 ? (
          <View className="flex-row flex-wrap items-center gap-x-1.5">
            {shown.map((m, i) => (
              // The dot trails its item, so a second item that wraps starts its line clean.
              <View key={i} className="flex-row items-center gap-x-1.5">
                <Text testID={m.testID} variant="caption" className={TONE[m.tone ?? 'neutral']}>
                  {m.label}
                </Text>
                {i < shown.length - 1 ? (
                  <Text variant="caption" accessibilityElementsHidden importantForAccessibility="no">
                    {'\u00B7'}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </View>
      {trailing}
    </>
  );
  const rowClass = 'min-h-14 flex-1 flex-row items-center gap-3 py-2';
  return (
    <View className="border-b border-border">
      <View className="flex-row items-center">
        {onPress ? (
          <Tappable
            testID={testID}
            feedback="fill"
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPress={onPress}
            onLongPress={onLongPress}
            className={rowClass}
          >
            {body}
          </Tappable>
        ) : (
          <View testID={testID} accessible accessibilityLabel={accessibilityLabel} className={rowClass}>
            {body}
          </View>
        )}
        {actions}
        {menu ? (
          <Tappable
            testID={menu.testID}
            accessibilityRole="button"
            accessibilityLabel={menu.accessibilityLabel}
            onPress={menu.onPress}
            hitSlop={4}
            className="h-11 w-11 items-center justify-center"
          >
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
          </Tappable>
        ) : null}
      </View>
      {footer ? <View className="flex-row pb-2">{footer}</View> : null}
    </View>
  );
}
