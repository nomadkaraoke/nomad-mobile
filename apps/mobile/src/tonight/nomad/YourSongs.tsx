import type { Song } from '@nomad/api-kjbox';
import { useTranslations } from '@nomad/i18n';
import { Button, Text } from '@nomad/ui';
import { View } from 'react-native';

import { NightConsentCard } from '../manage/NightConsentCard';
import { reorderable } from '../manage/ReorderList';
import { SongRow, type SongRowActions } from './SongRow';
import { songKey } from './model';

export type YourSongsProps = SongRowActions & {
  /** `me.songs`: already in queue order from the box (on stage, position, approved, pending, rejected/removed; A.49). */
  songs: Song[];
  /** Someone is singing now: place 2 then reads "You're next, right after this song", as on the status tile. */
  someoneOnStage?: boolean;
  readOnly?: boolean;
  onDismiss?: (song: Song) => void;
  /** The row the hero above already speaks for (its status line is dropped), by `songKey`. */
  heroKey?: string | null;
  /** E6: enter reorder mode (shown with two or more songs). */
  onReorder?: () => void;
};

/**
 * Your songs (spec §4.1): own, friend, host- and partner-added rows in the box's queue order. "Request a song" is
 * the night screen's pinned button, not a row here.
 */
export function YourSongs({ songs, readOnly, onDismiss, heroKey, onReorder, someoneOnStage, ...actions }: YourSongsProps) {
  const t = useTranslations('tonight.night');
  return (
    <View testID="tonight-your-songs" className="gap-2">
      <Text variant="subtitle">{t('songs.title')}</Text>
      {songs.length === 0 ? (
        <Text testID="tonight-songs-empty" variant="muted">
          {t('songs.empty')}
        </Text>
      ) : (
        songs.map((s) => (
          <SongRow
            key={songKey(s)}
            song={s}
            readOnly={readOnly}
            onDismiss={onDismiss}
            someoneOnStage={someoneOnStage}
            hideStatus={heroKey === songKey(s)}
            {...actions}
          />
        ))
      )}
      {/* Photo consent is asked here, once a song of the singer's own is in (it was on the confirm step). */}
      <NightConsentCard songs={songs} />
      {/* Only when two songs can actually move (UX review: a make-it still being made can't, and the button led to
          "You need at least two songs"). */}
      {!readOnly && reorderable(songs).length > 1 ? (
        <Button testID="tonight-reorder" variant="secondary" label={t('songs.reorder')} onPress={() => onReorder?.()} />
      ) : null}
    </View>
  );
}
