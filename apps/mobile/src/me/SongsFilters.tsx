import type { LibraryQuery } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { Button, Chip, ChipRow, Sheet, Text, TextField } from '@nomad/ui';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { LibraryFilterPicker, useLibraryFilter } from '../find/library';

export const SORTS = ['most', 'recent', 'rated', 'az'] as const;
export const FEELS = ['great', 'ok', 'bad', 'unrated'] as const;
export const OFTENS = ['twice', 'once', 'unsung'] as const;
export const MOODS = ['happy', 'chill', 'sad', 'intense'] as const;

export type SongsFilter = {
  text: string;
  sort: (typeof SORTS)[number];
  feel: (typeof FEELS)[number][];
  often: (typeof OFTENS)[number] | null;
  moods: string[];
  vibes: string[];
  saved: boolean;
};
export const INITIAL_FILTER: SongsFilter = { text: '', sort: 'most', feel: [], often: null, moods: [], vibes: [], saved: false };

export const toQuery = (f: SongsFilter, library: NonNullable<LibraryQuery['library']>): LibraryQuery => ({
  text: f.text, sort: f.sort, feel: f.feel, often: f.often, moods: f.moods, vibes: f.vibes, library, savedOnly: f.saved,
});

/** How many filters are on, for the Filters button: everything but the search text and the sort. */
export const filterCount = (f: SongsFilter, library: NonNullable<LibraryQuery['library']>): number =>
  f.feel.length + (f.often ? 1 : 0) + f.moods.length + f.vibes.length + (f.saved ? 1 : 0) + (library !== 'any' ? 1 : 0);

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-2 py-2">
      <Text accessibilityRole="header" variant="bodyStrong">
        {title}
      </Text>
      <View className="flex-row flex-wrap gap-2">{children}</View>
    </View>
  );
}

export type SongsFiltersProps = {
  value: SongsFilter;
  onChange: (f: SongsFilter) => void;
  /** Limits the vibe chips to what the singer has used. */
  vibesInUse: string[];
  /** How many songs the current filters leave: the sheet's "Show N songs". */
  resultCount: number;
};

/**
 * The collection's controls, kept to two lines so the list starts near the top: the search field, then one row
 * with Sort (showing its value), Filters (with a count) and the two filters people use most, Saved and Great.
 * Every other filter is in the Filters sheet, in labelled sections, and applies as it is tapped.
 */
export function SongsFilters({ value: f, onChange, vibesInUse, resultCount }: SongsFiltersProps) {
  const t = useTranslations('me.songs');
  const tf = useTranslations('find');
  const tc = useTranslations('common');
  const td = useTranslations('discover');
  const tFeel = useTranslations('me.songs.feel');
  const tSort = useTranslations('me.songs.sort');
  const tOften = useTranslations('me.songs.often');
  const tMood = useTranslations('discover.filter.mood');
  const tVibe = useTranslations('tonight.survey.vibe');
  const library = useLibraryFilter((s) => s.filter);
  const setLibrary = useLibraryFilter((s) => s.set);
  const [sheet, setSheet] = useState<'sort' | 'filters' | null>(null);
  const set = (patch: Partial<SongsFilter>) => onChange({ ...f, ...patch });
  const count = filterCount(f, library);
  const clear = () => {
    onChange({ ...INITIAL_FILTER, text: f.text, sort: f.sort });
    setLibrary('any');
  };
  return (
    <View className="gap-2 px-4 pb-2 pt-3">
      <TextField
        testID="me-songs-search"
        variant="search"
        label={t('searchLabel')}
        placeholder={t('searchPlaceholder')}
        clearLabel={tf('clearSearch')}
        value={f.text}
        onChangeText={(text) => set({ text })}
        returnKeyType="search"
      />
      <ChipRow testID="me-songs-controls">
        <Chip testID="me-songs-sort" caret label={tSort(f.sort)} accessibilityLabel={t('sortChip', { value: tSort(f.sort) })} selected={false} onPress={() => setSheet('sort')} />
        <Chip
          testID="me-songs-filters"
          caret
          label={count > 0 ? t('filtersCount', { count }) : t('filters')}
          selected={count > 0}
          onPress={() => setSheet('filters')}
        />
        <Chip testID="me-songs-saved" label={t('saved')} selected={f.saved} onPress={() => set({ saved: !f.saved })} />
        <Chip testID="me-songs-feel-great" label={tFeel('great')} selected={f.feel.includes('great')} onPress={() => set({ feel: toggle(f.feel, 'great') })} />
      </ChipRow>

      <Sheet visible={sheet === 'sort'} onClose={() => setSheet(null)} testID="me-songs-sort-sheet" title={t('sortLabel')} closeLabel={tc('cancel')}>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('sortLabel')} className="flex-row flex-wrap gap-2 py-2">
          {SORTS.map((s) => (
            <Chip
              key={s}
              testID={`me-songs-sort-${s}`}
              label={tSort(s)}
              selected={f.sort === s}
              role="radio"
              onPress={() => {
                set({ sort: s });
                setSheet(null);
              }}
            />
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'filters'} onClose={() => setSheet(null)} testID="me-songs-filter-sheet" title={t('filters')} closeLabel={tc('cancel')}>
        <ScrollView className="shrink" keyboardShouldPersistTaps="handled">
          <Section title={t('feelLabel')}>
            {FEELS.map((x) => (
              // Great is also a quick chip on the screen under this sheet, so the sheet's one has its own testID.
              <Chip key={x} testID={x === 'great' ? 'me-songs-sheet-feel-great' : `me-songs-feel-${x}`} label={tFeel(x)} selected={f.feel.includes(x)} onPress={() => set({ feel: toggle(f.feel, x) })} />
            ))}
          </Section>
          <Section title={t('oftenLabel')}>
            {OFTENS.map((x) => (
              <Chip key={x} testID={`me-songs-often-${x}`} label={tOften(x)} selected={f.often === x} onPress={() => set({ often: f.often === x ? null : x })} />
            ))}
          </Section>
          <Section title={t('moodLabel')}>
            {MOODS.map((x) => (
              <Chip key={x} testID={`me-songs-mood-${x}`} label={tMood(x)} selected={f.moods.includes(x)} onPress={() => set({ moods: toggle(f.moods, x) })} />
            ))}
          </Section>
          {vibesInUse.length ? (
            <Section title={t('vibeLabel')}>
              {vibesInUse.map((v) => (
                <Chip key={v} testID={`me-songs-vibe-${v}`} label={isolate(tVibe(v))} selected={f.vibes.includes(v)} onPress={() => set({ vibes: toggle(f.vibes, v) })} />
              ))}
            </Section>
          ) : null}
          <View className="gap-2 py-2">
            <Text accessibilityRole="header" variant="bodyStrong">
              {td('libraryLabel')}
            </Text>
            <LibraryFilterPicker />
          </View>
        </ScrollView>
        <View className="flex-row gap-3 pt-3">
          <View className="flex-1">
            <Button testID="me-songs-filters-clear" label={t('clearFilters')} variant="secondary" disabled={count === 0} onPress={clear} />
          </View>
          <View className="flex-1">
            <Button testID="me-songs-filters-show" label={t('showSongs', { count: resultCount })} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
