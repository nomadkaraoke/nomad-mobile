import { colors } from '@nomad/ui';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardHeight } from './useKeyboardHeight';

/**
 * A pushed screen (under a native header) whose content scrolls while `footer` stays pinned at the bottom: above
 * the home indicator or gesture bar, and riding on the keyboard while a field is being typed in. For screens whose
 * main action must stay in reach (the pick screen's Make it, credits' Buy). Without a footer it is a plain
 * scrolling screen.
 */
export function FooterScreen({ testID, children, footer }: { testID: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return (
    <SafeAreaView testID={testID} style={{ flex: 1, backgroundColor: colors.bg }} edges={['left', 'right']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={footer ? undefined : { paddingBottom: 16 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer ? (
        <View
          testID={`${testID}-footer`}
          className="gap-2 border-t border-border bg-bg px-4 pt-3"
          style={{ paddingBottom: keyboard > 0 ? keyboard + 12 : Math.max(insets.bottom, 12) }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
