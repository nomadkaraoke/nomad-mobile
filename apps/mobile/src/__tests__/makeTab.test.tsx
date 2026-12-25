import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { AppState, type AppStateStatus } from 'react-native';

import { useAuth } from '../auth/store';
import { jobsPoll } from '../jobs/useMyJobs';
import { gen, session } from '../test-utils/genAuthMock';
import { job, jobRoutes } from '../test-utils/jobFixtures';

jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual<typeof import('../test-utils/decideDiscoverMock')>('../test-utils/decideDiscoverMock').discoverMocks(),
  searchSongs: jest.fn(),
  popularSongs: jest.fn(async () => []),
  pingSearch: jest.fn(async () => true),
  getSong: jest.fn(),
  configureClient: jest.fn(),
}));
jest.mock('@nomad/api-gen', () => ({ ...jest.requireActual('@nomad/api-gen'), listMyJobs: jest.fn(), getMe: jest.fn() }));

// renderRouter switches jest to fake timers; waitFor/findBy advance them, and this lets time pass explicitly.
const elapse = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const openTab = () => renderRouter(jobRoutes(), { initialUrl: '/make' });

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  jobsPoll.intervalMs = 30;
  await useAuth.getState().signInWithSession(session());
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 1 });
});

afterAll(() => {
  jobsPoll.intervalMs = 10_000;
});

it('lists needs-you first, then working, done and failed, newest first within each', async () => {
  gen.listMyJobs.mockResolvedValue([
    job({ job_id: 'old-done', status: 'complete' }),
    job({ job_id: 'failed', status: 'failed' }),
    job({ job_id: 'working', status: 'transcribing' }),
    job({ job_id: 'new-done', status: 'complete' }),
    job({ job_id: 'review', status: 'awaiting_review' }),
  ]);
  openTab();
  await screen.findByTestId('job-card-review');
  const order = screen.getAllByTestId(/^job-card-/).map((n) => n.props.testID);
  expect(order).toEqual(['job-card-review', 'job-card-working', 'job-card-new-done', 'job-card-old-done', 'job-card-failed']);
  expect(gen.listMyJobs).toHaveBeenCalledWith('me@example.com');
});

it('polls while a job is unfinished and stops once everything is done', async () => {
  gen.listMyJobs
    .mockResolvedValueOnce([job({ job_id: 'j1', status: 'rendering_video' })])
    .mockResolvedValueOnce([job({ job_id: 'j1', status: 'encoding' })])
    .mockResolvedValue([job({ job_id: 'j1', status: 'complete' })]);
  openTab();
  expect(await screen.findByTestId('job-ready-j1')).toBeTruthy();
  const calls = gen.listMyJobs.mock.calls.length;
  expect(calls).toBe(3);
  await elapse(200);
  expect(gen.listMyJobs).toHaveBeenCalledTimes(calls);
});

it('never polls when every job is finished (done, failed or cancelled)', async () => {
  gen.listMyJobs.mockResolvedValue([
    job({ job_id: 'a', status: 'complete' }),
    job({ job_id: 'b', status: 'failed' }),
    job({ job_id: 'c', status: 'cancelled' }),
  ]);
  openTab();
  await screen.findByTestId('job-card-a');
  await elapse(200);
  expect(gen.listMyJobs).toHaveBeenCalledTimes(1);
});

it('pauses polling in the background and refetches at once on becoming active', async () => {
  // react-native's jest setup mocks AppState.addEventListener; its calls hold the listeners.
  const listeners = () =>
    (AppState.addEventListener as jest.Mock).mock.calls
      .filter(([type]) => type === 'change')
      .map(([, fn]) => fn as (s: AppStateStatus) => void);
  const emit = (s: AppStateStatus) => act(() => listeners().forEach((fn) => fn(s)));
  gen.listMyJobs.mockResolvedValue([job({ job_id: 'j1', status: 'separating_stage1' })]);
  openTab();
  await screen.findByTestId('job-card-j1');
  expect(listeners().length).toBeGreaterThan(0);

  await emit('background');
  const paused = gen.listMyJobs.mock.calls.length;
  await elapse(200);
  expect(gen.listMyJobs).toHaveBeenCalledTimes(paused);

  jobsPoll.intervalMs = 60_000; // only the foreground refetch can fetch now
  await emit('active');
  await waitFor(() => expect(gen.listMyJobs).toHaveBeenCalledTimes(paused + 1));
});

it('empty: "Nothing made yet" with Find a song going to Discover', async () => {
  gen.listMyJobs.mockResolvedValue([]);
  const app = openTab();
  expect(await screen.findByTestId('make-empty')).toHaveTextContent(/Nothing made yet/);
  fireEvent.press(screen.getByTestId('make-find'));
  await waitFor(() => expect(app.getPathname()).toBe('/discover'));
});

it('a load error offers Try again', async () => {
  gen.listMyJobs.mockRejectedValue(new Error('offline'));
  openTab();
  expect(await screen.findByTestId('make-retry', {}, { timeout: 4000 })).toBeTruthy();
  gen.listMyJobs.mockResolvedValue([job({ job_id: 'j1', status: 'complete' })]);
  fireEvent.press(screen.getByTestId('make-retry'));
  expect(await screen.findByTestId('job-card-j1')).toBeTruthy();
});

it('a failed poll keeps the cards and says it could not refresh', async () => {
  gen.listMyJobs
    .mockResolvedValueOnce([job({ job_id: 'j1', status: 'encoding' })])
    .mockRejectedValue(new Error('offline'));
  openTab();
  expect(await screen.findByTestId('job-card-j1')).toBeTruthy();
  expect(await screen.findByTestId('make-refresh-failed', {}, { timeout: 4000 })).toHaveTextContent(/^Couldn't refresh/);
  expect(screen.getByTestId('job-card-j1')).toBeTruthy();
  expect(screen.queryByTestId('make-retry')).toBeNull();
});

it('signed out: the sign-in prompt and no job request', async () => {
  await useAuth.getState().signOut();
  openTab();
  expect(await screen.findByTestId('make-tab-signin')).toBeTruthy();
  expect(gen.listMyJobs).not.toHaveBeenCalled();
});

it('signed out: says what the tab is for, and Find a song goes to Discover', async () => {
  await useAuth.getState().signOut();
  const app = openTab();
  expect(await screen.findByText('Turn any song into a karaoke video')).toBeTruthy();
  expect(screen.getByText("Your first one's free.")).toBeTruthy();
  fireEvent.press(screen.getByTestId('make-signed-out-find'));
  await waitFor(() => expect(app.getSegments()).toEqual(['(tabs)', 'discover']));
});

it('with songs: Find a song stays in the header and goes to Discover', async () => {
  gen.listMyJobs.mockResolvedValue([job({ job_id: 'j1', status: 'complete' })]);
  const app = openTab();
  expect(await screen.findByTestId('job-card-j1')).toBeTruthy();
  expect(screen.queryByTestId('make-empty')).toBeNull();
  fireEvent.press(screen.getByTestId('make-find'));
  await waitFor(() => expect(app.getSegments()).toEqual(['(tabs)', 'discover']));
});

describe('states (Phase 7 P1)', () => {
  it('loading shows placeholder cards under the loading testID, named "Loading your songs…" for screen readers', async () => {
    gen.listMyJobs.mockReturnValue(new Promise(() => {}));
    openTab();
    const loading = await screen.findByTestId('make-loading');
    expect(loading.props).toMatchObject({ accessibilityRole: 'progressbar', accessibilityLabel: 'Loading your songs…' });
    expect(screen.getAllByTestId(/^make-loading-row-/)).toHaveLength(3);
    // The tab's title stays while the list loads.
    expect(screen.getAllByText('Make').length).toBeGreaterThan(1);
  });

  it('a failed first load is a neutral error state (not red text) with Try again', async () => {
    gen.listMyJobs.mockRejectedValue(new Error('down'));
    openTab();
    const failed = await screen.findByTestId('make-load-failed', {}, { timeout: 4000 });
    expect(failed).toHaveTextContent(/Couldn't load your songs\./);
    expect(screen.getByText("Couldn't load your songs.").props.className).not.toContain('text-danger');
    expect(screen.getByTestId('make-retry')).toHaveTextContent('Try again');
  });

  it('empty keeps its testIDs: the words in make-empty and Find a song as its one primary action', async () => {
    gen.listMyJobs.mockResolvedValue([]);
    openTab();
    const empty = await screen.findByTestId('make-empty');
    expect(empty).toHaveTextContent(/Nothing made yet/);
    expect(empty).toHaveTextContent(/Songs you make will appear here\./);
    expect(screen.getByTestId('make-find').props.className).toContain('bg-primary');
  });
});
