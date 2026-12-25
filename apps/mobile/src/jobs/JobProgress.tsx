import { Ionicons } from '@expo/vector-icons';
import { jobStep } from '@nomad/core';
import { useTranslations } from '@nomad/i18n';
import { colors, Text } from '@nomad/ui';
import { ActivityIndicator, View } from 'react-native';

import { useNotificationsAllowed } from '../notifications/useNotificationsAllowed';

export const STEP_KEYS = ['audio', 'separated', 'lyrics', 'video', 'youtube'] as const;
const TOTAL = STEP_KEYS.length;

type Working = { job_id: string; status: string; progress: number };

/** "Step 2 of 5 · Separating the vocals"; "Starting…" before the first step (a new or unknown status). */
export function useStepLine(status: string): string {
  const t = useTranslations('jobs');
  const { step } = jobStep(status);
  const key = STEP_KEYS[step - 1];
  return key ? t('stepOf', { step, total: TOTAL, label: t(`steps.${key}`) }) : t('starting');
}

export function ProgressBar({ job }: { job: Working }) {
  const pct = Math.min(100, Math.max(0, job.progress));
  return (
    <View
      testID={`job-progress-${job.job_id}`}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      className="h-2 overflow-hidden rounded-full bg-border"
    >
      <View className="h-full bg-primary" style={{ width: `${pct}%` }} />
    </View>
  );
}

/** The job runs on our servers: say so, and say how the person finds out (a notification only if they are allowed). */
export function CanCloseLine({ id }: { id: string }) {
  const t = useTranslations('jobs');
  const allowed = useNotificationsAllowed();
  // Until the permission is known, promise nothing.
  if (allowed === null) return null;
  return (
    <Text variant="muted" testID={`job-can-close-${id}`}>
      {allowed ? t('canClose') : t('canCloseNoPush')}
    </Text>
  );
}

export function SlowLine({ job }: { job: Working }) {
  const t = useTranslations('jobs');
  if (!jobStep(job.status).slow) return null;
  return (
    <Text variant="muted" testID={`job-slow-${job.job_id}`}>
      {t('slow')}
    </Text>
  );
}

/** The compact progress on a Make tab card: one line, the bar, and that the app can be closed. No time estimate. */
export function CompactProgress({ job }: { job: Working }) {
  const line = useStepLine(job.status);
  return (
    <View className="gap-2">
      <Text testID={`job-step-line-${job.job_id}`} variant="label">
        {line}
      </Text>
      <ProgressBar job={job} />
      <SlowLine job={job} />
      <CanCloseLine id={job.job_id} />
    </View>
  );
}

/**
 * The five steps on the job screen. Done, current and to do differ by shape, not only colour: a tick, a spinner
 * and an empty circle. A finished step reads in the past tense.
 */
export function StepList({ job }: { job: Working }) {
  const t = useTranslations('jobs');
  const { step } = jobStep(job.status);
  return (
    <View testID={`job-steps-${job.job_id}`} className="gap-1">
      {step === 0 ? (
        <Text testID={`job-starting-${job.job_id}`} variant="label">
          {t('starting')}
        </Text>
      ) : null}
      {STEP_KEYS.map((key, i) => {
        const n = i + 1;
        // `step` is the stage the job is in now: earlier stages are done, later ones still to come.
        const state = n < step ? 'done' : n === step ? 'current' : 'todo';
        const label = state === 'done' ? t(`stepsDone.${key}`) : t(`steps.${key}`);
        return (
          <View
            key={key}
            testID={`job-step-${job.job_id}-${n}`}
            accessible
            accessibilityLabel={t(`stepState.${state}`, { label })}
            accessibilityState={{ checked: state === 'done', selected: state === 'current' }}
            className="min-h-9 flex-row items-center gap-3"
          >
            <View className="size-6 items-center justify-center">
              {state === 'done' ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.success} />
              ) : state === 'current' ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="ellipse-outline" size={20} color={colors.muted} />
              )}
            </View>
            <Text variant={state === 'current' ? 'bodyStrong' : state === 'done' ? 'body' : 'muted'} className="shrink">
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
