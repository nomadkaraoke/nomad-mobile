import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FooterScreen, revealOffset, type ContentSpan } from '../FooterScreen';

describe('revealOffset', () => {
  const scroll = { offset: 0, viewport: 300, content: 900 };

  it('stays put when the span is already in view', () => {
    expect(revealOffset({ y: 100, height: 80 }, scroll)).toBe(0);
    expect(revealOffset({ y: 420, height: 80 }, { ...scroll, offset: 300 })).toBe(300);
  });

  it('scrolls down just far enough to show a span below the viewport, with a margin', () => {
    expect(revealOffset({ y: 500, height: 80 }, scroll)).toBe(500 + 80 + 16 - 300);
  });

  it('scrolls up to a span above the viewport', () => {
    expect(revealOffset({ y: 100, height: 80 }, { ...scroll, offset: 400 })).toBe(84);
  });

  it('never scrolls past either end of the content', () => {
    expect(revealOffset({ y: 820, height: 80 }, scroll)).toBe(600);
    expect(revealOffset({ y: 4, height: 80 }, { ...scroll, offset: 50 })).toBe(0);
    // Content shorter than the viewport cannot scroll at all.
    expect(revealOffset({ y: 100, height: 80 }, { offset: 0, viewport: 300, content: 200 })).toBe(0);
  });

  it('shows the top of a span taller than the viewport', () => {
    expect(revealOffset({ y: 400, height: 500 }, scroll)).toBe(384);
  });
});

describe('FooterScreen keepVisible', () => {
  let scrollTo: jest.SpyInstance;
  beforeEach(() => {
    scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
  });
  afterEach(() => scrollTo.mockRestore());

  const screenWith = (keepVisible: ContentSpan | null) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 300, height: 600 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <FooterScreen testID="s" footer={<View />} keepVisible={keepVisible}>
        <View />
      </FooterScreen>
    </SafeAreaProvider>
  );
  const layout = (viewport: number, content = 900) => {
    const scroll = screen.getByTestId('s-scroll');
    fireEvent(scroll, 'contentSizeChange', 300, content);
    fireEvent(scroll, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: viewport } } });
  };

  it('does not scroll while nothing is to be kept in view', () => {
    render(screenWith(null));
    layout(500);
    layout(200);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls to the span when it is set, and again when the keyboard shrinks the scroll area', () => {
    const view = render(screenWith(null));
    layout(500);
    // The field at the end of the content gains focus: it is below the fold.
    view.rerender(screenWith({ y: 600, height: 80 }));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 600 + 80 + 16 - 500, animated: true });
    // The keyboard and the footer riding on it take 300 pt from the scroll area: counted once, from its real height.
    act(() => layout(200));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 600 + 80 + 16 - 200, animated: true });
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('leaves a span that is already in view alone', () => {
    render(screenWith({ y: 100, height: 80 }));
    layout(500);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
