import * as kjbox from '@nomad/api-kjbox';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { toast } from '@nomad/ui';
import { renderRouter } from 'expo-router/testing-library';

import { useAuth } from '../../../auth/store';
import { useNightStore } from '../../../tonight/nightStore';
import { nightPoll } from '../../../tonight/nomad/queries';
import { useRequestStore } from '../../../tonight/request/requestStore';
import { resetSendInFlight, SENT_TOAST_MS } from '../../../tonight/request/sendRequest';
import { gen, session } from '../../../test-utils/genAuthMock';
import { me, nightOpen, nowResult, rotationResult, song } from '../../../test-utils/tonightFixtures';
import { confident, deferred, group, kn, local, noIdent, requestRoutes, results } from './helpers';

jest.mock('@nomad/api-decide', () => ({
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
  searchSongs: jest.fn(),
  identify: jest.fn(),
  resolve: jest.fn(),
  logSearchEvent: jest.fn(async () => {}),
  submitRequest: jest.fn(),
  changeRequest: jest.fn(),
  cancelRequest: jest.fn(),
  previewResolve: jest.fn(),
  previewClose: jest.fn(async () => ({ api_version: '1.0', ok: true })),
}));

const api = kjbox as jest.Mocked<typeof kjbox>;
const NIGHT = 'aaaaaaaaaaaaaaaa';

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  resetSendInFlight();
  toast.hide();
  useRequestStore.getState().clear();
  useRequestStore.setState({ ambiguous: null });
  Object.assign(nightPoll, { meMs: 60_000, nowMs: 60_000, rotationMs: 60_000, nightMs: 60_000 });
  await useAuth.getState().signInWithSession(session());
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 1 });
  gen.listMyJobs.mockResolvedValue([]);
  useNightStore.getState().joinNomad('2121', NIGHT, 'Andrew');
  api.getMe.mockResolvedValue(me({ songs: [song({ request: { id: 41, song_title: 'Old Song' } })] }));
  api.getNow.mockResolvedValue(nowResult());
  api.getRotation.mockResolvedValue({ etag: '"1"', data: rotationResult([]) });
  api.getNight.mockResolvedValue(nightOpen({ night_id: NIGHT }));
  api.identify.mockResolvedValue(noIdent);
  api.resolve.mockResolvedValue({ api_version: '1.0' });
});

const type = async (text: string) => fireEvent.changeText(await screen.findByTestId('tonight-search-input'), text);

it('latest response wins (A.17): a slow earlier search never replaces a newer one', async () => {
  const slow = deferred<kjbox.SearchResult>();
  api.searchSongs.mockImplementation(async (_t, q) => (q === 'starl' ? slow.promise : results([group('Hello', 'Adele')])));
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('starl');
  await waitFor(() => expect(api.searchSongs).toHaveBeenCalledWith('2121', 'starl', expect.any(String), NIGHT));
  await type('hello');
  expect(await screen.findByText('Hello')).toBeTruthy();
  await act(async () => slow.resolve(results([group('Starlight')])));
  expect(screen.queryByText('Starlight')).toBeNull();
  expect(screen.getByText('Hello')).toBeTruthy();
});

it('auto-correct banner with undo (A.29): resolve runs only on empty results', async () => {
  api.searchSongs.mockResolvedValue(results([]));
  api.resolve.mockResolvedValue({
    api_version: '1.0',
    corrected: { artist: 'The Strokes', title: 'Machu Picchu' },
    kind: 'content',
    typed: 'machu pichu strokes',
    songs: [group('Machu Picchu', 'The Strokes')],
  });
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('machu pichu strokes');
  expect(await screen.findByTestId('tonight-correction')).toBeTruthy();
  expect(screen.getByTestId('tonight-result-title-0').props.children).toBe('Machu Picchu');
  fireEvent.press(screen.getByTestId('tonight-correction-undo'));
  await waitFor(() => expect(screen.queryByTestId('tonight-result-0') === null).toBe(true));
  expect(screen.getByTestId('tonight-correction-redo')).toBeTruthy();
  expect(screen.getByTestId('tonight-empty')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tonight-correction-redo'));
  expect(await screen.findByTestId('tonight-result-0')).toBeTruthy();
});

it('does not run the auto-correct when the search found songs', async () => {
  api.searchSongs.mockResolvedValue(results([group('Starlight')]));
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('starlight');
  expect(await screen.findByTestId('tonight-result-0')).toBeTruthy();
  expect(api.resolve).not.toHaveBeenCalled();
});

it('no-karaoke card on confident identify (A.31), near-misses capped at 3, make routes to /tonight/make (E5-R7)', async () => {
  api.searchSongs.mockResolvedValue(results(['A', 'B', 'C', 'D', 'E'].map((x) => group(`Machu ${x}`, 'Other'))));
  api.identify.mockResolvedValue(confident('Machu Picchu', 'The Strokes'));
  const { getPathname, getSearchParams } = renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('machu picchu strokes');
  expect(await screen.findByTestId('tonight-no-karaoke')).toBeTruthy();
  expect(screen.getByTestId('tonight-similar-heading')).toBeTruthy();
  expect(screen.queryByTestId('tonight-result-3')).toBeNull();
  expect(screen.getByTestId('tonight-results-more')).toBeTruthy();
  expect(screen.queryByTestId('tonight-make-bar')).toBeNull();
  fireEvent.press(screen.getByTestId('tonight-no-karaoke-make'));
  expect(await screen.findByTestId('tonight-make-stub')).toBeTruthy();
  expect(getPathname()).toBe('/tonight/make');
  expect(getSearchParams()).toMatchObject({ artist: 'The Strokes', title: 'Machu Picchu' });
  expect(api.logSearchEvent).toHaveBeenCalledWith('2121', expect.objectContaining({ action: 'make_offer_tap', data: { where: 'missing_card' } }));
});

it('the karaoke:true veto: no no-karaoke card, and the identified song\'s own rows show', async () => {
  api.searchSongs.mockImplementation(async (_t, q) =>
    q === 'The Killers Mr. Brightside' ? results([group('Mr. Brightside', 'The Killers')]) : results([group('Killers Song', 'Killers')]),
  );
  api.identify.mockResolvedValue(confident('Mr. Brightside', 'The Killers', true, 'content'));
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('brightside');
  expect(await screen.findByTestId('tonight-identified-heading')).toBeTruthy();
  expect(screen.getByTestId('tonight-result-title-0').props.children).toBe('Mr. Brightside');
  expect(screen.queryByTestId('tonight-no-karaoke')).toBeNull();
});

describe('search the identified song (the web\'s fetchKaraokeForCorrection)', () => {
  const starlight = async (karaoke: boolean, found: kjbox.SearchSong[]) => {
    api.searchSongs.mockImplementation(async (_t, q) => (q === 'Muse Starlight' ? results(found) : results([])));
    api.identify.mockResolvedValue(confident('Starlight', 'Muse', karaoke, 'content'));
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlite muse');
    await waitFor(() => expect(api.searchSongs).toHaveBeenCalledWith('2121', 'Muse Starlight', expect.any(String), NIGHT));
  };

  it('"starlite muse" with karaoke:true and an empty typed search shows Muse "Starlight", no empty state', async () => {
    await starlight(true, [group('Starlight', 'Muse')]);
    expect(await screen.findByTestId('tonight-result-0')).toBeTruthy();
    expect(screen.getByTestId('tonight-result-title-0').props.children).toBe('Starlight');
    expect(screen.queryByTestId('tonight-empty')).toBeNull();
    expect(screen.queryByTestId('tonight-no-karaoke')).toBeNull();
    expect(api.resolve).not.toHaveBeenCalled();
  });

  it('only the identified song\'s own rows sit under its heading; other songs from that search are dropped', async () => {
    await starlight(true, [group('Uprising', 'Muse'), group('Starlight', 'Muse')]);
    expect(await screen.findByTestId('tonight-identified-heading')).toBeTruthy();
    expect(screen.getByTestId('tonight-result-title-0').props.children).toBe('Starlight');
    expect(screen.queryByTestId('tonight-result-1')).toBeNull();
  });

  it('no heading when that search finds none of the identified song\'s rows', async () => {
    api.searchSongs.mockImplementation(async (_t, q) =>
      q === 'Muse Starlight' ? results([group('Uprising', 'Muse')]) : results([group('Starlite Express', 'Cast')]),
    );
    api.identify.mockResolvedValue(confident('Starlight', 'Muse', true, 'content'));
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlite muse');
    await waitFor(() => expect(api.searchSongs).toHaveBeenCalledWith('2121', 'Muse Starlight', expect.any(String), NIGHT));
    expect(await screen.findByTestId('tonight-result-0')).toBeTruthy();
    expect(screen.getByTestId('tonight-result-title-0').props.children).toBe('Starlite Express');
    expect(screen.queryByTestId('tonight-identified-heading')).toBeNull();
  });

  it('the same with karaoke:false and nothing found shows the no-karaoke card', async () => {
    await starlight(false, []);
    expect(await screen.findByTestId('tonight-no-karaoke')).toBeTruthy();
    expect(screen.queryByTestId('tonight-empty')).toBeNull();
  });

  it('holds the empty state and the card while that search runs', async () => {
    const pending = deferred<kjbox.SearchResult>();
    api.searchSongs.mockImplementation(async (_t, q) => (q === 'Muse Starlight' ? pending.promise : results([])));
    api.identify.mockResolvedValue(confident('Starlight', 'Muse', false, 'content'));
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlite muse');
    await waitFor(() => expect(api.searchSongs).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('tonight-empty')).toBeNull();
    expect(screen.queryByTestId('tonight-no-karaoke')).toBeNull();
    await act(async () => pending.resolve(results([])));
    expect(await screen.findByTestId('tonight-no-karaoke')).toBeTruthy();
  });
});

it('make bar when not confident (A.32); none when the identified song is in the rows', async () => {
  api.searchSongs.mockResolvedValue(results([group('Starlight')]));
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('starl');
  expect(await screen.findByTestId('tonight-make-bar')).toBeTruthy();

  api.identify.mockResolvedValue(confident('Starlight', 'Muse', true));
  await type('starlight muse');
  await waitFor(() => expect(api.searchSongs).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByTestId('tonight-make-bar') === null).toBe(true));
});

it('make offers say "Ask the host" when make-it is off (A.78)', async () => {
  api.searchSongs.mockResolvedValue(results([], { make_requests_enabled: false }));
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('zzzz unknown');
  expect(await screen.findByTestId('tonight-ask-host')).toBeTruthy();
  expect(screen.queryByTestId('tonight-empty-make')).toBeNull();
});

const sent = (id = 9): kjbox.RequestResult => ({
  api_version: '1.0',
  auto_approved: true,
  request: {
    id,
    singer_name: 'Sam',
    song_artist: 'Muse',
    song_title: 'Starlight',
    source_type: 'kj_pick',
    status: 'approved',
    created_at: null,
    linked_entry_id: 3,
    additional_singers: null,
    supersedes_request_id: null,
    media_consent: null,
    for_friend: false,
  },
});
/** Leaves the tap-arming window (renderRouter runs on fake timers). */
const armed = () => act(async () => jest.advanceTimersByTimeAsync(400));

describe('compact rows (web v0.143) with a one-tap Request (web v0.145, no confirm step)', () => {
  it('a row is the title; artist · N versions; Original / Cover band · producer; ▶ and Request. Nothing about reliability', async () => {
    api.searchSongs.mockResolvedValue(
      results([group('Starlight', 'Muse', [{ ...kn(1), priority_class: 'community' }, kn(2), kn(3)]), group('Hello', 'Adele', [kn(4)])]),
    );
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    expect(await screen.findByTestId('tonight-result-request-0')).toHaveTextContent('Request');
    expect(screen.getByTestId('tonight-result-title-0')).toHaveTextContent('Starlight');
    expect(screen.getByTestId('tonight-result-artist-0')).toHaveTextContent('⁨Muse⁩ · 3 versions');
    expect(screen.getByTestId('tonight-result-artist-1')).toHaveTextContent('Adele');
    expect(screen.getByTestId('tonight-version-0-0-class')).toHaveTextContent('Original');
    expect(screen.getByTestId('tonight-version-1-0-class')).toHaveTextContent('Cover band');
    // Both pills are the neutral badge: green and purple are not library colours.
    for (const id of ['tonight-version-0-0-class', 'tonight-version-1-0-class']) {
      expect(screen.getByTestId(id).props.className).toContain('bg-surface-raised');
      expect(screen.getByTestId(id).props.className).not.toMatch(/success|purple/);
    }
    expect(screen.getByTestId('tonight-version-0-0-brand')).toHaveTextContent('Brand 1');
    expect(screen.getByTestId('tonight-version-0-0-preview')).toBeTruthy();
    expect(screen.getByTestId('tonight-result-versions-0')).toHaveTextContent('Choose from 3 versions');
    expect(screen.queryByTestId('tonight-result-versions-1')).toBeNull();
    expect(screen.queryByText(/reliable|Almost always|Definitely|YouTube downloads/i)).toBeNull();
    expect(screen.queryByText(/Community|Commercial/)).toBeNull();
  });

  it('"Choose from N versions" lists each version with its own Request, which sends that version', async () => {
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2), kn(3)])]));
    api.submitRequest.mockResolvedValue(sent());
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    const toggle = await screen.findByTestId('tonight-result-versions-0');
    await armed();
    fireEvent.press(toggle);
    expect(await screen.findByTestId('tonight-version-0-0-best')).toBeTruthy();
    expect(screen.getByTestId('tonight-version-0-2-brand')).toHaveTextContent('Brand 3 · YouTube');
    await armed();
    fireEvent.press(screen.getByTestId('tonight-version-0-1-pick'));
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalledWith('2121', expect.objectContaining({ source_type: 'kn', source_ref: 'https://youtu.be/2' })));
  });

  it('Request sends from the row (the best version by default, E5-R2), goes back to Tonight and shows "Sent" with Undo for 15 s', async () => {
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2), kn(3)])]));
    api.submitRequest.mockResolvedValue(sent(77));
    api.cancelRequest.mockResolvedValue({ api_version: '1.0', ok: true } as never);
    const show = jest.spyOn(toast, 'show');
    const { getPathname } = renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    const cta = await screen.findByTestId('tonight-result-request-0');
    await armed();
    fireEvent.press(cta);
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalledTimes(1));
    expect(api.submitRequest.mock.calls[0]![1]).toMatchObject({ source_type: 'kj_pick', night_id: NIGHT, client_request_id: expect.any(String) });
    await waitFor(() => expect(getPathname()).toBe('/tonight'));
    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ testID: 'tonight-sent-toast', message: 'Sent: ⁨Starlight⁩', duration: SENT_TOAST_MS, action: expect.objectContaining({ testID: 'tonight-sent-undo', label: 'Undo' }) }),
    );
    expect(SENT_TOAST_MS).toBe(15_000);
    // Undo cancels that request, then says so.
    await act(async () => show.mock.calls[0]![0].action!.onPress());
    expect(api.cancelRequest).toHaveBeenCalledWith('2121', 77, NIGHT);
    await waitFor(() => expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'Cancelled: ⁨Starlight⁩' })));
    show.mockRestore();
  });

  it('a double tap on Request sends once', async () => {
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2)]), group('Hello', 'Adele', [kn(4)])]));
    const d = deferred<kjbox.RequestResult>();
    api.submitRequest.mockReturnValue(d.promise);
    const { getPathname } = renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    const cta = await screen.findByTestId('tonight-result-request-0');
    await armed();
    fireEvent.press(cta);
    fireEvent.press(cta);
    // Another row's Request waits too while this one is on its way.
    await waitFor(() => expect(screen.getByTestId('tonight-result-request-1')).toBeDisabled());
    fireEvent.press(screen.getByTestId('tonight-result-request-1'));
    expect(screen.getByTestId('tonight-result-request-0-spinner')).toBeTruthy();
    await act(async () => d.resolve(sent()));
    await waitFor(() => expect(getPathname()).toBe('/tonight'));
    expect(api.submitRequest).toHaveBeenCalledTimes(1);
  });

  it('a send whose outcome is unknown shows the error on its row, and the same tap again reuses the client_request_id', async () => {
    const { KjboxError } = jest.requireActual<typeof kjbox>('@nomad/api-kjbox');
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2)])]));
    api.submitRequest.mockRejectedValueOnce(new KjboxError('internal', 0, undefined, {}, true)).mockResolvedValue(sent());
    const { getPathname } = renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    const cta = await screen.findByTestId('tonight-result-request-0');
    await armed();
    fireEvent.press(cta);
    expect(await screen.findByTestId('tonight-send-error')).toBeTruthy();
    expect(getPathname()).toBe('/tonight/search');
    fireEvent.press(screen.getByTestId('tonight-result-request-0'));
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalledTimes(2));
    const ids = api.submitRequest.mock.calls.map((c) => c[1].client_request_id);
    expect(ids[1]).toBe(ids[0]);
    await waitFor(() => expect(getPathname()).toBe('/tonight'));
  });

  it('a clear refusal gets a fresh id on the next tap', async () => {
    const { KjboxError } = jest.requireActual<typeof kjbox>('@nomad/api-kjbox');
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2)])]));
    api.submitRequest.mockRejectedValueOnce(new KjboxError('rate_limited', 429)).mockResolvedValue(sent());
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    const cta = await screen.findByTestId('tonight-result-request-0');
    await armed();
    fireEvent.press(cta);
    expect(await screen.findByTestId('tonight-send-error')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tonight-result-request-0'));
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalledTimes(2));
    const ids = api.submitRequest.mock.calls.map((c) => c[1].client_request_id);
    expect(ids[1]).not.toBe(ids[0]);
  });

  it('night_changed ends the night and goes back to Tonight (A.89)', async () => {
    const { KjboxError } = jest.requireActual<typeof kjbox>('@nomad/api-kjbox');
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2)])]));
    api.submitRequest.mockRejectedValue(new KjboxError('night_changed', 409));
    const { getPathname } = renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    const cta = await screen.findByTestId('tonight-result-request-0');
    await armed();
    fireEvent.press(cta);
    await waitFor(() => expect(getPathname()).toBe('/tonight'));
    expect(useNightStore.getState().active).toBeNull();
  });

  it('a tap right after the list changed is queued, then lands (E5-R1)', async () => {
    api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1), kn(2)])]));
    api.submitRequest.mockResolvedValue(sent());
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('starlight');
    fireEvent.press(await screen.findByTestId('tonight-result-request-0')); // inside the arm window
    expect(api.submitRequest).not.toHaveBeenCalled();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalledTimes(1));
  });

  it('near-misses under a no-karaoke card keep a neutral Request (Make it now is that view\'s one pink action)', async () => {
    api.searchSongs.mockResolvedValue(results([group('Machu A', 'Other')]));
    api.identify.mockResolvedValue(confident('Machu Picchu', 'The Strokes'));
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await type('machu picchu strokes');
    expect(await screen.findByTestId('tonight-no-karaoke')).toBeTruthy();
    expect(screen.getByTestId('tonight-result-request-0').props.className).not.toContain('bg-primary');
  });
});

describe('change mode (A.39, E5-R4)', () => {
  it('shows "Replacing {title}" and hides make offers', async () => {
    api.searchSongs.mockResolvedValue(results([]));
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?change=41&replacing=Old%20Song' });
    expect(await screen.findByTestId('tonight-replacing')).toBeTruthy();
    expect(screen.getByText('Replacing ⁨Old Song⁩')).toBeTruthy();
    expect(useRequestStore.getState()).toMatchObject({ mode: 'change', replaces: { id: 41, title: 'Old Song' } });
    await type('zzzz unknown');
    expect(await screen.findByTestId('tonight-ask-host')).toBeTruthy();
  });

  it('is cleared when the singer leaves search', async () => {
    api.searchSongs.mockResolvedValue(results([]));
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
    act(() => router.push('/tonight/search?change=41&replacing=Old%20Song'));
    expect(await screen.findByTestId('tonight-replacing')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tonight-replacing-keep'));
    await waitFor(() => expect(useRequestStore.getState().mode).toBe('new'), { timeout: 2000 });
  });
});

it('▶ on a version previews its source in a sheet; Close releases its token (E10)', async () => {
  api.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [local('/lib/starlight.mp4')])]));
  api.previewResolve.mockResolvedValue({ api_version: '1.0', mode: 'cdg', title: 'Starlight', token: 'k9' });
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await type('starlight');
  const play = await screen.findByTestId('tonight-version-0-0-preview');
  await act(async () => fireEvent.press(play));
  expect(api.previewResolve).toHaveBeenCalledWith('2121', 'local', undefined, NIGHT, {
    file_path: '/lib/starlight.mp4',
    title: 'Starlight — Muse',
  });
  expect(await screen.findByTestId('tonight-preview-web')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tonight-preview-close'));
  await waitFor(() => expect(api.previewClose).toHaveBeenCalledWith('2121', 'k9', NIGHT));
});
