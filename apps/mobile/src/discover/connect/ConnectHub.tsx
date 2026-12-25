import type { SourceSummary } from '@nomad/api-decide';
import { useTranslations } from '@nomad/i18n';
import { Screen, Text, type BrandId, Tappable } from '@nomad/ui';
import { router, type Href } from 'expo-router';
import { Platform, View } from 'react-native';

import { useOffline } from '../../net/useOffline';
import { useAppleMusic } from '../profile/useAppleMusic';
import { ConnectCard, type ConnectCardProps } from './ConnectCard';
import { useCapabilities, useServicesSummary } from './queries';

export type ConnectCardId = 'screenshot' | 'playlist' | 'spotify-export' | 'listenbrainz' | 'lastfm' | 'apple';
type RoutedId = Exclude<ConnectCardId, 'apple'>;
type Section = 'quick' | 'history';

type Routed = {
  id: RoutedId;
  /** Its message key under `connect.cards`. */
  key: string;
  href: string;
  /** The decide sources it feeds. */
  sources: readonly string[];
  section: Section;
  /** "Add" for a one-off import, "Connect" for an account that keeps sending. */
  action: 'add' | 'connect';
  brand?: BrandId;
  icon?: ConnectCardProps['icon'];
  alsoBrands?: readonly BrandId[];
};

/** Each routed row, in the order its section lists it. */
const ROUTED: readonly Routed[] = [
  { id: 'screenshot', key: 'screenshot', href: '/discover/connect/screenshot', sources: ['screenshot'], section: 'quick', action: 'add', icon: 'image-outline' },
  { id: 'playlist', key: 'playlist', href: '/discover/connect/playlist', sources: ['spotify_playlist', 'youtube_music'], section: 'quick', action: 'add', icon: 'link-outline', alsoBrands: ['spotify', 'youtube_music'] },
  { id: 'spotify-export', key: 'spotifyExport', href: '/discover/connect/spotify-export', sources: ['spotify_export'], section: 'history', action: 'add', brand: 'spotify' },
  { id: 'lastfm', key: 'lastfm', href: '/discover/connect/lastfm', sources: ['lastfm'], section: 'history', action: 'connect', brand: 'lastfm' },
  { id: 'listenbrainz', key: 'listenbrainz', href: '/discover/connect/listenbrainz', sources: ['listenbrainz'], section: 'history', action: 'connect', brand: 'listenbrainz' },
];

/** Apple Music leads the quick list on iOS, where most people have it; on Android it comes after the others. */
const APPLE_FIRST = Platform.OS === 'ios';

/** A source counts as connected once decide has a connection for it or it has added something. */
const hasData = (s: SourceSummary) => s.connected || (s.artists ?? 0) > 0 || (s.songs ?? 0) > 0;

/**
 * "Connect your music" (spec §5.1; Phase 7: a grouped list): the quick ways first, then the ones that bring a whole
 * listening history, each with an honest "what you get, how long" line. Screenshot import hides itself while decide can't do it. Apple Music connects through MusicKit
 * right here; people without a subscription get a link to the privacy-export import. Offline, the cards stay
 * (their screens explain what needs a connection) and Apple Music's connect waits.
 */
export function ConnectHub() {
  const t = useTranslations('connect');
  const ta = useTranslations('account');
  const offline = useOffline();
  const capabilities = useCapabilities();
  const summary = useServicesSummary();
  const apple = useAppleMusic();

  const connectedSources = new Set((summary.data?.sources ?? []).filter(hasData).map((s) => s.source));
  // Hidden until decide says it can (also while asking), so the card never appears and then vanishes.
  const screenshotOn = capabilities.data?.screenshot_import === true;
  // decide can flag Apple Music for reconnecting (an expired token) before the services list says error.
  const appleNeedsReconnect = (summary.data?.sources ?? []).some(
    (s) => s.source === 'apple_music' && s.status === 'needs_reconnect',
  );
  const appleConnected = !appleNeedsReconnect && (apple.status === 'connected' || apple.status === 'reading');

  const routed = (section: Section) =>
    ROUTED.filter((c) => c.section === section && (c.id !== 'screenshot' || screenshotOn)).map((c) => (
      <ConnectCard
        key={c.id}
        testID={`connect-card-${c.id}`}
        brand={c.brand}
        icon={c.icon}
        alsoBrands={c.alsoBrands}
        title={t(`cards.${c.key}.title`)}
        detail={t(`cards.${c.key}.detail`)}
        actionLabel={t(`actions.${c.action}`)}
        connectedLabel={c.sources.some((s) => connectedSources.has(s)) ? t('connected') : null}
        onPress={() => router.push(c.href as Href)}
      />
    ));

  const appleRow = (
    <ConnectCard
      testID="connect-card-apple"
      brand="apple_music"
      title={t('cards.apple.title')}
      detail={t('cards.apple.detail')}
      actionLabel={t('actions.connect')}
      connectedLabel={appleConnected ? t('connected') : null}
      busy={apple.busy}
      disabled={offline || appleConnected}
      onPress={() => void apple.connect()}
    >
      {apple.status === 'reading' ? (
        <Text testID="connect-apple-reading" variant="muted">
          {t('appleReading')}
        </Text>
      ) : null}
      {apple.problem ? (
        <Text testID={`connect-apple-${apple.problem}`} variant="error">
          {ta(
            apple.problem === 'denied'
              ? 'appleMusicDenied'
              : apple.problem === 'noSubscription'
                ? 'appleMusicNoSubscription'
                : 'appleMusicFailed',
          )}
        </Text>
      ) : null}
      <Tappable
        testID="connect-apple-export"
        accessibilityRole="link"
        onPress={() => router.push('/discover/connect/apple' as Href)}
        className="min-h-11 justify-center"
      >
        <Text variant="label" className="text-primary">
          {t('appleExport')}
        </Text>
      </Tappable>
    </ConnectCard>
  );

  return (
    <Screen testID="connect-hub" scroll underHeader>
      <Text variant="muted">{t('intro')}</Text>
      {offline ? (
        <Text testID="connect-offline" variant="error" accessibilityLiveRegion="polite">
          {t('offline')}
        </Text>
      ) : null}
      <View testID="connect-section-quick">
        <Text variant="subtitle" accessibilityRole="header">
          {t('sections.quick')}
        </Text>
        {APPLE_FIRST ? appleRow : null}
        {routed('quick')}
        {APPLE_FIRST ? null : appleRow}
      </View>
      <View testID="connect-section-history">
        <Text variant="subtitle" accessibilityRole="header">
          {t('sections.history')}
        </Text>
        {routed('history')}
      </View>
    </Screen>
  );
}
