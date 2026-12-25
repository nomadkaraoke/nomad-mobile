// The tab bar (Phase 7 P1): filled icon on the selected tab, a count on Make while jobs need the singer, a dot on
// Tonight while they are up next or on stage. The badges read what other screens already loaded: no fetch of their own.
import { Ionicons } from '@expo/vector-icons';
import * as kjbox from '@nomad/api-kjbox';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import { useAuth } from '../auth/store';
import { jobsPoll } from '../jobs/useMyJobs';
import { gen, session } from '../test-utils/genAuthMock';
import { job } from '../test-utils/jobFixtures';
import { appRoutes } from '../test-utils/routes';
import { at, entry, me, nightOpen, nowResult, rotationResult, song } from '../test-utils/tonightFixtures';
import { useNightStore } from '../tonight/nightStore';
import { nightPoll } from '../tonight/nomad/queries';
import { TONIGHT_BADGE_FRESH_MS } from '../ui/useTabBadges';

jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual<typeof import('../test-utils/decideDiscoverMock')>('../test-utils/decideDiscoverMock').discoverMocks(),
  searchSongs: jest.fn(),
  popularSongs: jest.fn(async () => []),
  pingSearch: jest.fn(async () => true),
  getSong: jest.fn(),
  configureClient: jest.fn(),
}));
jest.mock('@nomad/api-gen', () => ({ ...jest.requireActual('@nomad/api-gen'), getMe: jest.fn(), listMyJobs: jest.fn() }));
jest.mock('@nomad/api-kjbox', () => ({
  ...jest.requireActual('@nomad/api-kjbox'),
  getMe: jest.fn(),
  getNow: jest.fn(),
  getRotation: jest.fn(),
  getNight: jest.fn(),
}));

const api = kjbox as jest.Mocked<typeof kjbox>;
const NIGHT = 'bbbbbbbbbbbbbbbb';
const DEFAULT_POLL = { ...nightPoll };

/** The tab buttons' own icons (screens draw icons too). */
const iconNames = () =>
  ['discover', 'tonight', 'make', 'me'].flatMap((tab) =>
    within(screen.getByTestId(`tab-${tab}`)).UNSAFE_getAllByType(Ionicons).map((i) => i.props.name as string),
  );
const label = (tab: string) => screen.getByTestId(`tab-${tab}`).props.accessibilityLabel as string;

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  Object.assign(nightPoll, { meMs: 60_000, nowMs: 60_000, rotationMs: 60_000, nightMs: 60_000 });
  await useAuth.getState().signInWithSession(session());
  useNightStore.getState().end();
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 1 });
  gen.listMyJobs.mockResolvedValue([]);
  api.getNow.mockResolvedValue(nowResult());
  api.getRotation.mockResolvedValue({ etag: '"1"', data: rotationResult([entry(1)]) });
  api.getNight.mockResolvedValue(nightOpen({ night_id: NIGHT }));
});

afterEach(() => {
  jobsPoll.intervalMs = 10_000;
});
afterAll(() => Object.assign(nightPoll, DEFAULT_POLL));

describe('icons', () => {
  it('each tab has a filled icon for when it is selected and an outline for when it is not', async () => {
    renderRouter(appRoutes(), { initialUrl: '/discover' });
    await screen.findByTestId('tab-make');
    // React Navigation draws both and cross-fades them: [selected, unselected] per tab.
    expect(iconNames()).toEqual(['search', 'search-outline', 'moon', 'moon-outline', 'sparkles', 'sparkles-outline', 'person', 'person-outline']);
  });
});

describe('Make badge', () => {
  it('fetches nothing for the badge: no jobs request until the Make tab is opened', async () => {
    gen.listMyJobs.mockResolvedValue([job({ job_id: 'r', status: 'awaiting_review' })]);
    renderRouter(appRoutes(), { initialUrl: '/discover' });
    await screen.findByTestId('tab-make');
    await act(async () => {});
    expect(gen.listMyJobs).not.toHaveBeenCalled();
    expect(label('make')).not.toMatch(/needs you/);
  });

  it('counts the jobs waiting on the singer (review, cost to confirm), and says so to screen readers', async () => {
    gen.listMyJobs.mockResolvedValue([
      job({ job_id: 'r', status: 'awaiting_review' }),
      job({ job_id: 'd', status: 'awaiting_duration_confirm' }),
      job({ job_id: 'w', status: 'transcribing' }),
      job({ job_id: 'c', status: 'complete' }),
    ]);
    renderRouter(appRoutes(), { initialUrl: '/make' });
    await screen.findByTestId('job-card-r');
    await waitFor(() => expect(label('make')).toMatch(/^Make, 2 songs need you/));
    expect(screen.getByText('2')).toBeTruthy();
    // Still there from another tab: that is the point of it.
    fireEvent.press(screen.getByTestId('tab-discover'));
    await screen.findByTestId('discover-search-input');
    expect(label('make')).toMatch(/2 songs need you/);
  });

  it('uses the singular for one job, and goes when nothing needs the singer', async () => {
    gen.listMyJobs.mockResolvedValueOnce([job({ job_id: 'r', status: 'awaiting_review' })]).mockResolvedValue([job({ job_id: 'r', status: 'complete' })]);
    jobsPoll.intervalMs = 30;
    renderRouter(appRoutes(), { initialUrl: '/make' });
    await waitFor(() => expect(label('make')).toMatch(/^Make, 1 song needs you/));
    await act(() => jest.advanceTimersByTimeAsync(100));
    await waitFor(() => expect(label('make')).not.toMatch(/needs you/));
  });
});

describe('Tonight badge', () => {
  const openTonight = async (songs: Parameters<typeof me>[0]) => {
    useNightStore.getState().joinNomad('2121', NIGHT, 'Andrew');
    api.getMe.mockResolvedValue(me(songs));
    renderRouter(appRoutes(), { initialUrl: '/tonight' });
    await screen.findByTestId('tonight-night');
  };

  it('no badge with no night, or while the singer is further back in the queue', async () => {
    renderRouter(appRoutes(), { initialUrl: '/discover' });
    await screen.findByTestId('tab-tonight');
    expect(label('tonight')).not.toMatch(/You're/);
  });

  it('says "up next" when the singer is next', async () => {
    const s = song({ request: { id: 1, song_title: 'Hello' }, estimate: at(1) });
    await openTonight({ songs: [s], next: { entry_id: 101, position: 1, eta_s: 0 } as never });
    await waitFor(() => expect(label('tonight')).toMatch(/^Tonight, You're up next/));
  });

  it('says "on stage" while the singer is singing', async () => {
    await openTonight({ songs: [song({ request: { id: 1, song_title: 'Hello' }, estimate: at(1, 0, true) })] });
    fireEvent.press(await screen.findByTestId('tonight-takeover-ok'));
    await waitFor(() => expect(label('tonight')).toMatch(/^Tonight, You're on stage/));
  });

  it('nothing when the singer is third in line', async () => {
    const s = song({ request: { id: 1, song_title: 'Hello' }, estimate: at(3) });
    await openTonight({ songs: [s], next: { entry_id: 101, position: 3, eta_s: 600 } as never });
    await screen.findByTestId('tonight-status-position');
    expect(label('tonight')).not.toMatch(/You're/);
  });

  it('drops the badge once the last answer is too old to trust (the tab only polls while it is showing)', async () => {
    await openTonight({ songs: [song({ request: { id: 1, song_title: 'Hello' }, estimate: at(1, 0, true) })] });
    // "You're on" covers the tabs until OK.
    fireEvent.press(await screen.findByTestId('tonight-takeover-ok'));
    await waitFor(() => expect(label('tonight')).toMatch(/on stage/));
    fireEvent.press(screen.getByTestId('tab-discover'));
    await act(() => jest.advanceTimersByTimeAsync(TONIGHT_BADGE_FRESH_MS + 1000));
    expect(label('tonight')).not.toMatch(/on stage/);
  });
});
