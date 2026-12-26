import { getSongCrowd, type SongCrowd } from '@nomad/api-decide';
import { useTranslations } from '@nomad/i18n';
import { Text } from '@nomad/ui';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '../auth/store';
import { useOffline } from '../net/useOffline';
import { useUserKey } from './account';
import { useSyncedVoiceKey } from './useRecsGoTos';

/** decide's voice buckets (spec §6.7) → their `song.crowd.bucket.*` sentence. */
const BUCKETS = ['bass', 'baritone', 'tenor', 'alto', 'mezzo', 'soprano'] as const;
type Bucket = (typeof BUCKETS)[number];
const isBucket = (b: string | null | undefined): b is Bucket => !!b && (BUCKETS as readonly string[]).includes(b);

/** "Most singers found it a bit high" from this share of too-high answers. */
export const CROWD_MOSTLY_HIGH_SHARE = 0.6;

/**
 * A share of singers in words. Exact figures ("8 of 11", "72%") can give away one person's answer in a small
 * group, so the line only ever says most, about half or few.
 */
export type CrowdBand = 'most' | 'half' | 'few';
export const CROWD_MOST_SHARE = 0.6;
export const CROWD_HALF_SHARE = 0.4;
export const crowdBand = (share: number): CrowdBand => (share >= CROWD_MOST_SHARE ? 'most' : share >= CROWD_HALF_SHARE ? 'half' : 'few');

type Line = { kind: 'bucket'; bucket: Bucket; band: CrowdBand } | { kind: 'mostlyHigh' } | { kind: 'overall'; band: CrowdBand };

/**
 * Which line decide's figure gives, or null. decide applies the thresholds (≥ 5 singers overall, ≥ 5 in the viewer's
 * bucket) and sends nulls below them, so this only reads what is there and never derives a figure decide didn't send.
 * The viewer's own bucket first; then "mostly too high" (otherwise unreachable: decide's too-high share only comes
 * with the overall figure); then every singer.
 */
export function crowdLine(c: SongCrowd | undefined): Line | null {
  if (!c) return null;
  if (isBucket(c.bucket) && c.bucket_comfortable_share != null) {
    return { kind: 'bucket', bucket: c.bucket, band: crowdBand(c.bucket_comfortable_share) };
  }
  if (c.too_high_share != null && c.too_high_share >= CROWD_MOSTLY_HIGH_SHARE) return { kind: 'mostlyHigh' };
  if (c.singers != null && c.comfortable_share != null) return { kind: 'overall', band: crowdBand(c.comfortable_share) };
  return null;
}

/**
 * The song page's crowd singability line (Phase 4b, spec §6.7), in words: "Most baritones found the key
 * comfortable", "About half of singers found the key comfortable" or "Most singers found it a bit high". Signed in only (decide reads the
 * viewer's bucket from their token). Offline it keeps the last answer this launch fetched, or shows nothing.
 */
export function SongCrowdLine({ songKey }: { songKey: string }) {
  const t = useTranslations('song.crowd');
  const signedIn = useAuth((s) => s.state.status === 'signedIn');
  const userKey = useUserKey();
  const offline = useOffline();
  // decide reads the viewer's bucket from the voice profile it has: a newly synced profile refetches (as recs do).
  // While a new profile is still being sent, the last synced key stays (no blank line meanwhile).
  const voice = useSyncedVoiceKey();
  const q = useQuery({
    queryKey: ['decide', userKey, 'crowd', songKey, voice],
    queryFn: () => getSongCrowd(songKey),
    enabled: signedIn && userKey !== null && !offline,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
  const line = signedIn ? crowdLine(q.data) : null;
  if (!line) return null;
  const text =
    line.kind === 'bucket'
      ? t(`bucket.${line.bucket}.${line.band}`)
      : line.kind === 'mostlyHigh'
        ? t('mostlyHigh')
        : t(`overall.${line.band}`);
  return <Text testID="song-crowd">{text}</Text>;
}
