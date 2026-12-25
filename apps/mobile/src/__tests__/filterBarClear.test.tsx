// FilterBar's clear chip (Phase 7 P3 review): while the picks' filters are off screen it clears only the library.
import { DEFAULT_REC_FILTERS } from '@nomad/core';
import { IntlProvider } from '@nomad/i18n';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { FilterBar } from '../discover/components/FilterBar';

function show(picks: boolean) {
  const onClearAll = jest.fn();
  const onLibrary = jest.fn();
  render(
    <IntlProvider locale="en">
      <FilterBar
        filters={{ ...DEFAULT_REC_FILTERS, sort: 'az' }}
        onChange={jest.fn()}
        library="karafun"
        onLibrary={onLibrary}
        picks={picks}
        onClearAll={onClearAll}
      />
    </IntlProvider>,
  );
  return { onClearAll, onLibrary };
}

it('clears everything when the picks filters are showing', () => {
  const { onClearAll, onLibrary } = show(true);
  fireEvent.press(screen.getByTestId('filter-clear-all'));
  expect(onClearAll).toHaveBeenCalledTimes(1);
  expect(onLibrary).not.toHaveBeenCalled();
});

it('clears only the library while searching, keeping the hidden picks filters', () => {
  const { onClearAll, onLibrary } = show(false);
  fireEvent.press(screen.getByTestId('filter-clear-all'));
  expect(onLibrary).toHaveBeenCalledWith('any');
  expect(onClearAll).not.toHaveBeenCalled();
});
