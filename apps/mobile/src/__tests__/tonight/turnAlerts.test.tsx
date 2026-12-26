import * as kjbox from '@nomad/api-kjbox';
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';

import { useAuth } from '../../auth/store';
import { appStorage } from '../../storage';
import { useNightStore, type NomadNight } from '../../tonight/nightStore';
import { NightScreen } from '../../tonight/nomad/NightScreen';
import { nightPoll } from '../../tonight/nomad/queries';
import { TurnTakeoverHost } from '../../tonight/nomad/TurnTakeover';
import { turnAlertTiming, turnOf, useTurnAlerts, useTurnStore } from '../../tonight/nomad/useTurnAlerts';
import { at, me, nightOpen, nowResult, renderTonight, rotationResult, song } from '../../test-utils/tonightFixtures';

jest.mock('@nomad/api-kjbox', () => ({
  ...jest.requireActual('@nomad/api-kjbox'),
  getMe: jest.fn(),
  getNow: jest.fn(),
  getRotation: jest.fn(),
  getNight: jest.fn(),
}));
const api = kjbox as jest.Mocked<typeof kjbox>;
const haptic = Haptics.notificationAsync as jest.Mock;
const NIGHT = 'aaaaaaaaaaaaaaaa';

const next = (position: number, entryId = 501) => ({ entry_id: entryId, position, eta_s: 0, range_low_s: 0, range_high_s: 0 });
const mine = (entryId = 501, title = 'Starlight', estimate = at(1)) =>
  song({ request: { song_title: title, linked_entry_id: entryId }, estimate });

// react-native's jest setup mocks AppState.addEventListener; its calls hold the listeners.
const emit = (s: AppStateStatus) =>
  act(() => {
    (AppState as { currentState: AppStateStatus }).currentState = s;
    (AppState.addEventListener as jest.Mock).mock.calls
      .filter(([type]) => type === 'change')
      .forEach(([, fn]) => (fn as (x: AppStateStatus) => void)(s));
  });

beforeEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  appStorage.clearAll();
  (AppState as { currentState: AppStateStatus }).currentState = 'active';
  Object.assign(turnAlertTiming, { bannerMs: 10_000, buzzes: 3, buzzGapMs: 450 });
  useTurnStore.setState({ banner: null, takeover: null, held: false, name: null });
});

type Props = { m: kjbox.MeResult | undefined; at?: number };
/** `at` = the query's dataUpdatedAt (default: just received). */
const hook = (initial: kjbox.MeResult | undefined, userKey = 'u1', nightId = NIGHT, at?: number) =>
  renderHook(({ m, at: when }: Props) => useTurnAlerts(m, when ?? Date.now(), userKey, nightId), { initialProps: { m: initial, at } as Props });

describe('useTurnAlerts', () => {
  it('alerts fire once per transition (up next, then on stage), never again for the same entry and state', () => {
    const { result, rerender } = hook(me({ songs: [mine(501, 'Starlight', at(3))], next: next(3) }));
    expect(haptic).not.toHaveBeenCalled();
    expect(result.current.alert).toBeNull();

    rerender({ m: me({ songs: [mine(501, 'Starlight', at(1))], next: next(1) }) });
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
    expect(result.current.alert).toEqual({ state: 'up_next', title: 'Starlight', artist: 'Muse' });

    // Polls with the same state: no repeat.
    rerender({ m: me({ songs: [mine(501, 'Starlight', at(1))], next: next(1) }) });
    expect(haptic).toHaveBeenCalledTimes(1);

    rerender({ m: me({ songs: [mine(501, 'Starlight', at(1, 0, true))], next: null }) });
    expect(haptic).toHaveBeenCalledTimes(2);
    // "You're on" is the takeover, not the one-line banner.
    expect(result.current.takeover).toEqual({ state: 'now_singing', title: 'Starlight', artist: 'Muse' });
    expect(result.current.alert).toBeNull();

    // Back to "up next" for the same entry (a host shuffle) doesn't alert twice.
    rerender({ m: me({ songs: [mine(501, 'Starlight', at(1))], next: next(1) }) });
    expect(haptic).toHaveBeenCalledTimes(2);

    // No longer on stage: the takeover goes with the state.
    expect(result.current.takeover).toBeNull();

    // The next song (another entry) alerts again.
    rerender({ m: me({ songs: [mine(777, 'Uprising', at(1))], next: next(1, 777) }) });
    expect(haptic).toHaveBeenCalledTimes(3);
  });

  it('no alert when backgrounded; on return only fresh /me data alerts, never the stale cache', () => {
    (AppState as { currentState: AppStateStatus }).currentState = 'background';
    const m = me({ songs: [mine()], next: next(1) });
    const stale = Date.now() - 60_000;
    const { result, rerender } = hook(m, 'u1', NIGHT, stale);
    expect(haptic).not.toHaveBeenCalled();
    expect(result.current.alert).toBeNull();
    emit('active');
    // The cached /me is from before the return: no buzz.
    expect(haptic).not.toHaveBeenCalled();
    expect(result.current.alert).toBeNull();
    // The refetch on return lands: the turn still holds, so it alerts.
    rerender({ m, at: Date.now() + 1 });
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(result.current.alert?.state).toBe('up_next');
  });

  it('a turn in data fetched before backgrounding does not alert after the return', () => {
    const { rerender } = hook(me({ songs: [mine(501, 'Starlight', at(3))], next: next(3) }), 'u1', NIGHT, Date.now());
    const before = Date.now();
    emit('background');
    emit('active');
    // Same old dataUpdatedAt, but now showing up next (e.g. a re-render with older cached data).
    rerender({ m: me({ songs: [mine()], next: next(1) }), at: before - 1 });
    expect(haptic).not.toHaveBeenCalled();
  });

  it('the fired set survives a restart, per user and night (ruling E10-R3)', () => {
    const m = me({ songs: [mine()], next: next(1) });
    hook(m).unmount();
    expect(haptic).toHaveBeenCalledTimes(1);
    hook(m).unmount();
    expect(haptic).toHaveBeenCalledTimes(1);
    hook(m, 'u2').unmount();
    expect(haptic).toHaveBeenCalledTimes(2);
    hook(m, 'u1', 'bbbbbbbbbbbbbbbb').unmount();
    expect(haptic).toHaveBeenCalledTimes(3);
  });

  it('place 2 while someone is on stage is "up next" (the box\'s Up Next), not while the stage is empty', () => {
    const at2 = me({ songs: [mine(501, 'Starlight', at(2))], next: next(2) });
    expect(turnOf(at2)).toBeNull();
    expect(turnOf(at2, true)?.state).toBe('up_next');
    const { result } = renderHook(() => useTurnAlerts(at2, Date.now(), 'u1', NIGHT, true));
    expect(result.current.alert?.state).toBe('up_next');
    expect(haptic).toHaveBeenCalledTimes(1);
  });

  it("a friend's song on stage is not the singer's turn", () => {
    const friend = song({ owner: 'friend', request: { linked_entry_id: 9, for_friend: true }, estimate: at(1, 0, true) });
    expect(turnOf(me({ songs: [friend] }))).toBeNull();
    hook(me({ songs: [friend] }));
    expect(haptic).not.toHaveBeenCalled();
  });

  it('the banner hides after its time', async () => {
    turnAlertTiming.bannerMs = 30;
    const { result } = hook(me({ songs: [mine()], next: next(1) }));
    expect(result.current.alert).not.toBeNull();
    await waitFor(() => expect(result.current.alert === null).toBe(true));
  });

  it('"you\'re on" buzzes three times, "up next" once; the takeover stays until OK', async () => {
    Object.assign(turnAlertTiming, { buzzGapMs: 20 });
    const { result } = hook(me({ songs: [mine(501, 'Starlight', at(1, 0, true))], next: null }));
    expect(haptic).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(haptic).toHaveBeenCalledTimes(3));
    await act(() => new Promise<void>((r) => setTimeout(r, 80)));
    expect(haptic).toHaveBeenCalledTimes(3);
    // Unlike the banner, it does not time out.
    turnAlertTiming.bannerMs = 10;
    await act(() => new Promise<void>((r) => setTimeout(r, 40)));
    expect(result.current.takeover?.state).toBe('now_singing');
    act(() => result.current.dismissTakeover());
    expect(result.current.takeover).toBeNull();
  });

  it('a haptics failure never breaks the alert', () => {
    haptic.mockRejectedValueOnce(new Error('no engine'));
    const { result } = hook(me({ songs: [mine()], next: next(1) }));
    expect(result.current.alert?.state).toBe('up_next');
  });
});

describe('night screen banner', () => {
  let night: NomadNight;
  beforeEach(() => {
    Object.assign(nightPoll, { meMs: 60_000, nowMs: 60_000, rotationMs: 60_000, nightMs: 60_000 });
    useAuth.setState({ state: { status: 'signedIn', session: { token: 't', email: 'sam@example.com', createdAt: 0 } } });
    useNightStore.getState().rehydrate('sam@example.com');
    useNightStore.getState().joinNomad('2121', NIGHT, 'Sam');
    night = useNightStore.getState().current() as NomadNight;
    api.getNow.mockResolvedValue(nowResult());
    api.getRotation.mockResolvedValue({ etag: '"1"', data: rotationResult([]) });
    api.getNight.mockResolvedValue(nightOpen({ night_id: NIGHT }));
  });

  it('shows "up next" with the song, and dismisses', async () => {
    api.getMe.mockResolvedValue(me({ songs: [mine()], next: next(1) }));
    renderTonight(<NightScreen night={night} focused />);
    expect(await screen.findByTestId('tonight-turn-banner')).toBeTruthy();
    expect(screen.getByTestId('tonight-turn-banner-text')).toHaveTextContent(/You're up next: .*Starlight.* by .*Muse.*\. Get ready!/);
    fireEvent.press(screen.getByTestId('tonight-turn-banner-dismiss'));
    await waitFor(() => expect(screen.queryByTestId('tonight-turn-banner') === null).toBe(true));
  });

  it('the banner stays on screen, not inside the list (it never scrolls away; UX review)', async () => {
    api.getMe.mockResolvedValue(me({ songs: [mine()], next: next(1) }));
    renderTonight(<NightScreen night={night} focused />);
    const banner = await screen.findByTestId('tonight-turn-banner');
    const list = screen.getByTestId('tonight-night-list');
    let n: { parent: unknown } | null = banner as unknown as { parent: unknown };
    let inList = false;
    while (n) {
      if (n === (list as unknown)) inList = true;
      n = n.parent as { parent: unknown } | null;
    }
    expect(inList).toBe(false);
  });

  it('the banner lies over the screen and takes no room in the layout (nothing moves when it appears)', async () => {
    api.getMe.mockResolvedValue(me({ songs: [mine()], next: next(1) }));
    renderTonight(<NightScreen night={night} focused />);
    await screen.findByTestId('tonight-turn-banner');
    const layer = screen.getByTestId('tonight-turn-banner-layer');
    expect(layer.props.className).toContain('absolute');
    expect(within(layer).getByTestId('tonight-turn-banner')).toBeTruthy();
  });

  it('"You\'re on" takes the whole screen with the song and the name, is announced, and stays until OK', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    api.getMe.mockResolvedValue(me({ me: { name: 'Sam', phone: null, photo_consent: null, instagram: null }, songs: [mine(501, 'Starlight', at(1, 0, true))], next: null }));
    renderTonight(
      <>
        <NightScreen night={night} focused />
        <TurnTakeoverHost />
      </>,
    );
    const takeover = await screen.findByTestId('tonight-takeover');
    expect(takeover.props.accessibilityRole).toBe('alert');
    expect(takeover.props.accessibilityViewIsModal).toBe(true);
    expect(takeover.props.className).toContain('absolute inset-0');
    expect(screen.getByTestId('tonight-takeover-title')).toHaveTextContent("You're on!");
    expect(screen.getByTestId('tonight-takeover-song')).toHaveTextContent('Starlight');
    expect(screen.getByTestId('tonight-takeover-name')).toHaveTextContent(/Singing as .*Sam/);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/You're on! Time to sing .*Starlight/));
    // Not the one-line banner, and not a Modal.
    expect(screen.queryByTestId('tonight-turn-banner', { includeHiddenElements: true })).toBeNull();
    await act(() => new Promise<void>((r) => setTimeout(r, 60)));
    expect(screen.getByTestId('tonight-takeover')).toBeTruthy();
    fireEvent.press(screen.getByTestId('tonight-takeover-ok'));
    expect(screen.queryByTestId('tonight-takeover')).toBeNull();
    announce.mockRestore();
  });

  it('the takeover goes when the singer is no longer on stage, and never shows while the survey is open', async () => {
    api.getMe.mockResolvedValue(me({ songs: [mine(501, 'Starlight', at(1, 0, true))], next: null }));
    const view = renderTonight(
      <>
        <NightScreen night={night} focused />
        <TurnTakeoverHost />
      </>,
    );
    expect(await screen.findByTestId('tonight-takeover')).toBeTruthy();
    act(() => useTurnStore.setState({ held: true }));
    expect(screen.queryByTestId('tonight-takeover')).toBeNull();
    act(() => useTurnStore.setState({ held: false }));
    expect(screen.getByTestId('tonight-takeover')).toBeTruthy();
    // The song ends: /me no longer has the singer on stage.
    api.getMe.mockResolvedValue(me({ songs: [] }));
    await act(async () => view.client.invalidateQueries());
    // (A generous wait: with every suite running in parallel the refetched /me took over a second to reach the screen.)
    await waitFor(() => expect(screen.queryByTestId('tonight-takeover')).toBeNull(), { timeout: 5000 });
  });

  it('no banner while further back in line', async () => {
    api.getMe.mockResolvedValue(me({ songs: [mine(501, 'Starlight', at(4))], next: next(4) }));
    renderTonight(<NightScreen night={night} focused />);
    expect(await screen.findByTestId('tonight-status-tile')).toBeTruthy();
    expect(screen.queryByTestId('tonight-turn-banner')).toBeNull();
    expect(haptic).not.toHaveBeenCalled();
  });
});
