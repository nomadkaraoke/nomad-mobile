import type { MeSong } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { ActionTile, BrandIcon, colors, PianoStrip, StartText, Text, type BrandId, Tappable } from '@nomad/ui';
import { router, type Href } from 'expo-router';
import { useMemo } from 'react';
import { I18nManager, View } from 'react-native';

import { brandFor, useSourceName } from '../discover/connect/ConnectedSources';
import { useServicesSummary } from '../discover/connect/queries';
import { useVoiceProfile } from '../voice/useVoiceProfile';
import { noteRange, useVoiceLabels } from '../voice/voiceLabels';
import { stripBounds } from '../voice/VoiceResult';

const go = (href: string) => () => router.push(href as Href);

/** One setup step still to do, as a plain row: neutral, so the page's pink stays for what is selected. */
function Cta({ testID, title, hint, onPress }: { testID: string; title: string; hint: string; onPress: () => void }) {
  return (
    <Tappable
      testID={testID}
      feedback="fill"
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      onPress={onPress}
      className="min-h-11 flex-row items-center justify-between gap-2 rounded-lg bg-surface-raised px-3 py-2"
    >
      <View className="flex-1">
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="muted">{hint}</Text>
      </View>
      <Ionicons name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
    </Tappable>
  );
}

/**
 * The top of Me: a compact music profile (voice range, connected sources, counts) with Manage. With neither a
 * voice nor any music yet, one prompt offers the two steps side by side; with one of them missing, that step is
 * a single row. Each goes straight into its setup (voice test, Connect).
 */
export function ProfileSummaryCard({ items }: { items: MeSong[] }) {
  const t = useTranslations('me.home');
  const labels = useVoiceLabels();
  const { profile } = useVoiceProfile();
  const summary = useServicesSummary();
  const sourceName = useSourceName();
  const connected = useMemo(() => (summary.data?.sources ?? []).filter((s) => s.connected), [summary.data]);
  const brands = useMemo(() => [...new Set(connected.map((s) => brandFor(s.source)).filter((b): b is BrandId => b !== null))], [connected]);
  const sung = items.filter((s) => s.times_sung > 0).length;
  const saved = items.filter((s) => s.loved).length;
  // decide's total, deduplicated by library identity across sources (absent from an older decide: hide it).
  const known = summary.data?.known_songs;

  let strip = null;
  if (profile) {
    const [lo, hi] = stripBounds(profile.lowMidi, profile.highMidi);
    const marks = [];
    for (let m = profile.lowMidi; m <= profile.highMidi; m++) {
      marks.push({ midi: m, color: m >= profile.comfortLow && m <= profile.comfortHigh ? colors.gold : colors.primary });
    }
    strip = (
      <View className="gap-1">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text testID="me-profile-voice-type" className="flex-1 font-semibold" numberOfLines={1}>
            {labels.likely(profile)}
          </Text>
          <StartText className="text-primary">{t('voiceRange', { range: noteRange(profile.lowMidi, profile.highMidi) })}</StartText>
        </View>
        <PianoStrip testID="me-profile-keys" lowMidi={lo} highMidi={hi} height={28} marks={marks} accessibilityLabel={t('keysLabel')} />
      </View>
    );
  }

  return (
    <View testID="me-profile-card" className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center justify-between gap-2">
        <Text accessibilityRole="header" className="flex-1 text-lg font-bold">
          {t('profileTitle')}
        </Text>
        <Tappable
          testID="me-profile-manage"
          accessibilityRole="button"
          accessibilityLabel={t('manage')}
          accessibilityHint={t('manageHint')}
          onPress={go('/me/music-profile')}
          className="min-h-11 justify-center px-2"
        >
          <Text className="font-semibold text-primary">{t('manage')}</Text>
        </Tappable>
      </View>
      {!profile && connected.length === 0 && summary.data ? (
        <View testID="me-profile-setup" className="gap-2">
          <Text variant="muted">{t('profilePrompt')}</Text>
          <View className="flex-row gap-2">
            <ActionTile testID="me-profile-voice-cta" icon="mic-outline" label={t('voiceCta')} onPress={go('/discover/voice')} />
            <ActionTile testID="me-profile-connect" icon="musical-notes-outline" label={t('connectCta')} onPress={go('/discover/connect')} />
          </View>
        </View>
      ) : (
        <>
          {strip ?? <Cta testID="me-profile-voice-cta" title={t('voiceCta')} hint={t('voiceHint')} onPress={go('/discover/voice')} />}
          {connected.length > 0 ? (
            <View testID="me-profile-sources" accessibilityLabel={t('sourcesLabel')} className="flex-row flex-wrap items-center gap-2">
              {/* The marks stand alone here (no names next to them), so each one is announced by its service's name. */}
              {brands.map((b) => (
                <View key={b} testID={`me-profile-source-${b}`} accessible accessibilityRole="image" accessibilityLabel={sourceName(b)}>
                  <BrandIcon brand={b} size={24} />
                </View>
              ))}
            </View>
          ) : summary.data ? (
            <Cta testID="me-profile-connect" title={t('connectCta')} hint={t('connectHint')} onPress={go('/discover/connect')} />
          ) : null}
        </>
      )}
      <View className="flex-row flex-wrap gap-x-4 gap-y-1">
        {typeof known === 'number' ? (
          <Text testID="me-profile-known" variant="muted">
            {t('known', { count: known })}
          </Text>
        ) : null}
        <Text testID="me-profile-sung" variant="muted">
          {t('sung', { count: sung })}
        </Text>
        <Text testID="me-profile-saved" variant="muted">
          {t('saved', { count: saved })}
        </Text>
      </View>
    </View>
  );
}
