import type { SearchSong, SearchVersion } from '@nomad/api-kjbox';
import { isolate, useTranslations } from '@nomad/i18n';
import { Icon, Tappable, Text } from '@nomad/ui';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { sourceFor } from './requestStore';
import type { ListArm } from './useListArm';
import { PreviewButton, SendButton, VersionFacts, VersionRow } from './VersionRow';

/** A song's identity in the results, whatever row it is on (rows move when the list changes). */
export const songIdentity = (s: SearchSong) => s.key ?? `${s.artist}\u0000${s.title}`;

/** Names the button a send came from by what it sends, never by row number: a song's own Request, or one of its versions. */
export const rowSendKey = (song: SearchSong) => `r\u0001${songIdentity(song)}`;
export const versionSendKey = (song: SearchSong, version: SearchVersion) => {
  const { source_type, source_ref } = sourceFor(song, version);
  return `v\u0001${songIdentity(song)}\u0001${source_type}\u0001${source_ref ?? ''}`;
};

export type ResultsListProps = {
  songs: SearchSong[];
  /** Arms the list on every content change; taps go through `arm.guard` (A.18, ruling E5-R1). */
  arm: ListArm;
  simpleMode: boolean;
  /** Request on the row: the one version of a single-version song, else the auto-pick (kj_pick). Sends at once. */
  onRequest: (song: SearchSong, sendKey: string) => void;
  /** Request on a version in the expanded list. Sends at once. */
  onPickVersion: (song: SearchSong, version: SearchVersion, sendKey: string) => void;
  onInfo: (version: SearchVersion) => void;
  onPreview?: (song: SearchSong, version: SearchVersion) => void;
  /** Rows before "Show N more" (near-misses under a no-karaoke card are capped at 3, A.31); null = all. */
  cap: number | null;
  /** "Other songs with similar names" above near-misses, or "Karaoke versions of X" above the identified song's rows. */
  heading?: { text: string; testID: string };
  /** Change mode swaps a song instead of requesting one. */
  swap?: boolean;
  /** The send key of the request on its way (every other send waits), or null. */
  sending: string | null;
  /** The last send's failure, shown under the song it was for (`song` = its `songIdentity`), wherever that row now is. */
  sendError?: { song: string; text: string } | null;
  /** Near-misses under a no-karaoke card: the card's "Make it now" is the view's main action, so these stay neutral. */
  quiet?: boolean;
};

const keyOf = (s: SearchSong, i: number) => s.key ?? `${s.artist}\u0000${s.title}\u0000${i}`;

/**
 * Compact search rows, as on the web singer page (kjbox v0.143): the title; artist · N versions; Original / Cover
 * band · producer; ▶ and a one-tap Request on the row. "Choose from N versions" opens every version, each with its
 * own Request. Simple Mode lists every version to pick from.
 */
export function ResultsList({
  songs,
  arm,
  simpleMode,
  onRequest,
  onPickVersion,
  onInfo,
  onPreview,
  cap,
  heading,
  swap,
  sending,
  sendError,
  quiet,
}: ResultsListProps) {
  const t = useTranslations('tonight.request');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [all, setAll] = useState(false);
  const shown = all || cap === null ? songs : songs.slice(0, cap);
  const hidden = songs.length - shown.length;
  const contentKey = useMemo(() => shown.map(keyOf).join('|'), [shown]);
  // A new list (or a new shape of it) arms the taps.
  useEffect(() => arm.arm(), [arm, contentKey, expanded]);

  const toggle = (k: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const label = swap ? t('swap') : t('request');
  const sendProps = (title: string, sendKey: string, run: () => void) => ({
    label,
    accessibilityLabel: swap ? t('swapSong', { song: isolate(title) }) : t('requestSong', { song: isolate(title) }),
    sending: sending === sendKey,
    disabled: sending !== null && sending !== sendKey,
    onPress: arm.guard(run),
  });

  return (
    <View testID="tonight-results">
      {heading ? (
        <Text testID={heading.testID} variant="caption" className="pb-1">
          {heading.text}
        </Text>
      ) : null}
      {shown.map((song, i) => {
        const k = keyOf(song, i);
        const single = song.versions.length === 1;
        const count = song.version_count ?? song.versions.length;
        const open = !single && (simpleMode || expanded.has(k));
        const best = song.versions[0];
        const previewLabel = t('version.previewSong', { song: isolate(song.title) });
        const errorHere = sendError && sendError.song === songIdentity(song) ? sendError.text : null;
        return (
          <View key={k} testID={`tonight-result-${i}`} className="gap-2 border-b border-border py-3">
            <View className="flex-row flex-wrap items-center gap-x-3 gap-y-2">
              <View className="min-w-[50%] flex-1 gap-0.5">
                <Text testID={`tonight-result-title-${i}`} variant="bodyStrong" numberOfLines={2}>
                  {song.title}
                </Text>
                <Text testID={`tonight-result-artist-${i}`} variant="muted" numberOfLines={1}>
                  {count > 1 ? t('artistVersions', { artist: isolate(song.artist), count }) : song.artist}
                </Text>
                {/* The best version, folded into the facts line (web v0.145): no separate card. */}
                {!open && best ? <VersionFacts version={best} testID={`tonight-version-${i}-0`} onInfo={() => onInfo(best)} /> : null}
              </View>
              <View className="flex-row items-center gap-2">
                {!open && best && onPreview ? (
                  <PreviewButton testID={`tonight-version-${i}-0-preview`} label={previewLabel} onPress={() => onPreview(song, best)} />
                ) : null}
                {single || !simpleMode ? (
                  <SendButton
                    testID={`tonight-result-request-${i}`}
                    tone={quiet ? 'quiet' : 'primary'}
                    {...sendProps(song.title, rowSendKey(song), () => onRequest(song, rowSendKey(song)))}
                  />
                ) : null}
              </View>
            </View>
            {!single && !simpleMode ? (
              <Tappable
                testID={`tonight-result-versions-${i}`}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                onPress={arm.guard(() => toggle(k))}
                className="flex-row items-center gap-1 self-start"
              >
                <Text variant="label" className="text-primary">
                  {open ? t('hideVersions') : t('versionsToggle', { count })}
                </Text>
                <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} tone="primary" />
              </Tappable>
            ) : null}
            {open
              ? song.versions.map((v, j) => (
                  <VersionRow
                    key={j}
                    version={v}
                    testID={`tonight-version-${i}-${j}`}
                    best={j === 0}
                    onInfo={() => onInfo(v)}
                    onPreview={onPreview ? () => onPreview(song, v) : undefined}
                    previewLabel={previewLabel}
                    send={sendProps(song.title, versionSendKey(song, v), () => onPickVersion(song, v, versionSendKey(song, v)))}
                  />
                ))
              : null}
            {errorHere ? (
              <Text testID="tonight-send-error" variant="error" accessibilityLiveRegion="polite">
                {errorHere}
              </Text>
            ) : null}
          </View>
        );
      })}
      {hidden > 0 ? (
        <Tappable testID="tonight-results-more" accessibilityRole="button" onPress={() => setAll(true)} className="min-h-11 justify-center self-start">
          <Text variant="label" className="text-primary">
            {t('showMore', { count: hidden })}
          </Text>
        </Tappable>
      ) : null}
    </View>
  );
}
