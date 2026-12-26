import { useContext, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaView } from 'react-native-safe-area-context';

import { colors } from './tokens';

export type ScreenProps = {
  children: ReactNode;
  testID: string;
  scroll?: boolean;
  /**
   * The screen sits under a native stack header, which already clears the status bar: no top safe-area inset
   * (otherwise the content starts a status bar's height below the header).
   */
  underHeader?: boolean;
  /**
   * A scrolling screen with nothing under it (a pushed screen or a sheet, not a tab): its last content clears the
   * home indicator or Android's gesture bar. Defaults to `underHeader`. Tab roots leave it off: the tab bar is
   * already there.
   */
  bottomInset?: boolean;
};

/** The scroll content's own padding (p-4), which the bottom inset is added to. */
const CONTENT_PADDING = 16;

export function Screen({ children, testID, scroll, underHeader, bottomInset = underHeader }: ScreenProps) {
  // The context, not useSafeAreaInsets(): outside a SafeAreaProvider (tests) this is 0 instead of a throw.
  const insets = useContext(SafeAreaInsetsContext);
  const bottom = bottomInset ? (insets?.bottom ?? 0) : 0;
  return (
    <SafeAreaView
      testID={testID}
      style={{ flex: 1, backgroundColor: colors.bg }}
      edges={underHeader ? ['left', 'right'] : ['top', 'left', 'right']}
    >
      {scroll ? (
        <ScrollView
          contentContainerClassName="gap-4 p-4"
          contentContainerStyle={bottom > 0 ? { paddingBottom: CONTENT_PADDING + bottom } : undefined}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View className="flex-1 gap-4 p-4">{children}</View>
      )}
    </SafeAreaView>
  );
}
