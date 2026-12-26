import * as decide from '@nomad/api-decide';
import type { SongDetail } from '@nomad/api-decide';
import * as kjbox from '@nomad/api-kjbox';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { AccessibilityInfo, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { useNightStore } from '../../../tonight/nightStore';
import { useRequestStore } from '../../../tonight/request/requestStore';
import { resetSendInFlight } from '../../../tonight/request/sendRequest';
import { appRoutes } from '../../../test-utils/routes';
import { group, kn, results } from '../request/helpers';
import { otherNight, signedInClean } from './setup';

jest.mock('@nomad/api-decide', () => ({
  ...jest.requireActual('@nomad/api-decide'),
  getSongDetail: jest.fn(),
  pingSearch: jest.fn(async () => true),
  logSearchEvent: jest.fn(async () => {}),
}));
jest.mock('@nomad/api-kjbox', () => ({ ...jest.requireActual('@nomad/api-kjbox'), searchSongs: jest.fn(), submitRequest: jest.fn() }));
jest.mock('../../../offline/offlineIndex', () => ({
  openOfflineReader: () => null,
  maybeRefreshOfflineIndex: async () => {},
  useOfflineIndex: () => ({ status: 'none', downloadedAt: null, bytes: null, progress: null, download: jest.fn(), remove: jest.fn() }),
}));

const dapi = decide as jest.Mocked<typeof decide>;
const kapi = kjbox as jest.Mocked<typeof kjbox>;

const detail: SongDetail = {
  song: { artist: 'Muse', title: 'Starlight', song_key: 'muse|starlight', karaoke: true },
  versions: [{ brand_code: 'C1', brand_name: 'Community', kind: 'community', youtube_url: null, rank: 0 }],
};

function Params({ testID }: { testID: string }) {
  const p = useLocalSearchParams();
  return (
    <View testID={testID}>
      <Text testID={`${testID}-params`}>{JSON.stringify(p)}</Text>
    </View>
  );
}
const routes = () => ({
  ...appRoutes(),
  'tonight/add': () => <Params testID="add-stub" />,
  'tonight/search': () => <Params testID="search-stub" />,
  tonight: () => <View testID="tonight-stub" />,
});
const params = (id: string) => JSON.parse(screen.getByTestId(`${id}-params`).props.children as string) as Record<string, string>;

beforeEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  signedInClean();
  useRequestStore.getState().clear();
  resetSendInFlight();
  kapi.submitRequest.mockResolvedValue({ api_version: '1.0', request: { id: 5 } } as never);
  dapi.getSongDetail.mockResolvedValue(detail);
});

describe('song page action adapts to night kind (E9-R5)', () => {
  it('is hidden with no night', async () => {
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    expect(await screen.findByTestId('song-make')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Starlight')).toBeTruthy());
    expect(screen.queryByTestId('song-tonight-action')).toBeNull();
  });

  it('"Add to tonight" during an Other night opens add with the song', async () => {
    otherNight();
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    const action = await screen.findByTestId('song-tonight-action');
    expect(screen.getByText('Add to tonight')).toBeTruthy();
    fireEvent.press(action);
    expect(await screen.findByTestId('add-stub')).toBeTruthy();
    expect(params('add-stub')).toEqual(expect.objectContaining({ artist: 'Muse', title: 'Starlight', song_key: 'muse|starlight' }));
  });

  it('"Request tonight" during a Nomad night requests the matching song at once and goes to Tonight', async () => {
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    const match = group('Starlight', 'Muse', [kn(1)]);
    kapi.searchSongs.mockResolvedValue(results([group('Starlight (Live)', 'Someone Else'), match]));
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    const action = await screen.findByTestId('song-tonight-action');
    expect(screen.getByText('Request tonight')).toBeTruthy();
    fireEvent.press(action);
    expect(await screen.findByTestId('tonight-stub')).toBeTruthy();
    expect(kapi.searchSongs).toHaveBeenCalledWith('2121', 'Muse Starlight', undefined, 'n1');
    expect(kapi.submitRequest).toHaveBeenCalledTimes(1);
    expect(kapi.submitRequest).toHaveBeenCalledWith('2121', expect.objectContaining({ song_title: 'Starlight', song_artist: 'Muse', source_type: 'kn', night_id: 'n1' }));
    expect(match.versions[0]).toEqual(kn(1));
  });

  it('"Request tonight" with no artist + title match opens the results for that query', async () => {
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    kapi.searchSongs.mockResolvedValue(results([group('Starlight (Live)', 'Someone Else')]));
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    fireEvent.press(await screen.findByTestId('song-tonight-action'));
    expect(await screen.findByTestId('search-stub')).toBeTruthy();
    expect(params('search-stub')).toEqual(expect.objectContaining({ q: 'Muse Starlight' }));
    expect(useRequestStore.getState().pending).toBeNull();
  });

  it('"Request tonight" with two matching groups opens the results (no guessing)', async () => {
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    kapi.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1)]), group('Starlight', 'muse', [kn(2)])]));
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    fireEvent.press(await screen.findByTestId('song-tonight-action'));
    expect(await screen.findByTestId('search-stub')).toBeTruthy();
    expect(params('search-stub')).toEqual(expect.objectContaining({ q: 'Muse Starlight' }));
    expect(useRequestStore.getState().pending).toBeNull();
  });

  it('"Request tonight" prefers the one exact-artist match over a credit overlap', async () => {
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    const exact = group('Starlight', 'Muse', [kn(1)]);
    kapi.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse feat. Someone', [kn(2)]), exact]));
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    fireEvent.press(await screen.findByTestId('song-tonight-action'));
    expect(await screen.findByTestId('tonight-stub')).toBeTruthy();
    expect(kapi.submitRequest).toHaveBeenCalledWith('2121', expect.objectContaining({ song_artist: exact.artist, source_ref: 'https://youtu.be/1' }));
  });

  it('"Request tonight" says why a send failed under the button, announces it, and the same tap retries', async () => {
    const { KjboxError } = jest.requireActual<typeof kjbox>('@nomad/api-kjbox');
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    kapi.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1)])]));
    kapi.submitRequest.mockRejectedValueOnce(new KjboxError('rate_limited', 429, 120));
    const { getPathname } = renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    fireEvent.press(await screen.findByTestId('song-tonight-action'));
    const error = await screen.findByTestId('song-tonight-action-error');
    expect(error).toHaveTextContent(/2 min/);
    expect(error.props.accessibilityLiveRegion).toBe('polite');
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/2 min/));
    // Still on the song page: the results screen would have dropped the reason.
    expect(getPathname()).toBe('/song/muse|starlight');
    expect(screen.queryByTestId('search-stub')).toBeNull();
    fireEvent.press(screen.getByTestId('song-tonight-action'));
    expect(await screen.findByTestId('tonight-stub')).toBeTruthy();
    expect(kapi.submitRequest).toHaveBeenCalledTimes(2);
    announce.mockRestore();
  });

  it('"Request tonight": a send that timed out shows under the button and retries with the same id', async () => {
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    kapi.searchSongs.mockResolvedValue(results([group('Starlight', 'Muse', [kn(1)])]));
    kapi.submitRequest.mockRejectedValueOnce(new Error('down'));
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    fireEvent.press(await screen.findByTestId('song-tonight-action'));
    expect(await screen.findByTestId('song-tonight-action-error')).toBeTruthy();
    fireEvent.press(screen.getByTestId('song-tonight-action'));
    expect(await screen.findByTestId('tonight-stub')).toBeTruthy();
    const ids = kapi.submitRequest.mock.calls.map((c) => c[1].client_request_id);
    expect(ids[1]).toBe(ids[0]);
  });

  it('"Request tonight" opens the results when the box search fails', async () => {
    useNightStore.getState().joinNomad('2121', 'n1', 'Andrew');
    kapi.searchSongs.mockRejectedValue(new Error('down'));
    renderRouter(routes(), { initialUrl: '/song/muse%7Cstarlight' });
    fireEvent.press(await screen.findByTestId('song-tonight-action'));
    expect(await screen.findByTestId('search-stub')).toBeTruthy();
  });
});
