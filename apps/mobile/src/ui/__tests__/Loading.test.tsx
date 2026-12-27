import { IntlProvider } from '@nomad/i18n';
import { render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { Loading } from '../Loading';

const show = (ui: ReactElement) => render(<IntlProvider locale="en">{ui}</IntlProvider>);

it('says "Loading…" in words, to sighted people and to screen readers', () => {
  show(<Loading testID="x-loading" />);
  expect(screen.getByTestId('x-loading-label')).toHaveTextContent('Loading…');
  expect(screen.getByTestId('x-loading').props.accessibilityLabel).toBe('Loading…');
  expect(screen.getByTestId('x-loading').props.accessibilityState).toEqual({ busy: true });
});

it('says "Searching…" for a search, or the caller\'s own sentence', () => {
  const { unmount } = show(<Loading testID="x" searching />);
  expect(screen.getByTestId('x-label')).toHaveTextContent('Searching…');
  unmount();
  show(<Loading testID="x" label="Loading the preview…" />);
  expect(screen.getByTestId('x-label')).toHaveTextContent('Loading the preview…');
});
