import * as kjbox from '@nomad/api-kjbox';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { toast } from '@nomad/ui';
import { renderRouter } from 'expo-router/testing-library';
import { Platform } from 'react-native';

import * as tipsRoute from '../../../app/tonight/tips';
import { useAuth } from '../../../auth/store';
import { appStorage } from '../../../storage';
import { sortedSingers } from '../../../tonight/manage/DuetPicker';
import { consentFields, loadNightConsent, sanitizeInstagram, saveNightConsent } from '../../../tonight/manage/NightConsent';
import { usePhoneStore } from '../../../tonight/manage/PhoneSheet';
import { tipsAvailable } from '../../../tonight/manage/tipsAvailable';
import { useNightStore } from '../../../tonight/nightStore';
import { nightPoll } from '../../../tonight/nomad/queries';
import { FLOW_LEAVE_GRACE_MS, requestSignature, useRequestStore } from '../../../tonight/request/requestStore';
import { rowSendKey, versionSendKey } from '../../../tonight/request/ResultsList';
import { resetSendInFlight } from '../../../tonight/request/sendRequest';
import { gen, session } from '../../../test-utils/genAuthMock';
import { at, me, nightOpen, nowResult, rotationResult, song } from '../../../test-utils/tonightFixtures';
import { deferred, group, kn, requestRoutes, results } from '../request/helpers';
import { requestResult, restoreTiming } from './setup';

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
  getMyStats: jest.fn(),
  searchSongs: jest.fn(),
  identify: jest.fn(),
  resolve: jest.fn(),
  logSearchEvent: jest.fn(async () => {}),
  submitRequest: jest.fn(),
  changeRequest: jest.fn(),
  cancelRequest: jest.fn(),
  getSingers: jest.fn(),
  getTips: jest.fn(),
  setSongConsent: jest.fn(),
  updateMe: jest.fn(),
}));

const api = kjbox as jest.Mocked<typeof kjbox>;
const { KjboxError } = jest.requireActual<typeof kjbox>('@nomad/api-kjbox');
const NIGHT = 'aaaaaaaaaaaaaaaa';
const starlight = () => group('Starlight', 'Muse', [kn(1), kn(2)]);

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  resetSendInFlight();
  toast.hide();
  useRequestStore.getState().clear();
  useRequestStore.setState({ ambiguous: null });
  usePhoneStore.setState({ phones: {} });
  appStorage.clearAll();
  Object.assign(nightPoll, { meMs: 60_000, nowMs: 60_000, rotationMs: 60_000, nightMs: 60_000 });
  await useAuth.getState().signInWithSession(session());
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 1 });
  gen.listMyJobs.mockResolvedValue([]);
  useNightStore.getState().joinNomad('2121', NIGHT, 'Andrew');
  api.getMe.mockResolvedValue(me());
  api.getNow.mockResolvedValue(nowResult());
  api.getRotation.mockResolvedValue({ etag: '"1"', data: rotationResult([]) });
  api.getNight.mockResolvedValue(nightOpen({ night_id: NIGHT }));
  api.getMyStats.mockResolvedValue({ api_version: '1.0', top_songs: [] });
  api.searchSongs.mockResolvedValue(results([starlight()]));
  api.identify.mockResolvedValue({ api_version: '1.0', status: 'none' });
  api.submitRequest.mockResolvedValue(requestResult());
  api.changeRequest.mockResolvedValue(requestResult());
});
afterAll(restoreTiming);

/** Types a search, waits out the tap-arming window (renderRouter runs on fake timers) and taps Request on the first row. */
const searchAndRequest = async () => {
  fireEvent.changeText(await screen.findByTestId('tonight-search-input'), 'starl');
  const cta = await screen.findByTestId('tonight-result-request-0');
  await act(async () => jest.advanceTimersByTimeAsync(400));
  fireEvent.press(cta);
};

it('change sends client_request_id and a retry reuses it (contract: change is idempotent, ruling E5-R9)', async () => {
  api.changeRequest.mockRejectedValueOnce(new KjboxError('internal', 0, undefined, {}, true));
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search?change=41&replacing=Old%20Song' });
  await searchAndRequest();
  expect(await screen.findByTestId('tonight-send-error')).toBeTruthy();
  // Change carries no duet partners (the song keeps its own).
  expect(screen.queryByTestId('tonight-duet-open')).toBeNull();
  expect(screen.getByTestId('tonight-result-request-0')).toHaveTextContent('Swap');
  fireEvent.press(screen.getByTestId('tonight-result-request-0'));
  await waitFor(() => expect(api.changeRequest).toHaveBeenCalledTimes(2));
  const ids = api.changeRequest.mock.calls.map((c) => c[2].client_request_id);
  expect(ids[0]).toBeTruthy();
  expect(ids[1]).toBe(ids[0]);
  expect(api.changeRequest.mock.calls[0]![1]).toBe(41);
});

describe('song for a friend (A.10–A.14)', () => {
  it('search shows "Picking a song for X"; "Cancel: it\'s for me" goes back to a request for yourself', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?friend=Bob' });
    expect(await screen.findByTestId('tonight-friend-banner')).toHaveTextContent(/Picking a song for ⁨Bob⁩/);
    expect(useRequestStore.getState().mode).toBe('friend');
    fireEvent.press(screen.getByTestId('tonight-friend-cancel'));
    await waitFor(() => expect(screen.queryByTestId('tonight-friend-banner') === null).toBe(true));
    expect(useRequestStore.getState().mode).toBe('new');
  });

  it('a friend request is for_friend with the name, says who it was sent for, and never carries the singer\'s phone', async () => {
    usePhoneStore.getState().set(useNightStore.getState().userKey, '+1 555 123 4567');
    const show = jest.spyOn(toast, 'show');
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?friend=Bob' });
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    const body = api.submitRequest.mock.calls[0]![1];
    expect(body).toMatchObject({ for_friend: true, friend_name: 'Bob' });
    expect(body.phone).toBeUndefined();
    await waitFor(() => expect(show).toHaveBeenCalledWith(expect.objectContaining({ message: 'Sent for ⁨Bob⁩: ⁨Starlight⁩' })));
    show.mockRestore();
  });

  it('the night screen\'s "Song for a friend" asks the name, then opens search in friend mode', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    fireEvent.press(await screen.findByTestId('tonight-friend-open'));
    fireEvent.changeText(await screen.findByTestId('tonight-friend-name'), 'Bob');
    fireEvent.press(screen.getByTestId('tonight-friend-next'));
    expect(await screen.findByTestId('tonight-friend-banner')).toHaveTextContent(/⁨Bob⁩/);
  });
});

it('the stored phone goes with a request of your own (ruling E6-R5)', async () => {
  usePhoneStore.getState().set(useNightStore.getState().userKey, '+1 555 123 4567');
  renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
  await searchAndRequest();
  await waitFor(() => expect(api.submitRequest).toHaveBeenCalledWith('2121', expect.objectContaining({ phone: '+1 555 123 4567' })));
});

describe('duet partners (A.1, A.113, ruling E6-R7)', () => {
  it('lists tonight\'s singers A–Z without the singer or duplicates', () => {
    expect(sortedSingers(['zoe', 'Sam', 'adam', 'Ben', 'ben ', ''], ['sam'])).toEqual(['adam', 'Ben', 'zoe']);
  });

  it('filterable A–Z picker, "+ Add X as a new singer", max 3, sent as additional_singers', async () => {
    api.getMe.mockResolvedValue(me({ me: { name: 'Sam', phone: null, photo_consent: null, instagram: null } }));
    api.getSingers.mockResolvedValue({ api_version: '1.0', singers: ['Zoe', 'Sam', 'Adam', 'Ben', 'Bella'] });
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-singing-as')).toBeTruthy(); // /me cached (the singer's own name)
    act(() => router.push('/tonight/search'));
    fireEvent.changeText(await screen.findByTestId('tonight-search-input'), 'starl');
    // Offered once there is a song to request, before the one-tap Request sends it.
    fireEvent.press(await screen.findByTestId('tonight-duet-open'));
    expect(await screen.findByTestId('tonight-duet-singer-Adam')).toBeTruthy();
    expect(screen.queryByTestId('tonight-duet-singer-Sam')).toBeNull();

    fireEvent.changeText(screen.getByTestId('tonight-duet-filter'), 'be');
    expect(screen.getByTestId('tonight-duet-singer-Ben')).toBeTruthy();
    expect(screen.getByTestId('tonight-duet-singer-Bella')).toBeTruthy();
    expect(screen.queryByTestId('tonight-duet-singer-Adam')).toBeNull();
    fireEvent.press(screen.getByTestId('tonight-duet-singer-Ben'));

    fireEvent.changeText(screen.getByTestId('tonight-duet-filter'), 'Carla');
    expect(screen.getByTestId('tonight-duet-add-new')).toHaveTextContent('+ Add “⁨Carla⁩” as a new singer');
    fireEvent.press(screen.getByTestId('tonight-duet-add-new'));
    fireEvent.press(screen.getByTestId('tonight-duet-singer-Zoe'));
    // Three chosen: the rest are disabled and "+ Add" is gone.
    expect(screen.getByTestId('tonight-duet-max')).toBeTruthy();
    expect(screen.getByTestId('tonight-duet-singer-Adam')).toBeDisabled();
    fireEvent.changeText(screen.getByTestId('tonight-duet-filter'), 'Dee');
    expect(screen.queryByTestId('tonight-duet-add-new')).toBeNull();

    fireEvent.press(screen.getByTestId('tonight-duet-done'));
    expect(await screen.findByTestId('tonight-duet-partners')).toHaveTextContent('With ⁨Ben⁩, ⁨Carla⁩ and ⁨Zoe⁩');
    await act(async () => jest.advanceTimersByTimeAsync(400));
    fireEvent.press(screen.getByTestId('tonight-result-request-0'));
    await waitFor(() =>
      expect(api.submitRequest).toHaveBeenCalledWith(
        '2121',
        expect.objectContaining({ additional_singers: [{ name: 'Ben' }, { name: 'Carla' }, { name: 'Zoe' }] }),
      ),
    );
  });
});

describe('"Tip the host" (Android only in the first release: App Review)', () => {
  const realOS = Platform.OS;
  afterEach(() => {
    Platform.OS = realOS;
  });

  it('the rule itself', () => {
    expect(tipsAvailable('android')).toBe(true);
    expect(tipsAvailable('ios')).toBe(false);
    Platform.OS = 'ios';
    expect(tipsAvailable()).toBe(false);
    Platform.OS = 'android';
    expect(tipsAvailable()).toBe(true);
  });

  it('Android: the row (when the host has tips on) opens the tips route', async () => {
    Platform.OS = 'android';
    api.getTips.mockResolvedValue({ api_version: '1.0', enabled: true, threshold: 0, kj_name: 'Andrew', methods: [] });
    renderRouter({ ...requestRoutes(), 'tonight/tips': tipsRoute }, { initialUrl: '/tonight' });
    fireEvent.press(await screen.findByTestId('tonight-tips-open'));
    expect(await screen.findByTestId('tonight-tips-claim')).toBeTruthy();
  });

  it('iOS: no row, and a link to the tips route goes back to Tonight', async () => {
    Platform.OS = 'ios';
    api.getTips.mockResolvedValue({ api_version: '1.0', enabled: true, threshold: 0, kj_name: 'Andrew', methods: [] });
    const first = renderRouter({ ...requestRoutes(), 'tonight/tips': tipsRoute }, { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-friend-open')).toBeTruthy();
    await waitFor(() => expect(api.getNight).toHaveBeenCalled());
    expect(screen.queryByTestId('tonight-tips-open')).toBeNull();
    first.unmount();

    const { getPathname } = renderRouter({ ...requestRoutes(), 'tonight/tips': tipsRoute }, { initialUrl: '/tonight/tips' });
    await waitFor(() => expect(getPathname()).toBe('/tonight'));
    expect(screen.queryByTestId('tonight-tips-claim')).toBeNull();
    expect(api.getTips).not.toHaveBeenCalled();
  });

  it('Android: hidden when the host has tips off', async () => {
    Platform.OS = 'android';
    api.getNight.mockResolvedValue(
      nightOpen({ night_id: NIGHT, features: { make: true, simple_mode: false, ask_photo_consent: false, quick_version: true, tips: false } }),
    );
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-friend-open')).toBeTruthy();
    await waitFor(() => expect(api.getNight).toHaveBeenCalled());
    expect(screen.queryByTestId('tonight-tips-open')).toBeNull();
  });
});

describe('once-per-night photo consent + Instagram, asked in Your songs (ruling E6-R8, A.92; moved off the confirm step)', () => {
  const asking = (on: boolean) =>
    nightOpen({ night_id: NIGHT, features: { make: true, simple_mode: false, ask_photo_consent: on, quick_version: true, tips: true } });
  const withSong = () => me({ songs: [song({ request: { id: 2 }, estimate: at(4) })] });

  it('asked once a song of the singer\'s own is in: yes saves to the box at once, the handle on Done', async () => {
    api.getNight.mockResolvedValue(asking(true));
    api.getMe.mockResolvedValue(withSong());
    api.updateMe.mockResolvedValue({ api_version: '1.0', me: { name: 'Sam', phone: null, photo_consent: 'yes', instagram: null } });
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-night-consent')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tonight-night-consent-yes'));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledWith('2121', { photo_consent: 'yes', night_id: NIGHT }));
    fireEvent.changeText(await screen.findByTestId('tonight-night-consent-instagram'), '@sam');
    await waitFor(() => expect(screen.getByTestId('tonight-night-consent-done')).toBeEnabled());
    fireEvent.press(screen.getByTestId('tonight-night-consent-done'));
    await waitFor(() => expect(api.updateMe).toHaveBeenLastCalledWith('2121', { photo_consent: 'yes', instagram: 'sam', night_id: NIGHT }));
    await waitFor(() => expect(screen.queryByTestId('tonight-night-consent')).toBeNull());
    expect(loadNightConsent(useNightStore.getState().userKey, NIGHT)).toEqual({ consent: 'yes', instagram: 'sam' });
  });

  it('a no saves and closes the question', async () => {
    api.getNight.mockResolvedValue(asking(true));
    api.getMe.mockResolvedValue(withSong());
    api.updateMe.mockResolvedValue({ api_version: '1.0', me: { name: 'Sam', phone: null, photo_consent: 'no', instagram: null } });
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    fireEvent.press(await screen.findByTestId('tonight-night-consent-no'));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledWith('2121', { photo_consent: 'no', night_id: NIGHT }));
    await waitFor(() => expect(screen.queryByTestId('tonight-night-consent')).toBeNull());
  });

  it('not asked with no song of their own, when the host does not ask, or once the box has an answer', async () => {
    api.getNight.mockResolvedValue(asking(true));
    const first = renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-songs-empty')).toBeTruthy();
    await waitFor(() => expect(api.getNight).toHaveBeenCalled());
    expect(screen.queryByTestId('tonight-night-consent')).toBeNull();
    first.unmount();

    api.getNight.mockResolvedValue(asking(false));
    api.getMe.mockResolvedValue(withSong());
    const second = renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-song-r2')).toBeTruthy();
    await waitFor(() => expect(api.getNight).toHaveBeenCalled());
    expect(screen.queryByTestId('tonight-night-consent')).toBeNull();
    second.unmount();

    api.getNight.mockResolvedValue(asking(true));
    api.getMe.mockResolvedValue({ ...withSong(), me: { name: 'Sam', phone: null, photo_consent: 'no', instagram: null } });
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-song-r2')).toBeTruthy();
    expect(screen.queryByTestId('tonight-night-consent')).toBeNull();
  });

  it('a stored answer and handle go with later own requests; unknown sends nothing', async () => {
    const first = renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    expect(api.submitRequest.mock.calls[0]![1]).not.toHaveProperty('photo_consent');
    expect(api.submitRequest.mock.calls[0]![1]).not.toHaveProperty('instagram');
    first.unmount();

    saveNightConsent(useNightStore.getState().userKey, NIGHT, { consent: 'yes', instagram: 'sam' });
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalledTimes(2));
    expect(api.submitRequest.mock.calls[1]![1]).toMatchObject({ photo_consent: 'yes', instagram: 'sam' });
  });

  it('never sent for friend submits', async () => {
    saveNightConsent(useNightStore.getState().userKey, NIGHT, { consent: 'yes', instagram: 'sam' });
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?friend=Bob' });
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    expect(api.submitRequest.mock.calls[0]![1]).not.toHaveProperty('photo_consent');
  });
});

describe('request signature (fix round 1)', () => {
  it('duet partners are part of it: other partners get a new id, the same ones reuse the ambiguous id', () => {
    const s = useRequestStore.getState();
    s.setPartners(['Ben']);
    const sent = s.pick(starlight(), 'auto', 'starl');
    expect(sent.partners).toEqual(['Ben']);
    s.noteSend(sent, 'ambiguous');
    s.setPartners(['Ben', 'Zoe']);
    expect(s.pick(starlight(), 'auto', 'starl').clientRequestId).not.toBe(sent.clientRequestId);
    s.setPartners(['Ben']);
    expect(s.pick(starlight(), 'auto', 'starl').clientRequestId).toBe(sent.clientRequestId);
    // A change never carries partners (the song keeps its own).
    s.startChange({ id: 41, title: 'Old' });
    expect(s.pick(starlight(), 'auto', 'starl').partners).toBeUndefined();
  });

  it('a change-mode retry id differs for a different replaces.id', () => {
    const s = useRequestStore.getState();
    s.startChange({ id: 41, title: 'Old' });
    const a = s.pick(starlight(), 'auto', 'starl');
    s.noteSend(a, 'ambiguous');
    s.startChange({ id: 41, title: 'Old' });
    expect(s.pick(starlight(), 'auto', 'starl').clientRequestId).toBe(a.clientRequestId);
    s.startChange({ id: 42, title: 'Other' });
    expect(s.pick(starlight(), 'auto', 'starl').clientRequestId).not.toBe(a.clientRequestId);
  });
});

describe('Instagram handle sanitising (fix round 3)', () => {
  it('strips leading @s and spaces, keeps [A-Za-z0-9._], caps at 30, omits when empty', () => {
    expect(sanitizeInstagram('  @@sam.k_9 ')).toBe('sam.k_9');
    expect(sanitizeInstagram('sa m!#$%é/<script>')).toBe('samscript');
    expect(sanitizeInstagram('a'.repeat(40))).toBe('a'.repeat(30));
    expect(sanitizeInstagram('@@ !!')).toBe('');
    expect(consentFields({ consent: 'yes', instagram: '@ ✨' })).toEqual({ photo_consent: 'yes' });
    expect(consentFields({ consent: 'yes', instagram: `@${'b'.repeat(35)}` })).toEqual({ photo_consent: 'yes', instagram: 'b'.repeat(30) });
  });

  it('stores the sanitised handle', () => {
    saveNightConsent('u', 'n1', { consent: 'yes', instagram: '@Sam!' });
    expect(loadNightConsent('u', 'n1')).toEqual({ consent: 'yes', instagram: 'Sam' });
  });
});

describe('"Nothing from tonight" sticks across later requests (final review, privacy)', () => {
  const asking = () =>
    nightOpen({ night_id: NIGHT, features: { make: true, simple_mode: false, ask_photo_consent: true, quick_version: true, tips: true } });
  const sung = (consent: 'yes' | 'no') =>
    me({
      me: { name: 'Sam', phone: null, photo_consent: consent, instagram: consent === 'yes' ? 'samk' : null },
      songs: [song({ request: { id: 2, media_consent: 'yes' }, estimate: at(4) })],
      sung_tonight: [song({ performed: true, request: { id: 1 }, history_id: `kj_${'a'.repeat(24)}` })],
    });

  beforeEach(() => {
    api.getNight.mockResolvedValue(asking());
    api.setSongConsent.mockResolvedValue(requestResult());
    api.updateMe.mockResolvedValue({ api_version: '1.0', me: { name: 'Sam', phone: null, photo_consent: 'no', instagram: null } });
  });

  it('opting out of the night, then requesting, never sends yes or the handle', async () => {
    const userKey = useNightStore.getState().userKey;
    saveNightConsent(userKey, NIGHT, { consent: 'yes', instagram: 'samk' });
    api.getMe.mockResolvedValue(sung('yes'));
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    fireEvent.press(await screen.findByTestId('tonight-sung-toggle'));
    fireEvent.press(await screen.findByTestId('tonight-song-consent-r1'));
    // The box now answers no (as kjbox does after the PUT).
    api.getMe.mockResolvedValue(sung('no'));
    fireEvent.press(await screen.findByTestId('tonight-consent-scope-all-r1'));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledWith('2121', { photo_consent: 'no', night_id: NIGHT }));
    await waitFor(() => expect(loadNightConsent(userKey, NIGHT)).toEqual({ consent: 'no' }));

    act(() => router.push('/tonight/search'));
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    const body = api.submitRequest.mock.calls[0]![1];
    expect(body.photo_consent).not.toBe('yes');
    expect(body).not.toHaveProperty('instagram');
  });

  it('/me saying no wins over a stored yes', async () => {
    saveNightConsent(useNightStore.getState().userKey, NIGHT, { consent: 'yes', instagram: 'samk' });
    api.getMe.mockResolvedValue(me({ me: { name: 'Sam', phone: null, photo_consent: 'no', instagram: null } }));
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    await waitFor(() => expect(api.getMe).toHaveBeenCalled());
    act(() => router.push('/tonight/search'));
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    const body = api.submitRequest.mock.calls[0]![1];
    expect(body.photo_consent).toBe('no');
    expect(body).not.toHaveProperty('instagram');
  });

  it('consentFields defers to a known /me value', () => {
    expect(consentFields({ consent: 'yes', instagram: 'samk' }, 'no')).toEqual({ photo_consent: 'no' });
    expect(consentFields({ consent: 'yes', instagram: 'samk' }, null)).toEqual({ photo_consent: 'yes', instagram: 'samk' });
    expect(consentFields({}, 'no')).toEqual({ photo_consent: 'no' });
    expect(consentFields({ consent: 'no' }, undefined)).toEqual({ photo_consent: 'no' });
  });
});

it('requestSignature includes the night: an ambiguous id never carries into a later night (final review)', () => {
  const p = { song: starlight(), version: 'auto' as const, mode: 'new' as const };
  expect(requestSignature({ ...p, nightId: 'n1' })).not.toBe(requestSignature({ ...p, nightId: 'n2' }));
  const s = useRequestStore.getState();
  const a = s.pick(starlight(), 'auto', 'starl');
  s.noteSend(a, 'ambiguous');
  expect(s.pick(starlight(), 'auto', 'starl').clientRequestId).toBe(a.clientRequestId);
  act(() => useNightStore.getState().joinNomad('2121', 'bbbbbbbbbbbbbbbb', 'Andrew'));
  expect(useRequestStore.getState().pick(starlight(), 'auto', 'starl').clientRequestId).not.toBe(a.clientRequestId);
});

describe('review fixes: the flow, its errors and the photo answer', () => {
  const leaveGrace = () => act(async () => jest.advanceTimersByTimeAsync(FLOW_LEAVE_GRACE_MS + 200));
  const pushOver = async () => {
    act(() => router.push('/tonight/make'));
    expect(await screen.findByTestId('tonight-make-stub')).toBeTruthy();
    await leaveGrace();
  };

  it('friend mode survives a screen pushed over search: back, then Request still sends it for the friend', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?friend=Bob' });
    expect(await screen.findByTestId('tonight-friend-banner')).toBeTruthy();
    await pushOver();
    act(() => router.back());
    expect(await screen.findByTestId('tonight-friend-banner')).toHaveTextContent(/⁨Bob⁩/);
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    expect(api.submitRequest.mock.calls[0]![1]).toMatchObject({ for_friend: true, friend_name: 'Bob' });
  });

  it('change mode survives a screen pushed over search: back, then Swap replaces the same request', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?change=41&replacing=Old%20Song' });
    expect(await screen.findByTestId('tonight-replacing')).toBeTruthy();
    await pushOver();
    act(() => router.back());
    expect(await screen.findByTestId('tonight-replacing')).toBeTruthy();
    await searchAndRequest();
    await waitFor(() => expect(api.changeRequest).toHaveBeenCalled());
    expect(api.changeRequest.mock.calls[0]![1]).toBe(41);
    expect(api.submitRequest).not.toHaveBeenCalled();
  });

  it('coming back to search puts the route\'s flow back if something reset it meanwhile', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?friend=Bob' });
    expect(await screen.findByTestId('tonight-friend-banner')).toBeTruthy();
    await pushOver();
    act(() => useRequestStore.getState().clear());
    act(() => router.back());
    expect(await screen.findByTestId('tonight-friend-banner')).toBeTruthy();
    expect(useRequestStore.getState()).toMatchObject({ mode: 'friend', friendName: 'Bob' });
  });

  it('"Cancel: it\'s for me" sticks through a push and back', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search?friend=Bob' });
    fireEvent.press(await screen.findByTestId('tonight-friend-cancel'));
    await pushOver();
    act(() => router.back());
    expect(await screen.findByTestId('tonight-search-input')).toBeTruthy();
    expect(screen.queryByTestId('tonight-friend-banner')).toBeNull();
    expect(useRequestStore.getState().mode).toBe('new');
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    expect(api.submitRequest.mock.calls[0]![1]).not.toHaveProperty('for_friend');
  });

  it('leaving search (back to the night) still clears the flow', async () => {
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-friend-open')).toBeTruthy();
    act(() => router.push('/tonight/search?friend=Bob'));
    expect(await screen.findByTestId('tonight-friend-banner')).toBeTruthy();
    act(() => router.back());
    await waitFor(() => expect(screen.queryByTestId('tonight-search-input')).toBeNull());
    await leaveGrace();
    expect(useRequestStore.getState().mode).toBe('new');
    expect(useRequestStore.getState().friendName).toBeUndefined();
  });

  it('a send error is for its song: a new search never shows it under another song on that row', async () => {
    api.submitRequest.mockRejectedValueOnce(new KjboxError('rate_limited', 429));
    renderRouter(requestRoutes(), { initialUrl: '/tonight/search' });
    await searchAndRequest();
    expect(await screen.findByTestId('tonight-send-error')).toBeTruthy();
    api.searchSongs.mockResolvedValue(results([group('Hello', 'Adele')]));
    fireEvent.changeText(screen.getByTestId('tonight-search-input'), 'hello');
    // Gone at once (the old rows are still up while the new search loads), and not back under the new first row.
    expect(screen.queryByTestId('tonight-send-error')).toBeNull();
    expect(await screen.findByText('Hello')).toBeTruthy();
    expect(screen.queryByTestId('tonight-send-error')).toBeNull();
  });

  it('send keys name the song and version, never the row', () => {
    const a = starlight();
    const b = group('Hello', 'Adele', [kn(1), kn(2)]);
    expect(rowSendKey(a)).not.toBe(rowSendKey(b));
    expect(rowSendKey(a)).toBe(rowSendKey(starlight()));
    expect(versionSendKey(a, a.versions[0]!)).not.toBe(versionSendKey(a, a.versions[1]!));
    expect(versionSendKey(a, a.versions[0]!)).not.toBe(versionSendKey(b, b.versions[0]!));
  });

  it('a slow send that fails after the singer left search says so in a toast', async () => {
    const slow = deferred<kjbox.RequestResult>();
    api.submitRequest.mockReturnValue(slow.promise);
    const show = jest.spyOn(toast, 'show');
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    expect(await screen.findByTestId('tonight-friend-open')).toBeTruthy();
    act(() => router.push('/tonight/search'));
    await searchAndRequest();
    await waitFor(() => expect(api.submitRequest).toHaveBeenCalled());
    act(() => router.back());
    await waitFor(() => expect(screen.queryByTestId('tonight-search-input')).toBeNull());
    await act(async () => slow.reject(new KjboxError('rate_limited', 429)));
    await waitFor(() =>
      expect(show).toHaveBeenCalledWith(expect.objectContaining({ testID: 'tonight-send-error-toast', message: expect.stringMatching(/\S/) })),
    );
    show.mockRestore();
  });

  it('photo question: Yes then No quickly ends as No (the last answer wins)', async () => {
    api.getNight.mockResolvedValue(
      nightOpen({ night_id: NIGHT, features: { make: true, simple_mode: false, ask_photo_consent: true, quick_version: true, tips: true } }),
    );
    api.getMe.mockResolvedValue(me({ songs: [song({ request: { id: 2 }, estimate: at(4) })] }));
    const first = deferred<Awaited<ReturnType<typeof kjbox.updateMe>>>();
    const answer = (photo_consent: 'yes' | 'no') => ({ api_version: '1.0' as const, me: { name: 'Sam', phone: null, photo_consent, instagram: null } });
    api.updateMe.mockReturnValueOnce(first.promise).mockResolvedValue(answer('no'));
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    fireEvent.press(await screen.findByTestId('tonight-night-consent-yes'));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledTimes(1));
    fireEvent.press(screen.getByTestId('tonight-night-consent-no'));
    // The box now holds the first answer; the second must still go out.
    api.getMe.mockResolvedValue(me({ me: { name: 'Sam', phone: null, photo_consent: 'yes', instagram: null }, songs: [song({ request: { id: 2 }, estimate: at(4) })] }));
    await act(async () => first.resolve(answer('yes')));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledTimes(2));
    expect(api.updateMe).toHaveBeenLastCalledWith('2121', { photo_consent: 'no', night_id: NIGHT });
    await waitFor(() => expect(loadNightConsent(useNightStore.getState().userKey, NIGHT)).toEqual({ consent: 'no' }));
    await waitFor(() => expect(screen.queryByTestId('tonight-night-consent')).toBeNull());
  });

  it('photo question: a failed No after a saved Yes goes back to Yes (never shows an unsaved answer)', async () => {
    api.getNight.mockResolvedValue(
      nightOpen({ night_id: NIGHT, features: { make: true, simple_mode: false, ask_photo_consent: true, quick_version: true, tips: true } }),
    );
    api.getMe.mockResolvedValue(me({ songs: [song({ request: { id: 2 }, estimate: at(4) })] }));
    api.updateMe
      .mockResolvedValueOnce({ api_version: '1.0', me: { name: 'Sam', phone: null, photo_consent: 'yes', instagram: null } })
      .mockRejectedValueOnce(new KjboxError('internal', 0, undefined, {}, true));
    renderRouter(requestRoutes(), { initialUrl: '/tonight' });
    fireEvent.press(await screen.findByTestId('tonight-night-consent-yes'));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('tonight-night-consent-instagram')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tonight-night-consent-no'));
    await waitFor(() => expect(api.updateMe).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('tonight-night-consent-instagram')).toBeTruthy();
    expect(loadNightConsent(useNightStore.getState().userKey, NIGHT)).toEqual({ consent: 'yes' });
  });
});
