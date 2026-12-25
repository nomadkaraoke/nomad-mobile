// discoverRecs: the Discover tab's recommendations (Task E6, spec §8.1).
import * as decide from '@nomad/api-decide';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { Modal, Share, View } from 'react-native';
import { useNightStore } from '../tonight/nightStore';

import { useAuth } from '../auth/store';
import { noteSignInFinished, resetQuizAutoOpen } from '../discover/quizAutoOpen';
import { clearRecsSnapshot } from '../discover/recsSnapshot';
import { appStorage } from '../storage';
import { useLovedOverrides } from '../me/lovedOverrides';
import { useMeOutbox } from '../me/meOutbox';
import { useLibraryFilter } from '../find/library';
import { resetSearchCacheForTests } from '../find/useSearch';
import { useMakeIntent } from '../make/intentStore';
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
  exchangeAppleToken: jest.fn(),
}));
jest.mock('../config', () => ({
  ...jest.requireActual('../config'),
  APPLE_SIGNIN_ENABLED: true,
  fakeSocialEnabled: jest.fn(() => false),
}));
const config = jest.requireMock('../config') as { fakeSocialEnabled: jest.Mock };

const api = decide as jest.Mocked<typeof decide>;
const searchSongs = decide.searchSongs as jest.Mock;
const popularSongs = decide.popularSongs as jest.Mock;
const getRecs = decide.getRecommendationsV2 as jest.Mock;

type Song = decide.RecSong;
const song = (artist: string, title: string, over: Partial<Song> = {}): Song => ({
  song_key: `${artist.toLowerCase()}|${title.toLowerCase()}`,
  artist,
  title,
  reason: '',
  reason_type: 'crowd_pleaser',
  reason_artist: null,
  score: 1,
  has_karaoke_version: true,
  karaoke: { community: false, commercial: true, karafun: false, brand_count: 1 },
  facets: {
    decade: '2000s',
    genres: ['rock'],
    mood: null,
    energy: null,
    lead_gender: null,
    duration_ms: null,
    popularity: 50,
    is_classic: false,
    explicit: false,
  },
  ...over,
});
const section = (id: string, key: string, songs: Song[], params: Record<string, string> = {}): decide.RecSection => ({
  id,
  title_key: `recs.section.${key}.title`,
  reason_key: `recs.section.${key}.reason`,
  title_params: params,
  songs,
});
const recs = (sections: decide.RecSection[], over: Partial<decide.RecommendationsV2Response> = {}) => ({
  sections,
  filters_applied: {},
  next_cursor: null,
  has_profile: true,
  catalog_run: 'r1',
  ...over,
});

const FULL = recs([
  section('songs_you_know', 'songs_you_know', [
    song('Muse', 'Starlight', {
      reason_type: 'known_song',
      karaoke: { community: true, commercial: true, karafun: true, brand_count: 3 },
    }),
  ]),
  section('because_the killers', 'because', [song('Keane', 'Invented Song', { reason_type: 'similar_artist', reason_artist: 'The Killers' })], {
    artist: 'The Killers',
  }),
  section('crowd_pleasers', 'crowd_pleasers', [song('Band A', 'Song A'), song('Band B', 'Song B')]),
  section('make_it', 'make_it', [
    song('Strokes', 'Machu Picchu', { reason_type: 'make_it', has_karaoke_version: false }),
  ]),
]);

const group = (artist: string, title: string) => ({
  song_key: `${artist.toLowerCase()}|${title.toLowerCase()}`,
  artist,
  title,
  version_count: 2,
  versions: [],
});
const NONE = { status: 'none', kind: null, best: null, candidates: [] };

const routes = () => ({
  ...appRoutes(),
  'make/new': () => <View testID="make-stub" />,
  'song/[id]': () => <View testID="song-stub" />,
});
const open = () => renderRouter(routes(), { initialUrl: '/discover' });

const warming = () => new decide.ApiError(503, 'warming_up');

beforeEach(async () => {
  jest.clearAllMocks();
  resetSearchCacheForTests();
  resetQuizAutoOpen();
  config.fakeSocialEnabled.mockReturnValue(false);
  appStorage.getAllKeys().filter((k) => k.startsWith('discover.quizAutoOpened')).forEach((k) => appStorage.remove(k));
  clearRecsSnapshot(); // each test starts with no last picks to show while loading
  await useAuth.getState().signOut();
  useLovedOverrides.getState().clear();
  useMeOutbox.getState().rehydrate(null);
  act(() => useLibraryFilter.getState().set('any'));
  gen.getMe.mockResolvedValue({ email: 'me@example.com', credits: 3 } as never);
  popularSongs.mockResolvedValue([group('Lionel Richie', 'Hello')]);
  searchSongs.mockResolvedValue({ identification: NONE, groups: [group('Adele', 'Hello')], index: { run: 'r', built_at: 1 }, sid: 's' });
  getRecs.mockResolvedValue(FULL);
});
afterEach(() => {
  jest.useRealTimers();
});

const signIn = () => act(() => useAuth.getState().signInWithSession(session()));

describe('discoverRecs', () => {
  it('signed out shows sign-in card and popular list', async () => {
    const app = open();
    expect(await screen.findByTestId('discover-signin-card')).toBeTruthy();
    // The card leads with what you get, not with the ask.
    expect(screen.getByText("Find songs you'll love singing")).toBeTruthy();
    expect(screen.getByTestId('discover-signin')).toHaveTextContent('Get my picks');
    expect(await screen.findByText('Lionel Richie')).toBeTruthy();
    expect(screen.getByTestId('library-filter')).toBeTruthy();
    expect(getRecs).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('discover-signin'));
    await waitFor(() => expect(app.getPathname()).toBe('/sign-in'));
    expect(app.getSearchParams()).toEqual(expect.objectContaining({ returnTo: '/discover' }));
  });

  it('signed in without profile shows quiz card', async () => {
    await signIn();
    getRecs.mockResolvedValue(recs([], { has_profile: false }));
    open();
    expect(await screen.findByTestId('discover-quiz-card')).toBeTruthy();
    expect(screen.getByText('Get your picks in 30 seconds')).toBeTruthy();
    expect(await screen.findByText('Lionel Richie')).toBeTruthy();
    expect(screen.queryByTestId('discover-signin-card')).toBeNull();
    expect(screen.getByTestId('discover-quiz-start')).toBeTruthy();
  });

  describe('quiz after signing in from the card', () => {
    const quizRoutes = () => ({ ...routes(), 'discover/quiz': () => <View testID="quiz-stub" /> });

    it('opens once when the account has no profile; closing it leaves the quiz card', async () => {
      getRecs.mockResolvedValue(recs([], { has_profile: false }));
      const app = renderRouter(quizRoutes(), { initialUrl: '/discover' });
      await screen.findByTestId('discover-signin-card');
      // What the sign-in sheet does as it finishes a sign-in opened by the card.
      noteSignInFinished('/discover');
      await signIn();
      expect(await screen.findByTestId('quiz-stub', {}, { timeout: 3000 })).toBeTruthy();
      expect(app.getPathname()).toBe('/discover/quiz');
      act(() => router.back());
      expect(await screen.findByTestId('discover-quiz-card')).toBeTruthy();
      // Not again for this account, even after another sign-in from the card.
      await act(() => useAuth.getState().signOut());
      noteSignInFinished('/discover');
      await signIn();
      await screen.findByTestId('discover-quiz-card');
      await act(async () => void jest.advanceTimersByTime(900));
      expect(app.getPathname()).toBe('/discover');
    });

    it('an open cancelled before it happened is not used up: the next sign-in from the card opens the quiz', async () => {
      getRecs.mockResolvedValue(recs([], { has_profile: false }));
      const app = renderRouter(quizRoutes(), { initialUrl: '/discover' });
      await screen.findByTestId('discover-signin-card');
      noteSignInFinished('/discover');
      await signIn();
      await screen.findByTestId('discover-quiz-card');
      // Signing out inside the delay cancels the timer.
      await act(() => useAuth.getState().signOut());
      await screen.findByTestId('discover-signin-card');
      await act(async () => void jest.advanceTimersByTime(900));
      expect(app.getPathname()).toBe('/discover');
      noteSignInFinished('/discover');
      await signIn();
      expect(await screen.findByTestId('quiz-stub', {}, { timeout: 3000 })).toBeTruthy();
    });

    /** Through the real sheet, as someone who hid their email with Apple. */
    const appleRelaySignInFromCard = async () => {
      config.fakeSocialEnabled.mockReturnValue(true);
      gen.exchangeAppleToken.mockResolvedValueOnce(session('x1@privaterelay.appleid.com'));
      fireEvent.press(await screen.findByTestId('discover-signin'));
      fireEvent.changeText(await screen.findByTestId('signin-fake-email'), 'tester@example.com');
      const apple = await screen.findByTestId('signin-apple');
      await act(async () => fireEvent.press(apple));
    };

    it("Apple's hidden-email note waits until the quiz has closed (the quiz would cover it)", async () => {
      getRecs.mockResolvedValue(recs([], { has_profile: false }));
      const app = renderRouter(quizRoutes(), { initialUrl: '/discover' });
      await appleRelaySignInFromCard();
      await screen.findByTestId('discover-quiz-card');
      // Not while the quiz is on its way, nor while it is open.
      expect(screen.queryByTestId('signin-relay-note')).toBeNull();
      expect(await screen.findByTestId('quiz-stub', {}, { timeout: 3000 })).toBeTruthy();
      expect(screen.queryByTestId('signin-relay-note')).toBeNull();
      act(() => router.back());
      await waitFor(() => expect(app.getPathname()).toBe('/discover'));
      expect(await screen.findByTestId('signin-relay-note')).toHaveTextContent(/not linked to an existing nomadkaraoke.com account/);
    });

    it("Apple's hidden-email note shows at once on Discover when no quiz is opening", async () => {
      const app = renderRouter(quizRoutes(), { initialUrl: '/discover' });
      await appleRelaySignInFromCard();
      await screen.findByTestId('rec-section-songs_you_know');
      expect(await screen.findByTestId('signin-relay-note')).toBeTruthy();
      expect(app.getPathname()).toBe('/discover');
    });

    it('never opens after a Make or Tonight sign-in, or when the account has a profile', async () => {
      getRecs.mockResolvedValue(recs([], { has_profile: false }));
      const app = renderRouter(quizRoutes(), { initialUrl: '/discover' });
      await screen.findByTestId('discover-signin-card');
      noteSignInFinished('/make/new');
      await signIn();
      await screen.findByTestId('discover-quiz-card');
      await act(async () => void jest.advanceTimersByTime(900));
      expect(app.getPathname()).toBe('/discover');

      await act(() => useAuth.getState().signOut());
      getRecs.mockResolvedValue(FULL);
      noteSignInFinished('/discover');
      await signIn();
      await screen.findByTestId('rec-section-songs_you_know');
      await act(async () => void jest.advanceTimersByTime(900));
      expect(app.getPathname()).toBe('/discover');
    });
  });

  it('signed in renders sections in order with reason chips and badges', async () => {
    await signIn();
    open();
    expect(await screen.findByTestId('rec-section-songs_you_know')).toBeTruthy();
    expect(getRecs).toHaveBeenCalledWith({}, undefined);
    // Section ids can carry spaces / non-ASCII (because_<artist_key>): the testID is sanitised.
    const ids = ['songs_you_know', 'because_the-20-killers', 'crowd_pleasers', 'make_it'];
    const headers = screen.getAllByTestId(/^rec-section-/).map((n) => n.props.testID as string);
    expect(headers).toEqual(ids.map((id) => `rec-section-${id}`));
    expect(screen.getByText('Because you like \u2068The Killers\u2069')).toBeTruthy();
    const known = screen.getByTestId('rec-row-songs_you_know-0');
    expect(within(known).getByText('Starlight')).toBeTruthy();
    expect(within(known).getByText('Muse')).toBeTruthy();
    // The section header already says why, so the row doesn't repeat it; flows still match it in the row's label.
    expect(within(known).queryByText('You know this')).toBeNull();
    expect(known.props.accessibilityLabel).toBe('Starlight, Muse, You know this, Community, KaraFun');
    expect(within(known).getByTestId('library-badge-both')).toHaveTextContent('Community, KaraFun');
    expect(screen.getByTestId('rec-row-because_the-20-killers-0').props.accessibilityLabel).toContain('Like \u2068The Killers\u2069');
    expect(screen.getByTestId('rec-row-crowd_pleasers-1').props.accessibilityLabel).toContain('Crowd pleaser');
    expect(screen.getByTestId('rec-row-make_it-0').props.accessibilityLabel).toContain('No karaoke version yet');
    // With picks, the popular list makes way.
    expect(screen.queryByText('Lionel Richie')).toBeNull();
  });

  it('a go_tos section renders first with its title, reason line and the go-to chip', async () => {
    await signIn();
    getRecs.mockResolvedValue(
      recs([
        section('go_tos', 'go_tos', [song('Muse', 'Uprising', { reason_type: 'sung_before' })]),
        ...FULL.sections,
      ]),
    );
    open();
    expect(await screen.findByTestId('rec-section-go_tos')).toBeTruthy();
    const headers = screen.getAllByTestId(/^rec-section-/).map((n) => n.props.testID as string);
    expect(headers[0]).toBe('rec-section-go_tos');
    expect(screen.getByText('Your go-tos')).toBeTruthy();
    expect(screen.getByText('Songs you keep coming back to')).toBeTruthy();
    const row = screen.getByTestId('rec-row-go_tos-0');
    expect(within(row).getByText('Uprising')).toBeTruthy();
    expect(row.props.accessibilityLabel).toContain('Your go-to');
  });

  it('a row shows its reason when the section header does not give it, and a long press opens the menu', async () => {
    await signIn();
    getRecs.mockResolvedValue(recs([section('all', 'all', [song('Muse', 'Uprising', { reason_type: 'known_artist', reason_artist: 'Muse' })])]));
    open();
    const row = await screen.findByTestId('rec-row-all-0');
    expect(within(row).getByTestId('rec-reason-all-0')).toHaveTextContent('You like \u2068Muse\u2069');
    fireEvent(row, 'longPress');
    expect(await screen.findByTestId('song-menu-hide')).toBeTruthy();
  });

  it('tapping a picks row opens the song page', async () => {
    await signIn();
    const app = open();
    fireEvent.press(await screen.findByTestId('rec-row-crowd_pleasers-0'));
    expect(await screen.findByTestId('song-stub')).toBeTruthy();
    expect(app.getSearchParams()).toEqual(expect.objectContaining({ id: 'band a|song a' }));
  });

  it('warming shows getting-ready and polls', async () => {
    await signIn();
    getRecs.mockRejectedValue(warming());
    open();
    expect(await screen.findByTestId('discover-picks-warming')).toBeTruthy();
    expect(screen.getByText('Getting your picks ready…')).toBeTruthy();
    expect(getRecs).toHaveBeenCalledTimes(1); // no retry on a 503
    getRecs.mockResolvedValue(FULL);
    await act(() => jest.advanceTimersByTimeAsync(15_000));
    expect(await screen.findByTestId('rec-section-songs_you_know')).toBeTruthy();
    expect(screen.queryByTestId('discover-picks-warming')).toBeNull();
  });

  it('recs error shows retry; search still renders', async () => {
    await signIn();
    getRecs.mockRejectedValue(new decide.ApiError(500, 'boom'));
    open();
    expect(await screen.findByTestId('discover-picks-error', {}, { timeout: 5000 })).toBeTruthy();
    expect(await screen.findByText('Lionel Richie')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('discover-search-input'), 'hello');
    expect(await screen.findByText('Adele', {}, { timeout: 2000 })).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('discover-search-input'), '');
    getRecs.mockResolvedValue(FULL);
    fireEvent.press(await screen.findByTestId('discover-picks-retry'));
    expect(await screen.findByTestId('rec-section-songs_you_know')).toBeTruthy();
  });

  it('a decide 401 shows retry and never signs out', async () => {
    await signIn();
    getRecs.mockRejectedValue(new decide.ApiError(401, 'unauthorized'));
    open();
    expect(await screen.findByTestId('discover-picks-error')).toBeTruthy();
    expect(useAuth.getState().state.status).toBe('signedIn');
  });

  it('empty state offers clear filters', async () => {
    await signIn();
    act(() => useLibraryFilter.getState().set('karafun'));
    getRecs.mockResolvedValue(recs([]));
    open();
    expect(await screen.findByTestId('discover-picks-empty')).toBeTruthy();
    expect(screen.getByText('No picks match these filters')).toBeTruthy();
    expect(getRecs).toHaveBeenLastCalledWith({ library: 'karafun' }, undefined);
    getRecs.mockResolvedValue(FULL);
    fireEvent.press(screen.getByTestId('discover-picks-clear'));
    expect(await screen.findByTestId('rec-section-songs_you_know')).toBeTruthy();
    expect(useLibraryFilter.getState().filter).toBe('any');
    expect(getRecs).toHaveBeenLastCalledWith({}, undefined);
  });

  it('Not for me removes the row and undo restores it', async () => {
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-0'));
    fireEvent.press(await screen.findByTestId('song-menu-hide'));
    await waitFor(() => expect(screen.queryByText('Song A')).toBeNull());
    expect(api.hideSong).toHaveBeenCalledWith('band a|song a', { artist: 'Band A', title: 'Song A' });
    expect(screen.getByTestId('discover-hidden-toast')).toBeTruthy();
    fireEvent.press(screen.getByTestId('discover-hidden-undo'));
    expect(await screen.findByText('Song A')).toBeTruthy();
    expect(api.unhideSong).toHaveBeenCalledWith('band a|song a');
    // Back in its place, ahead of Song B.
    expect(within(screen.getByTestId('rec-row-crowd_pleasers-0')).getByText('Song A')).toBeTruthy();
  });

  it('a failed hide puts the row back', async () => {
    await signIn();
    api.hideSong.mockRejectedValueOnce(new Error('offline'));
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-0'));
    fireEvent.press(await screen.findByTestId('song-menu-hide'));
    await waitFor(() => expect(api.hideSong).toHaveBeenCalled());
    expect(await screen.findByText('Song A')).toBeTruthy();
    expect(screen.queryByTestId('discover-hidden-toast')).toBeNull();
  });

  it('the menu is headed by the song, with Save, Add to setlist and Share first and Not for me last', async () => {
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    expect(await screen.findByTestId('song-menu-love')).toHaveTextContent('Save');
    expect(screen.getByTestId('song-menu-love').props.accessibilityLabel).toBe('Save to My songs');
    expect(screen.getByTestId('song-menu-artist')).toHaveTextContent('\u2068Band B\u2069');
    const order = screen.getAllByTestId(/^song-menu-(love|setlist|share|tonight|sung|open|hide)$/).map((n) => n.props.testID as string);
    // No night is on, so no tonight action.
    expect(order).toEqual(['song-menu-love', 'song-menu-setlist', 'song-menu-share', 'song-menu-sung', 'song-menu-open', 'song-menu-hide']);
  });

  it('during a night the menu leads its rows with the tonight action', async () => {
    await signIn();
    act(() => useNightStore.getState().startOther('The Anchor'));
    try {
      open();
      fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
      expect(await screen.findByTestId('song-menu-tonight')).toHaveTextContent('Add to tonight');
      const rows = screen.getAllByTestId(/^song-menu-(tonight|sung|open|hide)$/).map((n) => n.props.testID as string);
      expect(rows[0]).toBe('song-menu-tonight');
    } finally {
      act(() => useNightStore.getState().end());
    }
  });

  it('Open song and Share act once the menu has dismissed', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await signIn();
    const app = open();
    const dismiss = () => act(() => screen.UNSAFE_getAllByType(Modal).find((m) => m.props.testID === 'song-menu')!.props.onDismiss());
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-share'));
    expect(share).not.toHaveBeenCalled();
    dismiss();
    expect(share).toHaveBeenCalledWith({ message: 'Song B · Band B' });
    fireEvent.press(screen.getByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-open'));
    dismiss();
    expect(await screen.findByTestId('song-stub')).toBeTruthy();
    expect(app.getSearchParams()).toEqual(expect.objectContaining({ id: 'band b|song b' }));
    share.mockRestore();
  });

  it('Mark as sung opens its sheet for that song once the menu has dismissed', async () => {
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-sung'));
    // iOS: the follow-up sheet waits for the menu Modal's onDismiss.
    expect(screen.queryByTestId('mark-save')).toBeNull();
    act(() => screen.UNSAFE_getAllByType(Modal).find((m) => m.props.testID === 'song-menu')!.props.onDismiss());
    expect(await screen.findByTestId('mark-save')).toBeTruthy();
  });

  it('"Saved" in the menu un-saves: queues love:false and the label flips back', async () => {
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-love'));
    expect(await screen.findByTestId('rec-loved-crowd_pleasers-1')).toBeTruthy();
    fireEvent.press(screen.getByTestId('rec-menu-crowd_pleasers-1'));
    expect(await screen.findByTestId('song-menu-love')).toHaveTextContent(/Saved/);
    fireEvent.press(screen.getByTestId('song-menu-love'));
    expect(api.loveSong).toHaveBeenCalledTimes(1);
    expect(useMeOutbox.getState().items.find((i) => i.key === 'love:band b|song b')).toMatchObject({ op: 'love', loved: false });
    await waitFor(() => expect(screen.queryByTestId('rec-loved-crowd_pleasers-1')).toBeNull());
    fireEvent.press(screen.getByTestId('rec-menu-crowd_pleasers-1'));
    expect((await screen.findByTestId('song-menu-love')).props.accessibilityState.selected).toBe(false);
  });

  it('Love it calls loveSong and marks the row loved', async () => {
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-love'));
    expect(await screen.findByTestId('rec-loved-crowd_pleasers-1')).toBeTruthy();
    // The love goes through the Me outbox (ordered with a later un-save), not straight to the API.
    await waitFor(() => expect(api.loveSong).toHaveBeenCalledWith('band b|song b', { artist: 'Band B', title: 'Song B' }));
    await act(() => useMeOutbox.idle());
    expect(useMeOutbox.getState().items).toHaveLength(0);
    expect(useLovedOverrides.getState().byKey['band b|song b']).toMatchObject({ loved: true });
  });

  it('a love the server refuses for good takes the heart back', async () => {
    (api.loveSong as jest.Mock).mockRejectedValueOnce(new api.ApiError(404, 'gone'));
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-love'));
    await act(() => useMeOutbox.idle());
    await waitFor(() => expect(screen.queryByTestId('rec-loved-crowd_pleasers-1')).toBeNull());
    expect(useLovedOverrides.getState().byKey['band b|song b']).toBeUndefined();
  });

  it("a love doesn't follow into someone else's session", async () => {
    await signIn();
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-1'));
    fireEvent.press(await screen.findByTestId('song-menu-love'));
    expect(await screen.findByTestId('rec-loved-crowd_pleasers-1')).toBeTruthy();
    await act(() => useAuth.getState().signOut());
    gen.getMe.mockResolvedValue({ email: 'b@example.com', credits: 3 } as never);
    await act(() => useAuth.getState().signInWithSession(session('b@example.com')));
    expect(await screen.findByTestId('rec-row-crowd_pleasers-1')).toBeTruthy();
    expect(screen.queryByTestId('rec-loved-crowd_pleasers-1')).toBeNull();
  });

  it('pages one at a time and merges the same section across pages', async () => {
    await signIn();
    let landPage2: () => void = () => {};
    getRecs.mockImplementation((_q: unknown, cursor?: string) =>
      cursor === 'c2'
        ? new Promise((r) => (landPage2 = () => r(recs([section('all', 'all', [song('Band C', 'Song C')])]))))
        : Promise.resolve(
            recs([section('all', 'all', [song('Band A', 'Song A'), song('Band B', 'Song B')])], { next_cursor: 'c2' }),
          ),
    );
    open();
    expect(await screen.findByTestId('discover-picks')).toBeTruthy();
    expect(await screen.findByTestId('rec-section-all')).toBeTruthy();
    // The list reports its end again while page 2 is still loading: that must not start (and cancel) another request.
    // (TanStack notifies on a timer: let it re-render between the events, as frames would on device.)
    const endReached = async () => {
      await act(async () => fireEvent(screen.getByTestId('discover-picks'), 'endReached'));
      await act(() => jest.advanceTimersByTimeAsync(0));
    };
    // FlashList itself reports the end once the short first page commits; then the user scrolls to the end twice.
    await act(() => jest.advanceTimersByTimeAsync(0));
    await endReached();
    await endReached();
    await act(async () => landPage2());
    expect(await screen.findByText('Song C')).toBeTruthy();
    expect(getRecs.mock.calls.filter(([, c]) => c === 'c2')).toHaveLength(1);
    expect(screen.getAllByTestId(/^rec-section-/)).toHaveLength(1);
    expect(within(screen.getByTestId('rec-row-all-2')).getByText('Song C')).toBeTruthy();
    // The last page has no cursor: no more requests.
    await endReached();
    expect(getRecs).toHaveBeenCalledTimes(2);
  });

  it('no picks and no filters says so and offers to add artists; Make any song is still there', async () => {
    await signIn();
    getRecs.mockResolvedValue(recs([]));
    open();
    expect(await screen.findByTestId('discover-picks-none')).toHaveTextContent(/No picks yet/);
    expect(screen.getByTestId('discover-picks-add-artists')).toBeTruthy();
    expect(screen.queryByTestId('discover-picks-empty')).toBeNull();
    expect(screen.getByTestId('discover-make-any')).toBeTruthy();
  });

  it('undo then hide again before the first hide lands never unhides', async () => {
    await signIn();
    let land: () => void = () => {};
    api.hideSong.mockImplementationOnce(() => new Promise<void>((r) => (land = r)));
    open();
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-0'));
    fireEvent.press(await screen.findByTestId('song-menu-hide'));
    fireEvent.press(await screen.findByTestId('discover-hidden-undo'));
    fireEvent.press(await screen.findByTestId('rec-menu-crowd_pleasers-0'));
    fireEvent.press(await screen.findByTestId('song-menu-hide'));
    await act(async () => land());
    await waitFor(() => expect(api.hideSong).toHaveBeenCalledTimes(2));
    expect(api.unhideSong).not.toHaveBeenCalled();
    expect(screen.queryByText('Song A')).toBeNull();
  });

  it('make_it row opens the make flow', async () => {
    await signIn();
    const app = open();
    fireEvent.press(await screen.findByTestId('rec-row-make_it-0'));
    await waitFor(() => expect(app.getPathname()).toBe('/make/new'));
    expect(useMakeIntent.getState().intent).toEqual(
      expect.objectContaining({ artist: 'Strokes', title: 'Machu Picchu', songKey: 'strokes|machu picchu', source: 'identified' }),
    );
  });

  it('typing a query hides recommendations', async () => {
    await signIn();
    open();
    expect(await screen.findByTestId('rec-section-songs_you_know')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('discover-search-input'), 'hello');
    expect(await screen.findByText('Adele', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.queryByTestId('rec-section-songs_you_know')).toBeNull();
    expect(screen.getByTestId('library-filter')).toBeTruthy();
  });
});
