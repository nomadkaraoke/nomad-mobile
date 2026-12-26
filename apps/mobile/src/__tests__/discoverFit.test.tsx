// discoverFit (Phase 3c Task 19): the Singable chip, the "Fits my voice" sort, fit badges on the picks rows, the
// Improve card's voice-test entry and the empty Singable state, with and without a voice profile on the phone.
import * as decide from '@nomad/api-decide';
import { DEFAULT_REC_FILTERS } from '@nomad/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { View } from 'react-native';

import { useAuth } from '../auth/store';
import { useNextStepStore } from '../discover/nextStep';
import { useRecFilters } from '../discover/filtersStore';
import { useLibraryFilter } from '../find/library';
import { resetSearchCacheForTests } from '../find/useSearch';
import { appStorage } from '../storage';
import { gen, session } from '../test-utils/genAuthMock';
import { appRoutes } from '../test-utils/routes';
import { profileFromSelfReport, useVoiceStore } from '../voice/voiceStore';

jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual('@nomad/api-decide'),
  searchSongs: jest.fn(),
  popularSongs: jest.fn(),
  resolveQuery: jest.fn(async () => ({})),
  pingSearch: jest.fn(async () => true),
  logSearchEvent: jest.fn(async () => {}),
  getSong: jest.fn(),
  configureClient: jest.fn(),
  getRecommendationsV2: jest.fn(),
  // Music is connected, so the next-step card moves on to the voice test.
  getServicesSummary: jest.fn(async () => ({
    sources: [{ source: 'lastfm', connected: true, username: 'u', artists: 1, songs: 1, last_import_at: null, status: 'ok', auth: 'username', pending_listenbrainz_import: null }],
    capabilities: { screenshot_import: false, listenbrainz_oauth: false },
  })),
  // decide holds what this phone synced (a synced profile with none on decide is cleared as removed elsewhere).
  getVoiceProfiles: jest.fn(async () => {
    const voice = jest.requireActual<typeof import('../voice/voiceStore')>('../voice/voiceStore');
    const { profile, pending } = voice.useVoiceStore.getState();
    return { profile: profile && !pending ? voice.toVoiceProfileIn(profile) : null, mic: null, latestSession: null };
  }),
  putVoiceProfile: jest.fn(async () => ({})),
  hideSong: jest.fn(async () => {}),
  unhideSong: jest.fn(async () => {}),
  loveSong: jest.fn(async () => {}),
  unloveSong: jest.fn(async () => {}),
}));
jest.mock('@nomad/api-gen', () => ({
  ...jest.requireActual('@nomad/api-gen'),
  getMe: jest.fn(),
}));

// The real List, with scrollToTop captured (a filter change starts the picks from the top).
const mockScrollToTop = jest.fn();
jest.mock('@nomad/ui', () => {
  const actual = jest.requireActual('@nomad/ui');
  const React = jest.requireActual('react');
  const List = React.forwardRef(function MockList(props: object, ref: unknown) {
    React.useImperativeHandle(ref, () => ({ scrollToIndex: jest.fn(), scrollToTop: mockScrollToTop }));
    return React.createElement(actual.List, props);
  });
  return { ...actual, List };
});

const getRecs = decide.getRecommendationsV2 as jest.Mock;

const song = (title: string, fit: decide.RecSong['fit'] = null): decide.RecSong => ({
  song_key: `band|${title.toLowerCase()}`,
  artist: 'Band',
  title,
  reason: '',
  reason_type: 'crowd_pleaser',
  reason_artist: null,
  score: 1,
  has_karaoke_version: true,
  karaoke: { community: false, commercial: true, karafun: false, brand_count: 1 },
  facets: { decade: '2000s', genres: ['rock'], mood: null, energy: null, lead_gender: null, duration_ms: null, popularity: 50, is_classic: false, explicit: false },
  fit,
});
const response = (songs: decide.RecSong[], voice?: decide.RecVoice) => ({
  sections: songs.length
    ? [{ id: 'crowd_pleasers', title_key: 'recs.section.crowd_pleasers.title', reason_key: 'recs.section.crowd_pleasers.reason', title_params: {}, songs }]
    : [],
  filters_applied: {},
  next_cursor: null,
  has_profile: true,
  catalog_run: 'r1',
  // Prod decide answers without `voice` until its deploy: the app must read it defensively.
  ...(voice ? { voice } : {}),
});
const FITTED = response(
  [
    song('Easy', { bucket: 'fits', transpose: 0, octave: 0, tier: 'measured' }),
    song('Lower', { bucket: 'fitsIn', transpose: -2, octave: 0, tier: 'notes' }),
    song('Far', { bucket: 'outside', transpose: 0, octave: 0, tier: 'rough' }),
    song('Unknown'),
  ],
  { has_profile: true, method: 'self' },
);

const lastQuery = () => getRecs.mock.calls[getRecs.mock.calls.length - 1][0] as Record<string, string | string[]>;
const withVoice = () => act(() => useVoiceStore.getState().adopt(profileFromSelfReport('baritone', '2026-10-22T10:00:00Z')));

const routes = () => ({ ...appRoutes(), 'discover/voice': () => <View testID="voice-stub" /> });
const open = async () => {
  const app = renderRouter(routes(), { initialUrl: '/discover' });
  await screen.findByTestId('rec-section-crowd_pleasers');
  return app;
};

beforeEach(async () => {
  jest.clearAllMocks();
  resetSearchCacheForTests();
  appStorage.clearAll();
  act(() => useRecFilters.setState({ filters: DEFAULT_REC_FILTERS }));
  act(() => useVoiceStore.getState().clear());
  await useAuth.getState().signOut();
  act(() => useLibraryFilter.getState().set('any'));
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 3 } as never);
  (decide.popularSongs as jest.Mock).mockResolvedValue([]);
  getRecs.mockResolvedValue(FITTED);
  await act(() => useAuth.getState().signInWithSession(session()));
});

describe('picks scroll position', () => {
  it('a filter change scrolls the picks to the top; mounting and re-rendering do not', async () => {
    withVoice();
    await open();
    await screen.findByTestId('filter-chip-singable');
    expect(mockScrollToTop).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('filter-chip-singable'));
    await waitFor(() => expect(mockScrollToTop).toHaveBeenCalledTimes(1));
    expect(mockScrollToTop).toHaveBeenCalledWith({ animated: false });
    // The new picks arriving (a re-render with the same filters) don't scroll again.
    await waitFor(() => expect(getRecs).toHaveBeenCalledTimes(2));
    await screen.findByTestId('rec-section-crowd_pleasers');
    expect(mockScrollToTop).toHaveBeenCalledTimes(1);
  });
});

describe('fit badges on the picks', () => {
  it('rows render fit-badge-<sectionId>-<i> from RecSong.fit; outside and no fit show none', async () => {
    withVoice();
    await open();
    expect(screen.getByTestId('fit-badge-crowd_pleasers-0')).toHaveTextContent('Fits your voice');
    expect(screen.getByTestId('fit-badge-crowd_pleasers-1')).toHaveTextContent('Try it 2 keys down');
    expect(screen.queryByTestId('fit-badge-crowd_pleasers-2')).toBeNull();
    expect(screen.queryByTestId('fit-badge-crowd_pleasers-3')).toBeNull();
  });
});

describe('a new voice profile reaching decide', () => {
  it('reloads the picks once decide has it (so rows get their fit)', async () => {
    await open();
    const calls = getRecs.mock.calls.length;
    act(() => useVoiceStore.getState().save(profileFromSelfReport('baritone', '2026-10-22T11:00:00Z')));
    // Saved on the phone but not yet on decide: nothing to reload.
    expect(getRecs.mock.calls.length).toBe(calls);
    act(() => useVoiceStore.getState().markSynced('2026-10-22T11:00:00Z'));
    await waitFor(() => expect(getRecs.mock.calls.length).toBeGreaterThan(calls));
  });
});

describe('the Singable chip', () => {
  it('with a voice profile: tapping it asks recs v2 for singable=true, and again turns it off', async () => {
    withVoice();
    await open();
    const calls = getRecs.mock.calls.length;
    fireEvent.press(screen.getByTestId('filter-chip-singable'));
    await waitFor(() => expect(getRecs.mock.calls.length).toBeGreaterThan(calls));
    expect(lastQuery()).toEqual({ singable: 'true' });
    expect(screen.getByTestId('filter-chip-singable').props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByTestId('filter-chip-singable'));
    await waitFor(() => expect(lastQuery()).toEqual({}));
  });

  it('without a profile: the chip is the voice-test CTA and opens /discover/voice', async () => {
    const app = await open();
    expect(screen.queryByTestId('filter-chip-singable')).toBeNull();
    const cta = screen.getByTestId('filter-chip-singable-cta');
    expect(cta.props.accessibilityLabel).toBe('Singable, take the voice test first');
    expect(cta.props.accessibilityHint).toBe('Opens the voice test. Singable shows songs in your range.');
    expect(screen.getByTestId('chip-leading-filter-chip-singable-cta', { includeHiddenElements: true })).toHaveTextContent('+');
    fireEvent.press(screen.getByTestId('filter-chip-singable-cta'));
    await waitFor(() => expect(app.getPathname()).toBe('/discover/voice'));
  });

  it('a stored Singable / fit sort is not sent once the phone has no profile', async () => {
    act(() => useRecFilters.getState().set({ singable: true, sort: 'fit' }));
    await open();
    expect(lastQuery()).toEqual({});
  });

  it('Singable on, nothing back and decide has the profile: "no range data yet", not "nothing fits"', async () => {
    withVoice();
    act(() => useRecFilters.getState().set({ singable: true }));
    getRecs.mockResolvedValue(response([], { has_profile: true, method: 'mic' }));
    renderRouter(routes(), { initialUrl: '/discover' });
    expect(await screen.findByTestId('discover-picks-singable-empty')).toHaveTextContent(/No range data for these songs yet/);
    expect(screen.queryByTestId('discover-picks-empty')).toBeNull();
    getRecs.mockResolvedValue(FITTED);
    fireEvent.press(screen.getByTestId('fit-singable-off'));
    await waitFor(() => expect(lastQuery()).toEqual({}));
    expect(useRecFilters.getState().filters.singable).toBe(false);
  });

  it('Singable on with another filter, nothing back: the usual empty state, not "no range data yet"', async () => {
    withVoice();
    act(() => useRecFilters.getState().set({ singable: true, decade: ['1980s'] }));
    getRecs.mockResolvedValue(response([], { has_profile: true, method: 'mic' }));
    renderRouter(routes(), { initialUrl: '/discover' });
    expect(await screen.findByTestId('discover-picks-empty')).toBeTruthy();
    expect(screen.queryByTestId('discover-picks-singable-empty')).toBeNull();
  });

  it('Singable on, nothing back, decide has no profile yet (or an old response without voice): the usual empty state', async () => {
    withVoice();
    act(() => useRecFilters.getState().set({ singable: true }));
    getRecs.mockResolvedValue(response([]));
    renderRouter(routes(), { initialUrl: '/discover' });
    expect(await screen.findByTestId('discover-picks-empty')).toBeTruthy();
    expect(screen.queryByTestId('discover-picks-singable-empty')).toBeNull();
  });
});

describe('the "Fits my voice" sort', () => {
  it('with a profile: sort=fit', async () => {
    withVoice();
    await open();
    fireEvent.press(screen.getByTestId('filter-chip-sort'));
    const calls = getRecs.mock.calls.length;
    fireEvent.press(await screen.findByTestId('filter-opt-sort-fit'));
    await waitFor(() => expect(getRecs.mock.calls.length).toBeGreaterThan(calls));
    expect(lastQuery()).toEqual({ sort: 'fit' });
  });

  it('without a profile: no fit option; its CTA opens the voice test', async () => {
    const app = await open();
    fireEvent.press(screen.getByTestId('filter-chip-sort'));
    expect(await screen.findByTestId('filter-sheet-sort')).toBeTruthy();
    expect(screen.queryByTestId('filter-opt-sort-fit')).toBeNull();
    fireEvent.press(screen.getByTestId('filter-sort-fit-cta'));
    await waitFor(() => expect(app.getPathname()).toBe('/discover/voice'));
  });
});

describe('the next-step card', () => {
  it('offers the voice test without a profile', async () => {
    const app = await open();
    fireEvent.press(await screen.findByTestId('discover-improve-voice'));
    await waitFor(() => expect(app.getPathname()).toBe('/discover/voice'));
  });

  it('sits above the picks, and dismissing it keeps it gone for this account', async () => {
    await open();
    expect(await screen.findByTestId('discover-improve-voice')).toBeTruthy();
    fireEvent.press(screen.getByTestId('discover-next-step-dismiss'));
    await waitFor(() => expect(screen.queryByTestId('discover-next-step')).toBeNull());
    expect(Object.values(useNextStepStore.getState().dismissed)).toEqual([['voice']]);
    // Only Make any song is left under the picks.
    expect(screen.getByTestId('discover-make-any')).toBeTruthy();
  });

  it('hides it once there is a profile', async () => {
    withVoice();
    await open();
    expect(await screen.findByTestId('rec-row-crowd_pleasers-0')).toBeTruthy();
    expect(screen.queryByTestId('discover-improve-voice')).toBeNull();
  });
});
