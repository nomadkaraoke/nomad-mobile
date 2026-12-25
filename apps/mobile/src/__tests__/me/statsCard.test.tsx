// Me's stats (Phase 7 P5): a 2 by 2 grid of numbers, then top artist and most sung as rows.
import type { MeSong, PendingLog } from '@nomad/core';
import { fireEvent, screen } from '@testing-library/react-native';

import { StatsCard } from '../../me/StatsCard';
import { renderTonight } from '../../test-utils/tonightFixtures';
import { li } from './helpers';

const items = [li('Muse', 'Starlight', { times_sung: 3 }), li('Adele', 'Hello', { times_sung: 1 })] as unknown as MeSong[];
const rec = (id: string, artist: string, title: string, date: string, venue: string): PendingLog =>
  ({ id, artist, title, song_key: `k_${title}`, state: 'sung', sung_at: `${date}T21:00:00Z`, night: { kind: 'other', venue_name: venue, date } }) as PendingLog;
const log = [rec('a', 'Muse', 'Starlight', '2020-03-01', 'The Rusty Mic'), rec('b', 'Muse', 'Starlight', '2020-03-08', 'Blue Note Bar'), rec('c', 'Adele', 'Hello', '2020-03-08', 'Blue Note Bar')];

it('all time: four numbers with their labels, each read as one phrase, then top artist and most sung rows', () => {
  renderTonight(<StatsCard items={items} log={log} />);
  fireEvent.press(screen.getByTestId('me-stats-all'));
  const cell = (id: string) => screen.getByTestId(id);
  expect(cell('me-stats-songs')).toHaveTextContent('2songs');
  expect(cell('me-stats-songs').props.accessibilityLabel).toBe('2 songs');
  expect(cell('me-stats-performances').props.accessibilityLabel).toBe('4 performances');
  expect(cell('me-stats-nights').props.accessibilityLabel).toBe('2 nights');
  expect(cell('me-stats-venues').props.accessibilityLabel).toBe('2 venues');
  expect(cell('me-stats-top-artist')).toHaveTextContent(/Top artist.*Muse/);
  expect(cell('me-stats-top-artist').props.accessibilityLabel).toMatch(/^Top artist: .*Muse/);
  expect(cell('me-stats-most-sung')).toHaveTextContent(/Most sung.*Starlight.*\(3×\)/);
});

it('a single count uses the singular label', () => {
  renderTonight(<StatsCard items={[items[1]!]} log={[log[2]!]} />);
  fireEvent.press(screen.getByTestId('me-stats-all'));
  expect(screen.getByTestId('me-stats-songs')).toHaveTextContent('1song');
  expect(screen.getByTestId('me-stats-nights').props.accessibilityLabel).toBe('1 night');
});

it('this year with nothing sung says so instead of a grid of zeros', () => {
  renderTonight(<StatsCard items={items} log={log} />);
  expect(screen.getByTestId('me-stats-empty')).toBeTruthy();
  expect(screen.queryByTestId('me-stats-songs')).toBeNull();
});
