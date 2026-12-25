import { Ionicons } from '@expo/vector-icons';
import { useTranslations } from '@nomad/i18n';
import { colors, Tappable, Text } from '@nomad/ui';
import { router, type Href } from 'expo-router';
import { I18nManager, View } from 'react-native';

import { useAuth } from '../../auth/store';
import { userKeyFor } from '../../auth/userKey';
import { useVoiceStore } from '../../voice/voiceStore';
import { useVoiceFlags } from '../../voiceSession/debug/useVoiceDebug';
import { useServicesSummary } from '../connect/queries';
import { pickNextStep, useNextStepStore, type NextStep } from '../nextStep';

const NONE: readonly NextStep[] = [];

/** Where each step goes, and the testID its entry has always had (flows open Connect and the voice screens by it). */
const STEPS: Record<NextStep, { testID: string; href: string }> = {
  stale: { testID: 'discover-improve-stale', href: '/discover/connect/listenbrainz' },
  connect: { testID: 'discover-improve-connect', href: '/discover/connect' },
  voice: { testID: 'discover-improve-voice', href: '/discover/voice' },
  session: { testID: 'vs-entry-discover', href: '/discover/voice-session' },
};

/**
 * Above the picks: the single most useful setup step this account hasn't done or dismissed (a stalled listening
 * history, connecting music, the voice test, the voice session). Dismissing one shows the next; each stays
 * dismissed for this account on this phone. Every step also lives in Me → Your music profile.
 */
export function NextStepCard() {
  const t = useTranslations('discover.nextStep');
  const tc = useTranslations('common');
  const userKey = useAuth((s) => (s.state.status === 'signedIn' ? userKeyFor(s.state.session.email) : null));
  const dismissed = useNextStepStore((s) => (userKey ? s.dismissed[userKey] : undefined)) ?? NONE;
  const summary = useServicesSummary();
  const voice = useVoiceStore((s) => s.profile);
  const sessionEnabled = useVoiceFlags().data?.session_enabled === true;
  // Nothing until decide has said what is connected (or failed to): the card must not swap under a thumb.
  if (!userKey || summary.isPending) return null;
  const sources = summary.data?.sources;
  const step = pickNextStep(
    {
      stale: sources?.some((s) => s.status === 'stale') ?? false,
      hasMusic: sources ? sources.length > 0 : null,
      hasVoice: voice !== null,
      voiceFromSession: voice?.method === 'session',
      sessionEnabled,
    },
    dismissed,
  );
  if (!step) return null;
  const { testID, href } = STEPS[step];
  return (
    <View testID="discover-next-step" className="mb-1 mt-3 flex-row items-center rounded-xl border border-border bg-card ps-3">
      <Tappable
        testID={testID}
        accessibilityRole="button"
        onPress={() => router.push(href as Href)}
        className="min-h-14 flex-1 flex-row items-center gap-2 py-2.5"
      >
        <View className="flex-1">
          <Text variant="bodyStrong">{t(`${step}.title`)}</Text>
          <Text variant="muted">{t(`${step}.body`)}</Text>
        </View>
        <Ionicons name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'} size={18} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
      </Tappable>
      <Tappable
        testID="discover-next-step-dismiss"
        accessibilityRole="button"
        accessibilityLabel={tc('dismiss')}
        onPress={() => useNextStepStore.getState().dismiss(userKey, step)}
        className="h-12 w-12 items-center justify-center"
      >
        <Ionicons name="close" size={18} color={colors.muted} />
      </Tappable>
    </View>
  );
}
