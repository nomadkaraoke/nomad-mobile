// discoverFilters: the Discover filter bar, its sheets and the persisted filter store (Task E7, spec §8.1).
import * as decide from '@nomad/api-decide';
import { DECADES, DEFAULT_REC_FILTERS, GENRE_IDS } from '@nomad/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { useAuth } from '../auth/store';
import { loadFilters, useRecFilters } from '../discover/filtersStore';
import { useLibraryFilter } from '../find/library';
import { resetSearchCacheForTests } from '../find/useSearch';
import { appStorage } from '../storage';
import { gen, session } from '../test-utils/genAuthMock';
import { appRoutes } from '../test-utils/routes';

jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual('@nomad/api-decide'),
  // Phase 3b: the Improve card and the profile's Connected section read the services summary.
  getServicesSummary: jest.fn(async () => ({ sources: [], capabilities: { screenshot_import: false, listenbrainz_oauth: false } })),
  searchSongs: jest.fn(),
  popularSongs: jest.fn(),
  resolveQuery: jest.fn(async () => ({})),
  pingSearch: jest.fn(async () => true),
  logSearchEvent: jest.fn(async () => {}),
  getSong: jest.fn(),
  configureClient: jest.fn(),
  getRecommendationsV2: jest.fn(),
  hideSong: jest.fn(async () => {}),
  unhideSong: jest.fn(async () => {}),
  loveSong: jest.fn(async () => {}),
  unloveSong: jest.fn(async () => {}),
}));
jest.mock('@nomad/api-gen', () => ({
  ...jest.requireActual('@nomad/api-gen'),
  getMe: jest.fn(),
}));

const getRecs = decide.getRecommendationsV2 as jest.Mock;

const song = (artist: string, title: string): decide.RecSong => ({
  song_key: `${artist.toLowerCase()}|${title.toLowerCase()}`,
  artist,
  title,
  reason: '',
  reason_type: 'crowd_pleaser',
  reason_artist: null,
  score: 1,
  has_karaoke_version: true,
  karaoke: { community: false, commercial: true, karafun: false, brand_count: 1 },
  facets: { decade: '2000s', genres: ['rock'], mood: null, energy: null, lead_gender: null, duration_ms: null, popularity: 50, is_classic: false, explicit: false },
});
const section = (id: string, key: string, songs: decide.RecSong[]): decide.RecSection => ({
  id,
  title_key: `recs.section.${key}.title`,
  reason_key: `recs.section.${key}.reason`,
  title_params: {},
  songs,
});
const response = (sections: decide.RecSection[]) => ({
  sections,
  filters_applied: {},
  next_cursor: null,
  has_profile: true,
  catalog_run: 'r1',
});
const BEST = response([section('crowd_pleasers', 'crowd_pleasers', [song('Band A', 'Song A')])]);
const ALL = response([section('all', 'all', [song('Band B', 'Song B'), song('Band C', 'Song C')])]);

const lastQuery = () => getRecs.mock.calls[getRecs.mock.calls.length - 1][0] as Record<string, string | string[]>;

beforeEach(async () => {
  jest.clearAllMocks();
  resetSearchCacheForTests();
  appStorage.clearAll();
  act(() => useRecFilters.setState({ filters: DEFAULT_REC_FILTERS }));
  await useAuth.getState().signOut();
  act(() => useLibraryFilter.getState().set('any'));
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 3 } as never);
  (decide.popularSongs as jest.Mock).mockResolvedValue([]);
  getRecs.mockResolvedValue(BEST);
  await act(() => useAuth.getState().signInWithSession(session()));
});

const open = async () => {
  renderRouter(appRoutes(), { initialUrl: '/discover' });
  await screen.findByTestId('rec-section-crowd_pleasers');
};
const pick = (sheet: string, opt: string) => fireEvent.press(screen.getByTestId(`filter-opt-${sheet}-${opt}`));
/** Single-choice sheets: picking an option applies it, so they have no button. */
const INSTANT = ['sort', 'energy'];
/** Open a chip's sheet, press the options, apply; resolves once the refetch has been issued. */
async function apply(chip: string, options: string[]) {
  const calls = getRecs.mock.calls.length;
  fireEvent.press(screen.getByTestId(`filter-chip-${chip}`));
  expect(await screen.findByTestId(`filter-sheet-${chip}`)).toBeTruthy();
  options.forEach((o) => pick(chip, o));
  if (INSTANT.includes(chip)) expect(screen.queryByTestId(`filter-apply-${chip}`)).toBeNull();
  else {
    expect(screen.getByTestId(`filter-apply-${chip}`)).toHaveTextContent('Show songs');
    fireEvent.press(screen.getByTestId(`filter-apply-${chip}`));
  }
  await waitFor(() => expect(getRecs.mock.calls.length).toBeGreaterThan(calls));
}

describe('discoverFilters', () => {
  it('shows the six chips', async () => {
    await open();
    for (const c of ['sort', 'genre', 'decade', 'mood', 'energy', 'more']) expect(screen.getByTestId(`filter-chip-${c}`)).toBeTruthy();
  });

  it('genre: pick rock, apply -> genre=[rock], and the chip shows the value', async () => {
    await open();
    expect(screen.queryByTestId('filter-clear-all')).toBeNull();
    await apply('genre', ['rock']);
    expect(lastQuery()).toEqual({ genre: ['rock'] });
    expect(screen.getByTestId('filter-chip-genre')).toHaveTextContent('Rock');
    expect(screen.getByTestId('filter-chip-genre').props.accessibilityLabel).toBe('Genre: Rock');
  });

  it('chips name the first value and count the rest; sort and energy show their choice', async () => {
    await open();
    await apply('genre', ['rock', 'pop', 'jazz']);
    // In the sheet's order, whatever order they were tapped in.
    expect(screen.getByTestId('filter-chip-genre')).toHaveTextContent('Pop +2');
    await apply('decade', ['1980s']);
    expect(screen.getByTestId('filter-chip-decade')).toHaveTextContent('1980s');
    await apply('sort', ['newest']);
    expect(screen.getByTestId('filter-chip-sort')).toHaveTextContent('Newest first');
    await apply('energy', ['high']);
    expect(screen.getByTestId('filter-chip-energy')).toHaveTextContent('Big energy');
    expect(screen.getByTestId('filter-chip-mood')).toHaveTextContent('Mood');
  });

  it('the leading clear chip appears once anything is on and resets the filters, the sort and the library', async () => {
    await open();
    await apply('sort', ['az']);
    act(() => useLibraryFilter.getState().set('karafun'));
    fireEvent.press(await screen.findByTestId('filter-clear-all'));
    await waitFor(() => expect(useRecFilters.getState().filters).toEqual(DEFAULT_REC_FILTERS));
    expect(useLibraryFilter.getState().filter).toBe('any');
    await waitFor(() => expect(screen.queryByTestId('filter-clear-all')).toBeNull());
  });

  it('the library is the first chip: it shows its value and its sheet applies on tap', async () => {
    await open();
    expect(screen.getByTestId('library-filter')).toHaveTextContent('Library: Any');
    fireEvent.press(screen.getByTestId('library-filter'));
    expect(await screen.findByTestId('library-filter-info')).toBeTruthy();
    expect(screen.getByTestId('library-filter-any').props.accessibilityState).toEqual({ selected: true, checked: true });
    fireEvent.press(screen.getByTestId('library-filter-karafun'));
    expect(useLibraryFilter.getState().filter).toBe('karafun');
    await waitFor(() => expect(lastQuery()).toEqual({ library: 'karafun' }));
    expect(screen.getByTestId('library-filter')).toHaveTextContent('Library: KaraFun');
    expect(screen.getByTestId('library-filter').props.accessibilityState.selected).toBe(true);
  });

  it('nothing changes until Apply, and closing the sheet drops the draft', async () => {
    await open();
    fireEvent.press(screen.getByTestId('filter-chip-genre'));
    pick('genre', 'rock');
    fireEvent.press(screen.getByTestId('filter-sheet-genre-close'));
    expect(useRecFilters.getState().filters.genre).toEqual([]);
    fireEvent.press(screen.getByTestId('filter-chip-genre'));
    expect(screen.getByTestId('filter-opt-genre-rock').props.accessibilityState.selected).toBe(false);
  });

  it('sort newest -> sort=newest and one flat all section', async () => {
    await open();
    getRecs.mockResolvedValue(ALL);
    await apply('sort', ['newest']);
    expect(lastQuery()).toEqual({ sort: 'newest' });
    expect(await screen.findByTestId('rec-section-all')).toBeTruthy();
    expect(screen.getAllByTestId(/^rec-section-/)).toHaveLength(1);
  });

  it('More: Hide explicit -> explicit=exclude', async () => {
    await open();
    await apply('more', ['explicit-exclude']);
    expect(lastQuery()).toEqual({ explicit: 'exclude' });
  });

  it('every option maps to a query param', async () => {
    await open();
    await apply('genre', [...GENRE_IDS]);
    expect(lastQuery().genre).toEqual([...GENRE_IDS]);
    await apply('decade', [...DECADES]);
    expect(lastQuery().decade).toEqual([...DECADES]);
    await apply('mood', ['happy', 'chill', 'sad', 'intense']);
    expect(lastQuery().mood).toEqual(['happy', 'chill', 'sad', 'intense']);
    await apply('energy', ['high']);
    expect(lastQuery().energy).toBe('high');
  });

  it.each([
    ['sort', 'popular', { sort: 'popular' }],
    ['sort', 'oldest', { sort: 'oldest' }],
    ['sort', 'shortest', { sort: 'shortest' }],
    ['sort', 'az', { sort: 'az' }],
    ['energy', 'low', { energy: 'low' }],
    ['energy', 'mid', { energy: 'mid' }],
    ['more', 'popularity-50', { popularity: '50' }],
    ['more', 'popularity-70', { popularity: '70' }],
    ['more', 'lead-male', { lead_gender: 'male' }],
    ['more', 'lead-female', { lead_gender: 'female' }],
    ['more', 'lead-mixed', { lead_gender: 'mixed' }],
    ['more', 'duration-short', { duration: 'short' }],
    ['more', 'duration-medium', { duration: 'medium' }],
    ['more', 'duration-long', { duration: 'long' }],
    ['more', 'classic', { classic: 'true' }],
    ['more', 'karaoke-yes', { has_karaoke: 'yes' }],
    ['more', 'karaoke-make', { has_karaoke: 'make' }],
  ])('%s option %s maps to its query param', async (sheet, opt, expected) => {
    await open();
    await apply(sheet, [opt]);
    expect(lastQuery()).toEqual(expected);
  });

  it.each([
    ['energy', 'high', 'any'],
    ['more', 'popularity-50', 'popularity-any'],
    ['more', 'lead-male', 'lead-any'],
    ['more', 'duration-long', 'duration-any'],
    ['more', 'karaoke-make', 'karaoke-any'],
  ])('%s: %s can go back to Any (%s)', async (sheet, opt, any) => {
    await open();
    await apply(sheet, [opt]);
    await apply(sheet, [any]);
    expect(lastQuery()).toEqual({});
  });

  it('the More chip counts its active options', async () => {
    await open();
    await apply('more', ['popularity-70', 'classic', 'explicit-exclude']);
    expect(screen.getByTestId('filter-chip-more').props.accessibilityLabel).toBe('More… (3)');
  });

  it('merges with the library filter', async () => {
    await open();
    act(() => useLibraryFilter.getState().set('karafun'));
    await waitFor(() => expect(lastQuery()).toEqual({ library: 'karafun' }));
    await apply('genre', ['rock']);
    expect(lastQuery()).toEqual({ genre: ['rock'], library: 'karafun' });
  });

  it('the sheet Clear button resets that sheet to its defaults', async () => {
    await open();
    await apply('genre', ['rock', 'pop']);
    fireEvent.press(screen.getByTestId('filter-chip-genre'));
    fireEvent.press(await screen.findByTestId('filter-clear-genre'));
    fireEvent.press(screen.getByTestId('filter-apply-genre'));
    await waitFor(() => expect(lastQuery()).toEqual({}));
  });

  it('persists to storage as discover.filters.v1 and reloads it, ignoring junk', async () => {
    useRecFilters.getState().set({ genre: ['jazz'], sort: 'az' });
    expect(JSON.parse(appStorage.getString('discover.filters.v1') as string)).toEqual(
      expect.objectContaining({ genre: ['jazz'], sort: 'az' }),
    );
    expect(loadFilters()).toEqual({ ...DEFAULT_REC_FILTERS, genre: ['jazz'], sort: 'az' });
    appStorage.set('discover.filters.v1', '{"genre":"nope","sort":"bogus","energy":"x"}');
    expect(loadFilters()).toEqual(DEFAULT_REC_FILTERS);
    appStorage.set('discover.filters.v1', 'not json');
    expect(loadFilters()).toEqual(DEFAULT_REC_FILTERS);
  });

  it('Clear filters on the empty state resets both the filter store and the library', async () => {
    await open();
    act(() => useLibraryFilter.getState().set('community'));
    await apply('genre', ['rock']);
    getRecs.mockResolvedValue(response([]));
    await apply('decade', ['1980s']);
    fireEvent.press(await screen.findByTestId('discover-picks-clear'));
    await waitFor(() => expect(useRecFilters.getState().filters).toEqual(DEFAULT_REC_FILTERS));
    expect(useLibraryFilter.getState().filter).toBe('any');
  });

  it('empty picks with a venue library on lead with Show all libraries, which keeps the other filters', async () => {
    await open();
    act(() => useLibraryFilter.getState().set('karafun'));
    getRecs.mockResolvedValue(response([]));
    await apply('decade', ['1980s']);
    expect(await screen.findByTestId('discover-picks-empty')).toHaveTextContent(/Only KaraFun songs are showing/);
    fireEvent.press(screen.getByTestId('discover-picks-all-libraries'));
    expect(useLibraryFilter.getState().filter).toBe('any');
    expect(useRecFilters.getState().filters.decade).toEqual(['1980s']);
  });
});
