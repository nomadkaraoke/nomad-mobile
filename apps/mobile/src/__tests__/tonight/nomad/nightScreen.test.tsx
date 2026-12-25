import * as kjbox from '@nomad/api-kjbox';
import { CancelledError } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { useAuth } from '../../../auth/store';
import { appStorage } from '../../../storage';
import { useNightStore, type NomadNight } from '../../../tonight/nightStore';
import { useEditingStore } from '../../../tonight/nomad/editingStore';
import { NightScreen } from '../../../tonight/nomad/NightScreen';
import { isUnreachable, nextPollDelay, nightPoll } from '../../../tonight/nomad/queries';
import { keepAwakeNow } from '../../../tonight/nomad/useKeepAwakeNearTurn';
import { at, by, entry, me, nightOpen, nowResult, renderTonight, rotationResult, song } from '../../../test-utils/tonightFixtures';

jest.mock('@nomad/api-kjbox', () => ({
  ...jest.requireActual('@nomad/api-kjbox'),
  getMe: jest.fn(),
  getNow: jest.fn(),
  getRotation: jest.fn(),
  getNight: jest.fn(),
}));

const api = kjbox as jest.Mocked<typeof kjbox>;
const { KjboxError } = jest.requireActual<typeof kjbox>('@nomad/api-kjbox');
const NIGHT_ID = 'aaaaaaaaaaaaaaaa';
const DEFAULT_POLL = { ...nightPoll, backoffMs: [...nightPoll.backoffMs] };
const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const unreachable = () => new KjboxError('internal', 0, undefined, {}, true);

let night: NomadNight;

beforeEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  appStorage.clearAll();
  Object.assign(nightPoll, { meMs: 60_000, nowMs: 60_000, rotationMs: 60_000, nightMs: 60_000, closedMs: 60_000, backoffMs: [60_000] });
  useEditingStore.setState({ editing: false });
  useAuth.setState({ state: { status: 'signedIn', session: { token: 't', email: 'sam@example.com', createdAt: 0 } } });
  useNightStore.getState().rehydrate('sam@example.com');
  useNightStore.getState().joinNomad('2121', NIGHT_ID, 'Andrew');
  night = useNightStore.getState().current() as NomadNight;
  api.getMe.mockResolvedValue(me({ songs: [song({ request: { song_title: 'Starlight' }, estimate: at(4, 900) })] }));
  api.getNow.mockResolvedValue(nowResult());
  api.getRotation.mockResolvedValue({ etag: '"7"', data: rotationResult([entry(1), entry(2)]) });
  api.getNight.mockResolvedValue(nightOpen());
});

afterAll(() => Object.assign(nightPoll, DEFAULT_POLL));

const show = (focused = true) => renderTonight(<NightScreen night={night} focused={focused} />);

it('paints status, your songs, now on stage, the rotation and venue info', async () => {
  api.getNight.mockResolvedValue(
    nightOpen({ notices: ['chargers', 'c-1'], notice_defs: { 'c-1': { icon: '🍕', text: 'Pizza at 10' } }, footer_message: 'Be kind', contact: { phone: '+15551234567' }, social: { instagram: 'https://instagram.com/nomad' } }),
  );
  show();
  expect(await screen.findByTestId('tonight-status-tile')).toBeTruthy();
  expect(screen.getAllByText(by('Starlight')).length).toBeGreaterThan(0);
  expect(await screen.findByTestId('tonight-stage-tile')).toBeTruthy();
  expect(await screen.findByTestId('tonight-rotation-502')).toBeTruthy();
  expect(await screen.findByTestId('tonight-venue')).toBeTruthy();
  expect(screen.getByTestId('tonight-notice-c-1')).toHaveTextContent('🍕 Pizza at 10');
  expect(screen.getByTestId('tonight-host-message')).toHaveTextContent('Be kind');
  fireEvent.press(screen.getByTestId('tonight-contact-text'));
  expect(Linking.openURL).toHaveBeenCalledWith('sms:+15551234567');
  expect(api.getMe).toHaveBeenCalledWith('2121', NIGHT_ID);
});

it('unreachable shows web fallback and keeps last songs', async () => {
  nightPoll.meMs = 30;
  api.getMe.mockResolvedValueOnce(me({ songs: [song({ previewable: true, request: { id: 7, song_title: 'Starlight' }, estimate: at(4) })] }));
  api.getMe.mockRejectedValue(unreachable());
  show();
  expect(await screen.findByTestId('tonight-unreachable')).toBeTruthy();
  // The last-known songs stay, read-only.
  expect(screen.getByTestId('tonight-song-r7')).toBeTruthy();
  expect(screen.queryByTestId('tonight-song-cancel-r7')).toBeNull();
  expect(screen.queryByTestId('tonight-song-preview-r7')).toBeNull();
  fireEvent.press(screen.getByTestId('tonight-open-web'));
  expect(Linking.openURL).toHaveBeenCalledWith('http://l.kjbox.cc/');
});

it('a 503 gen_unavailable also counts as unreachable; a cancellation never does', () => {
  expect(isUnreachable(new KjboxError('gen_unavailable', 503, 5, { error: 'gen_unavailable' }))).toBe(true);
  expect(isUnreachable(unreachable())).toBe(true);
  expect(isUnreachable(new KjboxError('internal', 500, undefined, { error: 'internal' }))).toBe(false);
  expect(isUnreachable(new CancelledError())).toBe(false);
  const abort = new Error('aborted');
  abort.name = 'AbortError';
  expect(isUnreachable(abort)).toBe(false);
});

it('unreachable retries back off 15 s, 30 s, then 60 s (capped)', () => {
  Object.assign(nightPoll, DEFAULT_POLL);
  const e = unreachable();
  expect(nextPollDelay(15_000, 1, e)).toBe(15_000);
  expect(nextPollDelay(15_000, 2, e)).toBe(30_000);
  expect(nextPollDelay(15_000, 3, e)).toBe(60_000);
  expect(nextPollDelay(15_000, 9, e)).toBe(60_000);
  expect(nextPollDelay(15_000, 0, null)).toBe(15_000);
  expect(nextPollDelay(15_000, 1, new KjboxError('rate_limited', 429, 40))).toBe(40_000);
  expect(nextPollDelay(15_000, 1, new KjboxError('not_open', 403))).toBe(false);
  expect(nextPollDelay(15_000, 1, new KjboxError('night_changed', 409))).toBe(false);
  // retry_after wins over a shorter backoff step (a 503 gen_unavailable carries one).
  expect(nextPollDelay(15_000, 1, new KjboxError('gen_unavailable', 503, 90, { error: 'gen_unavailable' }))).toBe(90_000);
  expect(nextPollDelay(15_000, 3, new KjboxError('gen_unavailable', 503, 5, { error: 'gen_unavailable' }))).toBe(60_000);
});

it('polls /me every 15 s, /now and /rotation every 30 s, /night every 60 s while paused', () => {
  expect(DEFAULT_POLL).toMatchObject({ meMs: 15_000, nowMs: 30_000, rotationMs: 30_000, closedMs: 60_000 });
});

it('backs off while unreachable: fewer polls than the normal interval', async () => {
  Object.assign(nightPoll, { meMs: 20, backoffMs: [20, 80, 400] });
  api.getMe.mockRejectedValue(unreachable());
  show();
  await screen.findByTestId('tonight-unreachable');
  await sleep(300);
  // 20 ms polling would be ~15 calls; backoff gives 1 + 20 + 80 (+ 400 pending) ≈ 3–4.
  expect(api.getMe.mock.calls.length).toBeGreaterThanOrEqual(3);
  expect(api.getMe.mock.calls.length).toBeLessThanOrEqual(5);
});

it('rotation keeps data on 304', async () => {
  nightPoll.rotationMs = 30;
  api.getRotation.mockResolvedValueOnce({ etag: '"7"', data: rotationResult([entry(1), entry(2)]) });
  api.getRotation.mockResolvedValue({ notModified: true });
  show();
  expect(await screen.findByTestId('tonight-rotation-502')).toBeTruthy();
  await waitFor(() => expect(api.getRotation.mock.calls.length).toBeGreaterThanOrEqual(3));
  // Each refetch sends the ETag back, and the rows stay.
  expect(api.getRotation).toHaveBeenLastCalledWith('2121', '"7"', NIGHT_ID);
  expect(screen.getByTestId('tonight-rotation-501')).toBeTruthy();
  expect(screen.getByTestId('tonight-rotation-502')).toBeTruthy();
  expect(screen.queryByTestId('tonight-rotation-empty')).toBeNull();
});

it('unlinked identity hint shown only when count > 0', async () => {
  const { unmount } = show();
  await screen.findByTestId('tonight-status-tile');
  expect(screen.queryByTestId('tonight-unlinked-hint')).toBeNull();
  unmount();

  api.getMe.mockResolvedValue(me({ songs: [song()], unlinked_identity_entries: 2 }));
  show();
  expect(await screen.findByTestId('tonight-unlinked-hint')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tonight-unlinked-open'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://sing.nomadkaraoke.com/?t=2121');
});

const notOpen = () => new KjboxError('not_open', 403, undefined, { error: 'not_open' });
const closedNight = (reason: 'closed' | 'no_night' | 'bad_code', footer_message?: string) =>
  ({ api_version: '1.0', open: false, error: 'not_open', reason, ...(footer_message ? { footer_message } : {}) }) as const;

describe('ruling E4-R1/R6: night_changed or a dead code ends the night; paused requests keep it', () => {
  it('409 night_changed from /me ends the night and stops polling', async () => {
    nightPoll.meMs = 20;
    api.getMe.mockRejectedValue(new KjboxError('night_changed', 409, undefined, { error: 'night_changed', night_id: 'bbbbbbbbbbbbbbbb' }));
    show();
    await waitFor(() => expect(useNightStore.getState().active).toBeNull());
    const calls = api.getMe.mock.calls.length;
    await sleep(150);
    expect(api.getMe).toHaveBeenCalledTimes(calls);
  });

  it('403 not_open from /me, then /night bad_code: ends the night and stops polling', async () => {
    nightPoll.meMs = 20;
    api.getMe.mockRejectedValue(notOpen());
    api.getNight.mockResolvedValueOnce(nightOpen()).mockResolvedValue(closedNight('bad_code'));
    show();
    await waitFor(() => expect(useNightStore.getState().active).toBeNull());
    const calls = api.getMe.mock.calls.length;
    await sleep(150);
    expect(api.getMe).toHaveBeenCalledTimes(calls);
  });

  it('403 not_open from /me, /night closed: keeps the night with the host message, polls /night at 60 s, resumes on reopen', async () => {
    Object.assign(nightPoll, { meMs: 20, closedMs: 40 });
    api.getMe.mockResolvedValueOnce(me({ songs: [song({ request: { id: 3, song_title: 'Starlight' } })] }));
    api.getMe.mockRejectedValue(notOpen());
    api.getNight.mockResolvedValueOnce(nightOpen()).mockResolvedValue(closedNight('closed', 'Back at 9'));
    show();
    expect(await screen.findByTestId('tonight-closed')).toHaveTextContent(/Back at 9/);
    expect(useNightStore.getState().active).not.toBeNull();
    // Last songs stay, read-only; /me polling stopped; /night keeps being asked on the paused interval.
    expect(screen.getByTestId('tonight-song-r3')).toBeTruthy();
    expect(screen.queryByTestId('tonight-song-cancel-r3')).toBeNull();
    const meCalls = api.getMe.mock.calls.length;
    const nightCalls = api.getNight.mock.calls.length;
    await sleep(200);
    expect(api.getMe).toHaveBeenCalledTimes(meCalls);
    expect(api.getNight.mock.calls.length).toBeGreaterThanOrEqual(nightCalls + 2);
    expect(api.getNight.mock.calls.length).toBeLessThanOrEqual(nightCalls + 7);

    // Requests reopen on the same night: /me resumes and its regular polling comes back.
    api.getMe.mockResolvedValue(me({ songs: [song({ request: { id: 3, song_title: 'Starlight' } })] }));
    api.getNight.mockResolvedValue(nightOpen());
    // Booleans, not element matchers: a failing matcher pretty-prints the whole fiber (seconds per retry).
    await waitFor(() => expect(screen.queryByTestId('tonight-closed') === null).toBe(true));
    await waitFor(() => expect(screen.queryByTestId('tonight-song-cancel-r3') !== null).toBe(true));
    const resumed = api.getMe.mock.calls.length;
    await waitFor(() => expect(api.getMe.mock.calls.length).toBeGreaterThan(resumed + 1));
    expect(useNightStore.getState().active).not.toBeNull();
  });

  it('/night no_night is treated like closed (ruling E4-R7): the night is kept', async () => {
    api.getMe.mockRejectedValue(notOpen());
    api.getNight.mockResolvedValue(closedNight('no_night'));
    show();
    expect(await screen.findByTestId('tonight-closed')).toBeTruthy();
    expect(useNightStore.getState().active).not.toBeNull();
    expect(screen.queryByTestId('tonight-error')).toBeNull();
  });

  it('GET /night says the code is no longer valid', async () => {
    api.getNight.mockResolvedValue(closedNight('bad_code'));
    show();
    await waitFor(() => expect(useNightStore.getState().active).toBeNull());
  });

  it('GET /night reports another night id', async () => {
    api.getNight.mockResolvedValue(nightOpen({ night_id: 'cccccccccccccccc' }));
    show();
    await waitFor(() => expect(useNightStore.getState().active).toBeNull());
  });

  it('requests closed by the host keeps the night and shows the host message', async () => {
    api.getNight.mockResolvedValue(closedNight('closed', 'Back at 9'));
    show();
    expect(await screen.findByTestId('tonight-closed')).toHaveTextContent(/Back at 9/);
    expect(useNightStore.getState().active).not.toBeNull();
  });
});

describe('ruling E4-R3: polls only while focused, foregrounded and not editing', () => {
  it('pauses while editing and refreshes at once when editing ends', async () => {
    nightPoll.meMs = 25;
    show();
    await waitFor(() => expect(api.getMe.mock.calls.length).toBeGreaterThanOrEqual(2));
    act(() => useEditingStore.getState().setEditing(true));
    await sleep(30);
    const calls = api.getMe.mock.calls.length;
    await sleep(150);
    expect(api.getMe).toHaveBeenCalledTimes(calls);
    act(() => useEditingStore.getState().setEditing(false));
    await waitFor(() => expect(api.getMe.mock.calls.length).toBeGreaterThan(calls));
  });

  it('does not poll while the tab is not focused', async () => {
    nightPoll.meMs = 25;
    show(false);
    await waitFor(() => expect(api.getMe).toHaveBeenCalledTimes(1));
    await sleep(150);
    expect(api.getMe).toHaveBeenCalledTimes(1);
  });
});

it('dismissing a host-removed song hides it for the rest of the night', async () => {
  api.getMe.mockResolvedValue(me({ songs: [song({ removed: true, request: { id: 9 } }), song({ request: { id: 10 } })] }));
  const { unmount } = show();
  fireEvent.press(await screen.findByTestId('tonight-song-dismiss-r9'));
  expect(screen.queryByTestId('tonight-song-r9')).toBeNull();
  expect(screen.getByTestId('tonight-song-r10')).toBeTruthy();
  unmount();
  show();
  await screen.findByTestId('tonight-song-r10');
  expect(screen.queryByTestId('tonight-song-r9')).toBeNull();
});

describe('night home layout (Phase 7)', () => {
  /** The order the listed testIDs come in, reading the rendered tree top to bottom. */
  const orderOf = (ids: string[]) => {
    const seen = screen.UNSAFE_root.findAll((n) => typeof n.props.testID === 'string').map((n) => n.props.testID as string);
    return [...ids].sort((a, b) => seen.indexOf(a) - seen.indexOf(b));
  };

  it('reads: status hero, now on stage, Your songs, the rotation, then options, sung and venue', async () => {
    api.getMe.mockResolvedValue(
      me({
        songs: [song({ request: { song_title: 'Starlight' }, estimate: at(4, 900) })],
        sung_tonight: [song({ performed: true, request: { song_title: 'Earlier' } })],
      }),
    );
    api.getNight.mockResolvedValue(nightOpen({ footer_message: 'Be kind' }));
    show();
    await screen.findByTestId('tonight-venue');
    await screen.findByTestId('tonight-rotation-502');
    const ids = ['tonight-status-tile', 'tonight-stage-tile', 'tonight-your-songs', 'tonight-rotation', 'tonight-rotation-502', 'tonight-my-night', 'tonight-sung', 'tonight-venue'];
    expect(orderOf(ids)).toEqual(ids);
  });

  it('the hero and the first row do not repeat each other: the row has the title, the hero the status', async () => {
    const first = song({ request: { song_title: 'Starlight', linked_entry_id: 77 }, estimate: at(4, 900) });
    const second = song({ request: { song_title: 'Uprising' }, estimate: at(9, 2400) });
    api.getMe.mockResolvedValue(me({ songs: [first, second], next: { entry_id: 77, position: 4, eta_s: 900, range_low_s: 0, range_high_s: 1200 } }));
    show();
    expect(await screen.findByTestId('tonight-status-place')).toHaveTextContent('#4');
    expect(screen.getByTestId('tonight-status-wait')).toHaveTextContent('about 15 min');
    expect(screen.queryByTestId('tonight-status-song')).toBeNull();
    expect(screen.getAllByText(by('Starlight'))).toHaveLength(1);
    expect(screen.queryByTestId(`tonight-song-status-r${first.request.id}`)).toBeNull();
    expect(screen.queryByText(/#4 in line/)).toBeNull();
    expect(screen.getByTestId(`tonight-song-status-r${second.request.id}`)).toHaveTextContent(/#9 in line/);
  });

  it('a make-it keeps its own longer status under the hero', async () => {
    const making = song({ make: 'review', gen_job_id: 'j1', request: { song_title: 'Starlight', source_type: 'make', linked_entry_id: null } });
    api.getMe.mockResolvedValue(me({ songs: [making], next: null }));
    show();
    expect(await screen.findByTestId('tonight-status-making')).toBeTruthy();
    expect(screen.getByTestId(`tonight-song-status-r${making.request.id}`)).toHaveTextContent(/lyrics sync review/);
    expect(screen.getByTestId('tonight-status-song')).toHaveTextContent(by('Starlight'));
  });

  it('"Request a song" is pinned under the list (not in it), and hidden while reordering or read-only', async () => {
    const onRequest = jest.fn();
    api.getMe.mockResolvedValue(me({ songs: [song({ estimate: at(3) }), song({ estimate: at(5) })] }));
    renderTonight(<NightScreen night={night} focused onRequest={onRequest} />);
    const request = await screen.findByTestId('tonight-request');
    const list = screen.getByTestId('tonight-night-list');
    let n: { parent: unknown } | null = request as unknown as { parent: unknown };
    let inList = false;
    while (n) {
      if (n === (list as unknown)) inList = true;
      n = n.parent as { parent: unknown } | null;
    }
    expect(inList).toBe(false);
    fireEvent.press(request);
    expect(onRequest).toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('tonight-reorder'));
    expect(await screen.findByTestId('tonight-reorder-save')).toBeTruthy();
    expect(screen.queryByTestId('tonight-request')).toBeNull();
    fireEvent.press(screen.getByTestId('tonight-reorder-cancel'));
    expect(await screen.findByTestId('tonight-request')).toBeTruthy();
  });

  it('no pinned Request while the box is unreachable or requests are paused', async () => {
    nightPoll.meMs = 30;
    api.getMe.mockResolvedValueOnce(me({ songs: [song({ estimate: at(4) })] }));
    api.getMe.mockRejectedValue(unreachable());
    show();
    expect(await screen.findByTestId('tonight-unreachable')).toBeTruthy();
    expect(screen.queryByTestId('tonight-request')).toBeNull();
  });

  it('the options are flat labelled rows in one group, none of them a primary button', async () => {
    show();
    const group = await screen.findByTestId('tonight-my-night');
    expect(screen.getByText('Your night')).toBeTruthy();
    for (const id of ['tonight-edit-name', 'tonight-phone-add', 'tonight-friend-open']) {
      const row = screen.getByTestId(id);
      expect(row.props.accessibilityRole).toBe('button');
      expect(row.props.className).not.toContain('bg-primary');
      expect(row.props.className).toContain('min-h-12');
    }
    expect(screen.getByTestId('tonight-phone-add')).toHaveTextContent("Text me when I'm up");
    expect(screen.getByTestId('tonight-friend-open')).toHaveTextContent('Song for a friend');
    expect(group).toBeTruthy();
  });

  it('shows no "Updated" line while the data is fresh, and Refresh sits in the title row', async () => {
    show();
    await screen.findByTestId('tonight-your-songs');
    expect(screen.queryByTestId('tonight-freshness')).toBeNull();
    const titleRow = within(screen.getByTestId('tonight-title-row'));
    expect(titleRow.getByTestId('tonight-night-title')).toBeTruthy();
    const refresh = titleRow.getByTestId('tonight-refresh');
    api.getMe.mockClear();
    fireEvent.press(refresh);
    await waitFor(() => expect(api.getMe).toHaveBeenCalled());
  });
});

describe('keep the screen awake near the turn (never all night)', () => {
  const awake = jest.requireMock<{ activateKeepAwakeAsync: jest.Mock; deactivateKeepAwake: jest.Mock }>('expo-keep-awake');
  const far = () => me({ songs: [song({ estimate: at(8, 2400) })], next: { entry_id: 1, position: 8, eta_s: 2400, range_low_s: 0, range_high_s: 3000 } });
  const near = (position = 3) => me({ songs: [song({ estimate: at(position, 300) })], next: { entry_id: 1, position, eta_s: 300, range_low_s: 0, range_high_s: 600 } });

  it('stays off further back in line', async () => {
    api.getMe.mockResolvedValue(far());
    show();
    await screen.findByTestId('tonight-status-tile');
    await sleep(20);
    expect(awake.activateKeepAwakeAsync).not.toHaveBeenCalled();
  });

  it('turns on at 3 or fewer from the mic while the tab is focused, and lets go when it loses focus', async () => {
    api.getMe.mockResolvedValue(near(3));
    const view = show();
    await screen.findByTestId('tonight-status-tile');
    await waitFor(() => expect(awake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1));
    expect(awake.deactivateKeepAwake).not.toHaveBeenCalled();
    view.rerender(<NightScreen night={night} focused={false} />);
    await waitFor(() => expect(awake.deactivateKeepAwake).toHaveBeenCalledTimes(1));
    expect(awake.activateKeepAwakeAsync.mock.calls[0]![0]).toBe(awake.deactivateKeepAwake.mock.calls[0]![0]);
  });

  it('on stage counts; an unfocused tab never holds the screen', async () => {
    api.getMe.mockResolvedValue(me({ songs: [song({ estimate: at(1, 0, true) })] }));
    const view = show(false);
    await screen.findByTestId('tonight-status-tile');
    await sleep(20);
    expect(awake.activateKeepAwakeAsync).not.toHaveBeenCalled();
    view.rerender(<NightScreen night={night} focused />);
    await waitFor(() => expect(awake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1));
    view.unmount();
    await waitFor(() => expect(awake.deactivateKeepAwake).toHaveBeenCalledTimes(1));
  });

  it('lets go when the box goes out of reach: a cached "near the mic" never holds the screen', async () => {
    api.getMe.mockResolvedValue(near(2));
    show();
    await screen.findByTestId('tonight-status-tile');
    await waitFor(() => expect(awake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1));
    api.getMe.mockRejectedValue(unreachable());
    fireEvent.press(screen.getByTestId('tonight-refresh'));
    expect(await screen.findByTestId('tonight-unreachable')).toBeTruthy();
    await waitFor(() => expect(awake.deactivateKeepAwake).toHaveBeenCalledTimes(1));
    expect(awake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1);
  });

  it('lets go while requests are paused (read-only night)', async () => {
    api.getMe.mockResolvedValue(near(2));
    show();
    await screen.findByTestId('tonight-status-tile');
    await waitFor(() => expect(awake.activateKeepAwakeAsync).toHaveBeenCalledTimes(1));
    api.getMe.mockRejectedValue(new KjboxError('not_open', 403));
    api.getNight.mockResolvedValue({ ...nightOpen(), open: false } as never);
    fireEvent.press(screen.getByTestId('tonight-refresh'));
    await waitFor(() => expect(awake.deactivateKeepAwake).toHaveBeenCalledTimes(1));
  });

  it('the rule: focused, foreground, near the turn, live night, a fresh successful /me', () => {
    const ok = { focused: true, foreground: true, nearTurn: true, readOnly: false, failed: false, updatedAt: 1_000_000, now: 1_010_000 };
    expect(keepAwakeNow(ok)).toBe(true);
    expect(keepAwakeNow({ ...ok, focused: false })).toBe(false);
    expect(keepAwakeNow({ ...ok, foreground: false })).toBe(false);
    expect(keepAwakeNow({ ...ok, nearTurn: false })).toBe(false);
    expect(keepAwakeNow({ ...ok, readOnly: true })).toBe(false);
    expect(keepAwakeNow({ ...ok, failed: true })).toBe(false);
    expect(keepAwakeNow({ ...ok, updatedAt: 0 })).toBe(false);
    // Over a minute old (polling stopped): stale.
    expect(keepAwakeNow({ ...ok, now: ok.updatedAt + 61_000 })).toBe(false);
    expect(keepAwakeNow({ ...ok, now: ok.updatedAt + 59_000 })).toBe(true);
  });
});
