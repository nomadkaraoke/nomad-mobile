import type { RecSort } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Tappable, Text } from '@nomad/ui';

import { SORTS } from '../../filtersStore';
import { FilterSheet, type SheetProps } from './FilterSheet';
import { SingleOptions } from './Options';

/** One choice: a tap applies it. `onTestVoice` set = no voice profile on the phone: "Fits my voice" becomes a link to the voice test. */
export function SortSheet({
  visible,
  value,
  onApply,
  onClose,
  onTestVoice,
}: SheetProps<RecSort> & { onTestVoice?: () => void }) {
  const t = useTranslations('discover.filter');
  const tf = useTranslations('fit');
  return (
    <FilterSheet name="sort" title={t('chipSort')} visible={visible} onClose={onClose}>
      <SingleOptions
        sheet="sort"
        options={SORTS.filter((s) => s !== 'fit' || !onTestVoice).map((s) => ({ id: s, value: s, label: t(`sort.${s}`) }))}
        selected={value}
        onSelect={onApply}
      />
      {onTestVoice ? (
        <Tappable testID="filter-sort-fit-cta" accessibilityRole="button" onPress={onTestVoice} className="min-h-11 justify-center">
          <Text className="text-primary">{tf('sortFitCta')}</Text>
        </Tappable>
      ) : null}
    </FilterSheet>
  );
}
