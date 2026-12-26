import type { NextSongOut } from '@nomad/api-decide';
import {
  canSubmitQuiz,
  midiToName,
  type FalsettoCandidate,
  type LabelledNote,
  type NoteLabel,
  toggleWouldWorkIf,
  type PositionPrefill,
  type QuizAnswers,
  type QuizDifficulty,
  type QuizFeel,
  type QuizKnew,
  type QuizPosition,
  type QuizTag,
  type QuizVersionIssue,
  type QuizVersionQuality,
  type QuizVoiceNow,
  type QuizWouldSing,
  type QuizWouldWorkIf,
} from '@nomad/core';
import { isolate, useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { Button, colors, Tappable, Text } from '@nomad/ui';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { StepLayout } from '../../voice/StepLayout';
import type { SongRecording } from '../recording/useSongRecorder';
import { ChoiceGroup } from './ChoiceGroup';
import { FalsettoCatchUp } from './FalsettoCatchUp';

const FEEL: readonly QuizFeel[] = ['loved', 'fine', 'not_for_me'];
const POSITION: readonly QuizPosition[] = ['too_low', 'comfortable', 'too_high', 'both_ends'];
const DIFFICULTY: readonly QuizDifficulty[] = ['easy', 'stretch', 'couldnt'];
const KNEW: readonly QuizKnew[] = ['well', 'partly', 'barely'];
const SING: readonly QuizWouldSing[] = ['yes', 'yes_other_key', 'no'];
const WORK: readonly QuizWouldWorkIf[] = ['warmer', 'other_key', 'other_octave', 'practice', 'fine'];
const VOICE: readonly QuizVoiceNow[] = ['fresh', 'warm', 'tired'];
const VERSION: readonly QuizVersionQuality[] = ['good', 'not_great'];
const ISSUE: readonly QuizVersionIssue[] = ['no_intro', 'wrong_lyrics', 'bad_sync', 'low_quality'];
const TAG: readonly QuizTag[] = ['fast_lyrics', 'long_gaps', 'needed_warmup', 'crowd_song', 'mood_only'];

/** A single choice: tapping the chosen one again clears it (the optional questions can be un-answered). */
const pick = <V,>(current: V | null, v: V): V | null => (current === v ? null : v);
const toggle = <V,>(list: readonly V[], v: V): V[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export type QuizScreenProps = {
  song: NextSongOut;
  quiz: QuizAnswers;
  prefill: PositionPrefill | null;
  busy: boolean;
  setAnswer: (patch: Partial<QuizAnswers>) => void;
  onNext: () => void;
  /** Missed high notes to ask about (empty: no catch-up block). */
  catchUp?: FalsettoCandidate[];
  noteLabels?: LabelledNote[];
  take?: SongRecording | null;
  takeOffsetS?: number;
  onFalsetto?: (c: FalsettoCandidate, label: NoteLabel) => void;
};

/**
 * The after-song quiz (spec §4.3 step 3): the two required questions (how it felt, where it sat) on screen, the
 * optional ones under "Add more detail", closed for each new song unless one of them is already answered. Next stays
 * off until both required answers are in, and says so beside the button. Q2 is pre-filled from the recording when the
 * singer reached both ends of the song.
 */
const hasDetail = (q: QuizAnswers) =>
  q.difficulty !== null ||
  q.knew !== null ||
  q.wouldSing !== null ||
  q.wouldWorkIf.length > 0 ||
  q.voiceNow !== null ||
  q.versionQuality !== null ||
  q.versionIssues.length > 0 ||
  q.tags.length > 0;

export function QuizScreen({
  song,
  quiz,
  prefill,
  busy,
  setAnswer,
  onNext,
  catchUp = [],
  noteLabels = [],
  take = null,
  takeOffsetS = 0,
  onFalsetto,
}: QuizScreenProps) {
  const t = useTranslations('voiceSession.quiz');

  // Per song: a new song starts closed; answers restored for this song (a resumed session) show at once.
  const [opened, setOpened] = useState<{ song: string; open: boolean } | null>(null);
  const more = opened?.song === song.song_key ? opened.open : hasDetail(quiz);
  const ready = canSubmitQuiz(quiz);

  const suggested = prefill?.suggested ?? null;
  useEffect(() => {
    if (suggested && quiz.position === null) setAnswer({ position: suggested });
    // Once per song: only the suggestion matters, not later edits of the answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song.song_key, suggested]);

  return (
    <StepLayout
      testID="vs-quiz"
      footer={
        <>
          {ready ? null : (
            <Text testID="vs-quiz-need" variant="muted" className="text-center">
              {t('needBoth')}
            </Text>
          )}
          <Button testID="vs-quiz-next" label={t('next')} disabled={!ready || busy} onPress={onNext} />
        </>
      }
    >
      <Text testID="vs-quiz-title" variant="title">
        {isolate(song.title)}
      </Text>
      {catchUp.length > 0 ? (
        <FalsettoCatchUp
          candidates={catchUp}
          labels={noteLabels.filter((l) => l.source === 'quiz')}
          take={take}
          takeOffsetS={takeOffsetS}
          onAnswer={(c, l) => onFalsetto?.(c, l)}
        />
      ) : null}
      <ChoiceGroup
        title={t('feel.q')}
        values={FEEL}
        selected={quiz.feel}
        label={(v) => t(`feel.${v}`)}
        onPick={(v) => setAnswer({ feel: v })}
        idPrefix="vs-q-feel"
      />
      <View className="gap-2">
        <ChoiceGroup
          title={t('position.q')}
          values={POSITION}
          selected={quiz.position}
          label={(v) => t(`position.${v}`)}
          onPick={(v) => setAnswer({ position: v })}
          idPrefix="vs-q-position"
        />
        {prefill ? (
          <Text testID="vs-prefill" className="text-gold">
            {t('prefill', { high: isolate(midiToName(prefill.highest)), low: isolate(midiToName(prefill.lowest)) })}
          </Text>
        ) : null}
      </View>
      <Tappable
        testID="vs-quiz-more"
        accessibilityRole="button"
        accessibilityState={{ expanded: more }}
        onPress={() => setOpened({ song: song.song_key, open: !more })}
        className="min-h-11 flex-row items-center justify-between gap-2 border-t border-border pt-3"
      >
        <View className="flex-1">
          <Text variant="bodyStrong">{t('more')}</Text>
          <Text variant="muted">{t('moreHint')}</Text>
        </View>
        <Ionicons
          name={more ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={colors.muted}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </Tappable>
      {more ? (
        <View testID="vs-quiz-detail" className="gap-5">
          <ChoiceGroup
            title={t('difficulty.q')}
            values={DIFFICULTY}
            selected={quiz.difficulty}
            label={(v) => t(`difficulty.${v}`)}
            onPick={(v) => setAnswer({ difficulty: pick(quiz.difficulty, v) })}
            idPrefix="vs-q-difficulty"
          />
          <ChoiceGroup
            title={t('knew.q')}
            values={KNEW}
            selected={quiz.knew}
            label={(v) => t(`knew.${v}`)}
            onPick={(v) => setAnswer({ knew: pick(quiz.knew, v) })}
            idPrefix="vs-q-knew"
          />
          <ChoiceGroup
            title={t('sing.q')}
            values={SING}
            selected={quiz.wouldSing}
            label={(v) => t(`sing.${v}`)}
            onPick={(v) => setAnswer({ wouldSing: pick(quiz.wouldSing, v) })}
            idPrefix="vs-q-sing"
          />
          <ChoiceGroup
            title={t('work.q')}
            values={WORK}
            selected={quiz.wouldWorkIf}
            label={(v) => t(`work.${v}`)}
            onPick={(v) => setAnswer({ wouldWorkIf: toggleWouldWorkIf(quiz, v).wouldWorkIf })}
            idPrefix="vs-q-work"
            multi
          />
          <ChoiceGroup
            title={t('voice.q')}
            values={VOICE}
            selected={quiz.voiceNow}
            label={(v) => t(`voice.${v}`)}
            onPick={(v) => setAnswer({ voiceNow: pick(quiz.voiceNow, v) })}
            idPrefix="vs-q-voice"
          />
          <View className="gap-2">
            <ChoiceGroup
              title={t('version.q')}
              values={VERSION}
              selected={quiz.versionQuality}
              label={(v) => t(`version.${v}`)}
              onPick={(v) => {
                const next = pick(quiz.versionQuality, v);
                setAnswer(next === 'not_great' ? { versionQuality: next } : { versionQuality: next, versionIssues: [] });
              }}
              idPrefix="vs-q-version"
            />
            {quiz.versionQuality === 'not_great' ? (
              <ChoiceGroup
                values={ISSUE}
                selected={quiz.versionIssues}
                label={(v) => t(`issue.${v}`)}
                onPick={(v) => setAnswer({ versionIssues: toggle(quiz.versionIssues, v) })}
                idPrefix="vs-q-issue"
                multi
              />
            ) : null}
          </View>
          <ChoiceGroup
            title={t('tag.q')}
            values={TAG}
            selected={quiz.tags}
            label={(v) => t(`tag.${v}`)}
            onPick={(v) => setAnswer({ tags: toggle(quiz.tags, v) })}
            idPrefix="vs-q-tag"
            multi
          />
        </View>
      ) : null}
    </StepLayout>
  );
}
