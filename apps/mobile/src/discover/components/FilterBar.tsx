import { Ionicons } from '@expo/vector-icons';
import { DECADES, DEFAULT_REC_FILTERS, GENRE_IDS, type LibraryFilter, type RecFilters } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Chip, ChipRow, colors, Tappable } from '@nomad/ui';
import { router, type Href } from 'expo-router';
import { useState } from 'react';

import { LIBRARY_LABEL_KEY } from '../../find/library';
import { useVoiceStore } from '../../voice/voiceStore';
import { MOODS } from '../filtersStore';

import { DecadeSheet } from './sheets/DecadeSheet';
import { EnergySheet } from './sheets/EnergySheet';
import { GenreSheet } from './sheets/GenreSheet';
import { LibrarySheet } from './sheets/LibrarySheet';
import { MoodSheet } from './sheets/MoodSheet';
import { MoreSheet } from './sheets/MoreSheet';
import { SortSheet } from './sheets/SortSheet';

/** The Singable chip's cue that it opens the voice test first (a non-word glyph: the label and hint carry the meaning). */
const CTA_GLYPH = '+';

type SheetName = 'library' | 'sort' | 'genre' | 'decade' | 'mood' | 'energy' | 'more';

const MORE_KEYS = ['popularity', 'leadGender', 'duration', 'classic', 'explicit', 'hasKaraoke'] as const;

/** decide's genre ids to their message keys (`classic-rock` is `classicRock`). */
const genreKey = (id: string) => id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

/** The chosen values in the order the sheet lists them, so "Pop +2" always names the same one. */
const inOrder = <T extends string>(chosen: readonly T[], all: readonly T[]): T[] => all.filter((v) => chosen.includes(v));

export type FilterBarProps = {
  filters: RecFilters;
  onChange: (patch: Partial<RecFilters>) => void;
  library: LibraryFilter;
  onLibrary: (next: LibraryFilter) => void;
  /**
   * Whether the picks' own filters apply right now (signed in, looking at picks). Without them the row is the venue
   * library alone, which also narrows search.
   */
  picks: boolean;
  /** Everything back to its default: the picks' filters, the sort and the library. */
  onClearAll: () => void;
};

/**
 * Discover's one row of filter chips: Library, Singable, Sort, Genre, Decade, Mood, Energy, More. A chip that is on
 * says its value ("1980s", "Pop +2"), and a leading ✕ chip clears them all. Each chip opens its sheet.
 */
export function FilterBar({ filters, onChange, library, onLibrary, picks, onClearAll }: FilterBarProps) {
  const t = useTranslations('discover.filter');
  const tAll = useTranslations();
  const tf = useTranslations('fit');
  const hasVoice = useVoiceStore((s) => s.profile !== null);
  const [open, setOpen] = useState<SheetName | null>(null);
  const close = () => setOpen(null);
  const testVoice = () => {
    close();
    router.push('/discover/voice' as Href);
  };
  const apply = (patch: Partial<RecFilters>) => {
    onChange(patch);
    close();
  };
  /** "Pop", or "Pop +2" when more are on; null when none is. */
  const valueOf = (labels: string[]) =>
    labels.length === 0 ? null : labels.length === 1 ? labels[0]! : t('chipValueMore', { value: labels[0]!, count: labels.length - 1 });
  const moreCount = MORE_KEYS.filter((k) => filters[k] !== DEFAULT_REC_FILTERS[k]).length;
  const chips: { name: SheetName; label: string; value: string | null }[] = [
    { name: 'sort', label: t('chipSort'), value: filters.sort === DEFAULT_REC_FILTERS.sort ? null : t(`sort.${filters.sort}`) },
    { name: 'genre', label: t('chipGenre'), value: valueOf(inOrder(filters.genre, GENRE_IDS).map((g) => t(`genre.${genreKey(g)}`))) },
    { name: 'decade', label: t('chipDecade'), value: valueOf(inOrder(filters.decade, DECADES).map((d) => t(`decade.d${d}`))) },
    { name: 'mood', label: t('chipMood'), value: valueOf(inOrder(filters.mood, MOODS).map((m) => t(`mood.${m}`))) },
    { name: 'energy', label: t('chipEnergy'), value: filters.energy ? t(`energy.${filters.energy}`) : null },
    { name: 'more', label: t('chipMore'), value: moreCount > 0 ? t('chipCount', { label: t('chipMore'), count: moreCount }) : null },
  ];
  const libraryOn = library !== 'any';
  const anyOn = libraryOn || (picks && (filters.singable || chips.some((c) => c.value !== null)));
  return (
    <>
      <ChipRow testID="filter-bar">
        {anyOn ? (
          <Tappable
            testID="filter-clear-all"
            accessibilityRole="button"
            accessibilityLabel={tAll('discover.picksClear')}
            onPress={picks ? onClearAll : () => onLibrary('any')}
            className="h-11 w-11 items-center justify-center rounded-full border border-border bg-card"
          >
            <Ionicons name="close" size={18} color={colors.text} />
          </Tappable>
        ) : null}
        <Chip
          testID="library-filter"
          label={t('chipLibrary', { value: tAll(LIBRARY_LABEL_KEY[library]) })}
          selected={libraryOn}
          caret
          onPress={() => setOpen('library')}
        />
        {/* Singable: a toggle; without a voice profile on the phone it opens the voice test instead. */}
        {!picks ? null : hasVoice ? (
          <Chip
            testID="filter-chip-singable"
            label={tf('singable')}
            selected={filters.singable}
            onPress={() => onChange({ singable: !filters.singable })}
          />
        ) : (
          <Chip
            testID="filter-chip-singable-cta"
            label={tf('singable')}
            leading={CTA_GLYPH}
            accessibilityLabel={tf('singableCtaLabel')}
            accessibilityHint={tf('singableCtaHint')}
            selected={false}
            onPress={testVoice}
          />
        )}
        {picks
          ? chips.map((c) => (
              <Chip
                key={c.name}
                testID={`filter-chip-${c.name}`}
                label={c.value ?? c.label}
                // The value alone ("1980s") doesn't say which filter it is.
                accessibilityLabel={c.value && c.name !== 'more' ? t('chipLabelValue', { label: c.label, value: c.value }) : undefined}
                selected={c.value !== null}
                caret
                onPress={() => setOpen(c.name)}
              />
            ))
          : null}
      </ChipRow>
      <LibrarySheet
        visible={open === 'library'}
        value={library}
        onClose={close}
        onSelect={(next) => {
          onLibrary(next);
          close();
        }}
      />
      <SortSheet
        visible={open === 'sort'}
        value={filters.sort}
        onClose={close}
        onApply={(sort) => apply({ sort })}
        onTestVoice={hasVoice ? undefined : testVoice}
      />
      <GenreSheet visible={open === 'genre'} value={filters.genre} onClose={close} onApply={(genre) => apply({ genre })} />
      <DecadeSheet visible={open === 'decade'} value={filters.decade} onClose={close} onApply={(decade) => apply({ decade })} />
      <MoodSheet visible={open === 'mood'} value={filters.mood} onClose={close} onApply={(mood) => apply({ mood })} />
      <EnergySheet visible={open === 'energy'} value={filters.energy} onClose={close} onApply={(energy) => apply({ energy })} />
      <MoreSheet visible={open === 'more'} value={filters} onClose={close} onApply={apply} />
    </>
  );
}
