import { colors } from '@nomad/ui';
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardHeight } from './useKeyboardHeight';

/** A stretch of the scrolling content, from the top of the content (an `onLayout` of a direct child). */
export type ContentSpan = { y: number; height: number };

/** Room left between a revealed span and the edge of the scroll area. */
const REVEAL_MARGIN = 16;

/**
 * The scroll offset that shows `span` with the least movement: unchanged when it is already in view, and its top
 * wins when it is taller than the viewport. `viewport` is the scroll area's real height, which the pinned footer
 * (and the keyboard under it) has already shrunk, so the keyboard is never counted here again.
 */
export function revealOffset(span: ContentSpan, scroll: { offset: number; viewport: number; content: number }): number {
  let target = scroll.offset;
  const bottom = span.y + span.height + REVEAL_MARGIN;
  if (bottom > target + scroll.viewport) target = bottom - scroll.viewport;
  if (span.y - REVEAL_MARGIN < target) target = span.y - REVEAL_MARGIN;
  return Math.max(0, Math.min(target, scroll.content - scroll.viewport));
}

/**
 * A pushed screen (under a native header) whose content scrolls while `footer` stays pinned at the bottom: above
 * the home indicator or gesture bar, and riding on the keyboard while a field is being typed in. For screens whose
 * main action must stay in reach (the pick screen's Make it, credits' Buy). Without a footer it is a plain
 * scrolling screen.
 *
 * `keepVisible` is a span of the content to keep in view (a field being typed in): the screen scrolls to it when
 * it is set or moves, and again whenever the scroll area changes size (the keyboard and footer rising under it).
 */
export function FooterScreen({
  testID,
  children,
  footer,
  keepVisible,
}: {
  testID: string;
  children: ReactNode;
  footer?: ReactNode;
  keepVisible?: ContentSpan | null;
}) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const scrollRef = useRef<ScrollView>(null);
  const scroll = useRef({ offset: 0, viewport: 0, content: 0 });
  const y = keepVisible?.y;
  const height = keepVisible?.height;
  const reveal = useCallback(() => {
    const s = scroll.current;
    if (y === undefined || height === undefined || s.viewport <= 0) return;
    const target = revealOffset({ y, height }, s);
    if (Math.abs(target - s.offset) < 1) return;
    s.offset = target;
    scrollRef.current?.scrollTo({ y: target, animated: true });
  }, [y, height]);
  useEffect(reveal, [reveal]);
  return (
    <SafeAreaView testID={testID} style={{ flex: 1, backgroundColor: colors.bg }} edges={['left', 'right']}>
      <ScrollView
        ref={scrollRef}
        testID={`${testID}-scroll`}
        style={{ flex: 1 }}
        contentContainerClassName="gap-4 p-4"
        contentContainerStyle={footer ? undefined : { paddingBottom: 16 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => {
          scroll.current.offset = e.nativeEvent.contentOffset.y;
        }}
        onLayout={(e) => {
          scroll.current.viewport = e.nativeEvent.layout.height;
          reveal();
        }}
        onContentSizeChange={(_, h) => {
          scroll.current.content = h;
          reveal();
        }}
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
