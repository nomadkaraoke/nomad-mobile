import { Ionicons } from '@expo/vector-icons';
import { LIBRARY_FILTERS, type LibraryFilter } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { colors, Sheet, Tappable, Text } from '@nomad/ui';
import { View } from 'react-native';

import { LIBRARY_LABEL_KEY } from '../../../find/library';

/** The venue library, one row each; a tap applies it and closes the sheet. KaraFun says which catalogue it means. */
export function LibrarySheet({
  visible,
  value,
  onSelect,
  onClose,
}: {
  visible: boolean;
  value: LibraryFilter;
  onSelect: (next: LibraryFilter) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  return (
    <Sheet visible={visible} onClose={onClose} testID="filter-sheet-library" title={t('discover.libraryLabel')} closeLabel={t('common.cancel')}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('discover.libraryLabel')} className="py-1">
        {LIBRARY_FILTERS.map((option) => {
          const selected = option === value;
          return (
            <Tappable
              key={option}
              testID={`library-filter-${option}`}
              feedback="fill"
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected }}
              onPress={() => onSelect(option)}
              className="min-h-12 flex-row items-center gap-3 py-2"
            >
              <View className="flex-1">
                <Text variant={selected ? 'bodyStrong' : 'body'}>{t(LIBRARY_LABEL_KEY[option])}</Text>
                {option === 'karafun' ? (
                  <Text variant="muted" testID="library-filter-info">
                    {t('discover.libraryInfo')}
                  </Text>
                ) : null}
              </View>
              {selected ? <Ionicons name="checkmark" size={20} color={colors.primary} accessibilityElementsHidden importantForAccessibility="no" /> : null}
            </Tappable>
          );
        })}
      </View>
    </Sheet>
  );
}
