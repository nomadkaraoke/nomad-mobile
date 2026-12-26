import type { RecFilters } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';

import { FilterSheet, type SheetProps } from './FilterSheet';
import { SingleOptions } from './Options';

type Energy = RecFilters['energy'];

/** One choice: a tap applies it. */
export function EnergySheet({ visible, value, onApply, onClose }: SheetProps<Energy>) {
  const t = useTranslations('discover.filter');
  const options: { id: string; value: Energy; label: string }[] = [
    { id: 'any', value: null, label: t('energy.any') },
    { id: 'low', value: 'low', label: t('energy.low') },
    { id: 'mid', value: 'mid', label: t('energy.mid') },
    { id: 'high', value: 'high', label: t('energy.high') },
  ];
  return (
    <FilterSheet name="energy" title={t('chipEnergy')} visible={visible} onClose={onClose}>
      <SingleOptions sheet="energy" options={options} selected={value} onSelect={onApply} />
    </FilterSheet>
  );
}
