import { Ionicons } from '@expo/vector-icons';
import { KARAFUN_LIBRARY_CODE, type LibraryTagged, type MeSong } from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { colors, SongRow, Text } from '@nomad/ui';
import { View } from 'react-native';

import { useVoiceStore } from '../voice/voiceStore';

import { useLibraryMeta } from '../find/library';
import { artistLabel } from '../tonight/log/logStore';
import { useFitMeta, type BadgeFit } from '../voice/FitBadge';
import { useSongFit } from '../voice/useSongFit';
import { openSongHref } from './songHref';

const FEEL_ICON = { great: 'happy', ok: 'remove-circle', bad: 'sad' } as const;
const FEEL_COLOR = { great: colors.success, ok: colors.gold, bad: colors.muted } as const;

/** The facets as the library badge wants them (community from a community version, KaraFun from its library code). */
const tagged = (f: MeSong['facets']): LibraryTagged => ({
  libraries: f?.karafun ? [KARAFUN_LIBRARY_CODE] : [],
  versions: f?.community ? [{ kind: 'community' as const }] : [],
});

type RowProps = { song: MeSong; index: number; onMenu: (song: MeSong) => void };

/** Only mounted for a catalogued song with range data: a range lookup is a request per song. */
function RowWithFit(props: RowProps & { songKey: string }) {
  const { fit } = useSongFit(props.songKey);
  return <Row {...props} fit={fit} />;
}

function Row({ song: s, index: i, onMenu, fit }: RowProps & { fit: BadgeFit | null }) {
  const t = useTranslations('me.songs');
  const tFeel = useTranslations('tonight.survey.feel');
  const tu = useTranslations('tonight.other');
  const fitMeta = useFitMeta();
  const libraryMeta = useLibraryMeta();
  const feel = s.latest_feel ?? null;
  const artist = artistLabel(s.artist, tu('unknownArtist'));
  const fitItem = fitMeta(fit, `me-song-fit-${i}`);
  const library = libraryMeta(tagged(s.facets));
  const times = s.times_sung > 0 ? t('timesSungLabel', { count: s.times_sung }) : null;
  const label = [s.title, artist, times, feel ? tFeel(feel) : null, s.crowd_pleaser_count > 0 ? t('crowdPleaser') : null, fitItem?.label, library?.label]
    .filter(Boolean)
    .join(', ');
  return (
    <SongRow
      testID={`me-song-${i}`}
      title={isolate(s.title)}
      artist={isolate(artist)}
      meta={[...(fitItem ? [fitItem] : []), ...(library ? [library] : [])]}
      accessibilityLabel={label}
      onPress={() => openSongHref(s)}
      onLongPress={() => onMenu(s)}
      trailing={
        <View className="flex-row items-center gap-2">
          {s.crowd_pleaser_count > 0 ? (
            <Ionicons testID={`me-song-crowd-${i}`} name="star" size={16} color={colors.gold} accessibilityLabel={t('crowdPleaser')} />
          ) : null}
          {feel ? (
            <Ionicons testID={`me-song-feel-${i}`} name={FEEL_ICON[feel]} size={18} color={FEEL_COLOR[feel]} accessibilityLabel={tFeel(feel)} />
          ) : null}
          {/* A saved song not sung yet: no "0×" (the How often filter has "Not yet sung" for that). */}
          {times ? (
            <Text testID={`me-song-times-${i}`} variant="caption" accessibilityLabel={times} className="font-semibold text-text">
              {t('timesSung', { count: s.times_sung })}
            </Text>
          ) : null}
        </View>
      }
      menu={{ testID: `me-song-menu-${i}`, accessibilityLabel: t('menuOpen', { title: isolate(s.title) }), onPress: () => onMenu(s) }}
    />
  );
}

/**
 * One song of the collection, as the shared song row: voice fit and library on the meta line; how often, how it
 * went and crowd-pleaser at the end; ⋯ (or a long press) opens Me's song menu.
 */
export function CollectionRow(props: RowProps) {
  const s = props.song;
  const hasVoice = useVoiceStore((v) => v.profile !== null);
  return hasVoice && s.song_key && s.facets?.vr_tier != null ? <RowWithFit {...props} songKey={s.song_key} /> : <Row {...props} fit={null} />;
}
