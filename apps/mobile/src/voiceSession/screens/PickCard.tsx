import type { NextSongOut } from '@nomad/api-decide';
import { isolate, useTranslations } from '@nomad/i18n';
import { Button, Text } from '@nomad/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { StepLayout } from '../../voice/StepLayout';
import { TextButton } from './TextButton';
import type { SkipReason } from '../useVoiceSession';

export type PickCardProps = {
  song: NextSongOut;
  /** decide's attempt number for this song (1 = the first song). */
  attemptN: number;
  busy: boolean;
  onKnow: () => void;
  onSkip: (reason: SkipReason) => void;
  onFinish: () => void;
  /** The posture / warmth chip. */
  context?: ReactNode;
};

/** The offered song (spec §4.3 step 1): why it was picked, one primary (sing it), two quiet ways to skip it, and Finish at the top once a song is in. */
export function PickCard({ song, attemptN, busy, onKnow, onSkip, onFinish, context }: PickCardProps) {
  const t = useTranslations('voiceSession');
  const canFinish = attemptN > 1;
  return (
    <StepLayout
      testID="vs-pick"
      footer={
        <>
          <Button testID="vs-pick-know" label={t('pick.know')} disabled={busy} onPress={onKnow} />
          <View className="flex-row flex-wrap justify-center gap-x-4">
            <TextButton testID="vs-pick-dont-know" label={t('pick.dontKnow')} disabled={busy} onPress={() => onSkip('dont_know')} />
            <TextButton testID="vs-pick-else" label={t('pick.else')} disabled={busy} onPress={() => onSkip('something_else')} />
          </View>
        </>
      }
    >
      {/* The screen's top row: where the session is, and the way out of it once a song is in. */}
      <View className="flex-row items-center justify-between gap-2">
        <Text testID="vs-progress" variant="muted" className="flex-1">
          {t('progress', { n: attemptN })}
        </Text>
        {canFinish ? <TextButton testID="vs-finish" label={t('pick.finish')} disabled={busy} onPress={onFinish} /> : null}
      </View>
      <View className="gap-2 rounded-2xl border border-border bg-card p-4">
        <Text testID="vs-pick-reason" className="font-semibold text-gold">
          {t(`reason.${song.reason_type}`)}
        </Text>
        <Text testID="vs-pick-title" className="text-3xl font-bold">
          {isolate(song.title)}
        </Text>
        <Text testID="vs-pick-artist" className="text-lg">
          {isolate(song.artist)}
        </Text>
        <Text variant="muted">{t('pick.version', { brand: isolate(song.version.brand_name) })}</Text>
      </View>
      {context ? <View className="items-start">{context}</View> : null}
    </StepLayout>
  );
}
