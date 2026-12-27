import { Ionicons } from '@expo/vector-icons';
import type { Version } from '@nomad/api-decide';
import { useTranslations } from '@nomad/i18n';
import { colors, Icon, Tappable, Text, useToast } from '@nomad/ui';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { openYouTubeUrl } from '../../media/youtube';

/** Rows shown before "Show all N". */
export const VERSIONS_SHOWN = 5;

export type VersionListProps = {
  /** Best first (decide `rank_version`); may be capped below `total` by the search API. */
  versions: Version[];
  /** The song's full version count. */
  total: number;
  /** "Show all N" when `versions` holds fewer than `total` (opens the song page, which lists them all). */
  onShowAll?: () => void;
  /** Opens a community row's YouTube link (default: the system browser / YouTube app). */
  openUrl?: (url: string) => void;
};

const openExternal = (url: string) => void openYouTubeUrl(url).catch(() => {});

function VersionRow({ v, index, openUrl }: { v: Version; index: number; openUrl: (url: string) => void }) {
  const t = useTranslations('discover');
  const toast = useToast();
  const community = v.kind === 'community';
  const url = v.youtube_url;
  const copy = (link: string) =>
    void Clipboard.setStringAsync(link).then(
      () => toast.show({ message: t('linkCopied'), testID: 'version-link-copied' }),
      () => {},
    );
  const share = (link: string) => void Share.share({ message: `${v.brand_name}\n${link}` }).catch(() => {});
  return (
    <View testID={`version-row-${index}`} className="flex-row items-center justify-between gap-1 rounded-lg bg-card py-1 pe-1 ps-3">
      <View className="min-h-11 flex-1 flex-row items-center gap-2">
        {/* Neutral: a library is not a judgement, and green is kept for voice fit. */}
        <Text testID={`version-row-${index}-kind`} variant="caption" className="overflow-hidden rounded-full bg-surface-raised px-2 py-0.5">
          {community ? t('community') : t('commercial')}
        </Text>
        <Text className="flex-1" numberOfLines={1}>
          {v.brand_name}
        </Text>
      </View>
      {url ? (
        <>
          <Tappable
            testID={`version-row-${index}-youtube`}
            accessibilityRole="link"
            onPress={() => openUrl(url)}
            className="min-h-11 flex-row items-center gap-1 px-2"
          >
            <Icon name="play" size={16} tone="primary" />
            <Text variant="label" className="text-primary">
              {t('youtube')}
            </Text>
          </Tappable>
          {/* For handing the link to the KJ or a friend. */}
          <Tappable
            testID={`version-row-${index}-copy`}
            accessibilityRole="button"
            accessibilityLabel={t('copyLink')}
            onPress={() => copy(url)}
            className="h-11 w-10 items-center justify-center"
          >
            <Ionicons name="copy-outline" size={18} color={colors.muted} />
          </Tappable>
          <Tappable
            testID={`version-row-${index}-share`}
            accessibilityRole="button"
            accessibilityLabel={t('shareLink')}
            onPress={() => share(url)}
            className="h-11 w-10 items-center justify-center"
          >
            <Ionicons name="share-outline" size={18} color={colors.muted} />
          </Tappable>
        </>
      ) : (
        <Text variant="muted" className="pe-2 text-xs">
          {t('libraryOrDisc')}
        </Text>
      )}
    </View>
  );
}

/**
 * "Karaoke versions (N)": Community / Commercial, the full brand name, and for a version on YouTube the link with
 * Copy link and Share; otherwise "in a library or on disc".
 */
export function VersionList({ versions, total, onShowAll, openUrl = openExternal }: VersionListProps) {
  const t = useTranslations('discover');
  const [expanded, setExpanded] = useState(false);
  const count = Math.max(total, versions.length);
  const shown = expanded ? versions : versions.slice(0, VERSIONS_SHOWN);
  const canShowAll = !expanded && count > VERSIONS_SHOWN;
  return (
    <View testID="version-list" className="gap-1.5">
      <Text variant="caption" className="uppercase">
        {t('versionsHeading', { count })}
      </Text>
      {shown.map((v, i) => (
        <VersionRow key={`${v.brand_code}-${i}`} v={v} index={i} openUrl={openUrl} />
      ))}
      {canShowAll ? (
        <Tappable
          testID="versions-show-all"
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => (versions.length >= count || !onShowAll ? setExpanded(true) : onShowAll())}
        >
          <Text variant="label" className="text-primary">
            {t('showAll', { count })}
          </Text>
        </Tappable>
      ) : null}
    </View>
  );
}
