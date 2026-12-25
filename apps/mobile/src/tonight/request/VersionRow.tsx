import type { SearchVersion } from '@nomad/api-kjbox';
import { useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { colors, Tappable, Text } from '@nomad/ui';
import { ActivityIndicator, View } from 'react-native';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** community | commercial | unknown (sing.js renderVersionRow). */
export function versionClass(v: SearchVersion): 'community' | 'commercial' | 'unknown' {
  if (v.priority_class === 'community' || v.priority_class === 'commercial') return v.priority_class;
  if (v.source === 'kn') return obj(v.kn).is_community ? 'community' : 'commercial';
  return 'unknown';
}

/** Where it plays from (on the box, our cloud mirror, or a YouTube download). Never shown to singers: only the file size is. */
export function availability(v: SearchVersion): { tier: 'sure' | 'high' | 'likely'; bytes?: number } {
  if (v.source === 'local') return { tier: 'sure' };
  const divebar = obj(obj(v.kn).divebar);
  if (str(divebar.file_id)) {
    const size = divebar.file_size;
    return { tier: 'high', ...(typeof size === 'number' && size > 0 ? { bytes: size } : {}) };
  }
  return { tier: 'likely' };
}

/** "MP4", "CDG+MP3", "YouTube" … (sing.js _versionFormat). */
export function versionFormat(v: SearchVersion): string {
  const fromExt = (s: string) => /\.([a-z0-9]+)$/i.exec(s)?.[1]?.toUpperCase() ?? '';
  const norm = (f: string) => {
    const up = f.toUpperCase();
    return up === 'ZIP' || up === 'CDG_ZIP' || up === 'CDG-ZIP' ? 'CDG+MP3' : up;
  };
  if (v.source === 'local') {
    const local = obj(v.local);
    return norm(str(local.format) || fromExt(str(local.filename) || str(local.path))) || 'FILE';
  }
  const divebar = obj(obj(v.kn).divebar);
  if (str(divebar.file_id)) return norm(str(divebar.format) || fromExt(str(divebar.drive_path))) || 'FILE';
  return 'YouTube';
}

/** The producer's display name, or null when unknown (a raw disc id is shown as a library file instead). */
export function brandName(v: SearchVersion): string | null {
  const kn = obj(v.kn);
  return v.priority_display || str(kn.brand_name) || str(kn.brand_code) || null;
}

/** "9 MB" (sing.js _humanFileSize). */
export function humanSize(bytes: number): string {
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(0)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** ▶ on a row: plays a preview of that version. The glyph is an icon; the label names the song. */
export function PreviewButton({ testID, label, onPress }: { testID: string; label: string; onPress: () => void }) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-lg border border-border-strong"
    >
      <Ionicons name="play" size={18} color={colors.text} accessibilityElementsHidden importantForAccessibility="no" />
    </Tappable>
  );
}

export type SendButtonProps = {
  testID: string;
  /** "Request" / "Swap". */
  label: string;
  /** Read by screen readers: names the song ("Request Hello"). */
  accessibilityLabel: string;
  onPress: () => void;
  /** This button's request is on its way. */
  sending?: boolean;
  /** Another row's request is on its way. */
  disabled?: boolean;
  /** `primary` is the row's one-tap Request; `quiet` is every other send (a version in the list, a near-miss). */
  tone?: 'primary' | 'quiet';
};

/** The one-tap Request on a search row (no confirm step, as on the web singer page since kjbox v0.145). */
export function SendButton({ testID, label, accessibilityLabel, onPress, sending, disabled, tone = 'primary' }: SendButtonProps) {
  const inactive = Boolean(sending || disabled);
  const primary = tone === 'primary';
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: Boolean(sending) }}
      disabled={inactive}
      onPress={onPress}
      className={`min-h-11 min-w-20 items-center justify-center rounded-lg px-4 ${primary ? 'bg-primary' : 'border border-border-strong'} ${
        disabled && !sending ? 'opacity-50' : ''
      }`}
    >
      {sending ? (
        <ActivityIndicator testID={`${testID}-spinner`} size="small" color={primary ? colors.primaryFg : colors.text} />
      ) : (
        <Text variant="label" className={primary ? 'font-bold text-primary-fg' : ''}>
          {label}
        </Text>
      )}
    </Tappable>
  );
}

export type VersionFactsProps = {
  version: SearchVersion;
  /** testID prefix, e.g. `tonight-version-0-1`. */
  testID: string;
  /** Opens the explainer sheet. */
  onInfo: () => void;
  /** Adds the format ("MP4") after the producer: only useful when telling versions apart. */
  showFormat?: boolean;
};

/** "Original · Brand" (or "Cover band · Brand · MP4"): one line, and a tap explains it. Never how reliable it is. */
export function VersionFacts({ version, testID, onInfo, showFormat }: VersionFactsProps) {
  const t = useTranslations('tonight.request.version');
  const cls = versionClass(version);
  const local = obj(version.local);
  const name = brandName(version);
  const brand = name ?? (str(local.disc_id) ? t('libraryFile', { id: str(local.disc_id) }) : t('unknownBrand'));
  const pill = cls === 'community' ? t('original') : cls === 'commercial' ? t('coverBand') : null;
  const rest = showFormat ? `${brand} · ${versionFormat(version)}` : brand;
  return (
    <Tappable
      testID={`${testID}-info`}
      accessibilityRole="button"
      accessibilityLabel={pill ? `${pill}, ${rest}` : rest}
      feedback="opacity"
      hitSlop={6}
      onPress={onInfo}
      className="flex-row flex-wrap items-center gap-x-1.5 self-start"
    >
      {pill ? (
        <Text
          testID={`${testID}-class`}
          variant="caption"
          // Neutral, like every library and source pill: green is kept for a positive state (fit, your turn, confirmed).
          className="overflow-hidden rounded-full bg-surface-raised px-2 py-0.5"
        >
          {pill}
        </Text>
      ) : null}
      <Text testID={`${testID}-brand`} variant="muted" numberOfLines={1} className="shrink">
        {rest}
      </Text>
    </Tappable>
  );
}

export type VersionRowProps = {
  version: SearchVersion;
  /** testID prefix, e.g. `tonight-version-0-1`. */
  testID: string;
  /** The auto-pick (versions[0]) gets "Best". */
  best?: boolean;
  onInfo: () => void;
  /** ▶ Preview (shown only when wired). */
  onPreview?: () => void;
  previewLabel: string;
  /** The row's own one-tap send for this exact version. */
  send: Omit<SendButtonProps, 'testID' | 'tone'>;
};

/** One version in a song's expanded list: Best, Original / Cover band · producer · format, ▶ and its own Request. */
export function VersionRow({ version, testID, best, onInfo, onPreview, previewLabel, send }: VersionRowProps) {
  const t = useTranslations('tonight.request.version');
  return (
    <View testID={testID} className="flex-row flex-wrap items-center gap-2 ps-3">
      <View className="min-w-[40%] flex-1 flex-row flex-wrap items-center gap-x-1.5">
        {best ? (
          <Text testID={`${testID}-best`} variant="caption" className="rounded-full bg-gold/20 px-2 py-0.5 text-gold">
            {t('best')}
          </Text>
        ) : null}
        <VersionFacts version={version} testID={testID} onInfo={onInfo} showFormat />
      </View>
      <View className="flex-row items-center gap-2">
        {onPreview ? <PreviewButton testID={`${testID}-preview`} label={previewLabel} onPress={onPreview} /> : null}
        <SendButton testID={`${testID}-pick`} tone="quiet" {...send} />
      </View>
    </View>
  );
}
