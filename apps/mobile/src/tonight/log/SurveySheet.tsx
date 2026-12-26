import { isolate, useTranslations } from '@nomad/i18n';
import { Button, Tappable, Text, TextField } from '@nomad/ui';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { TonightSheet } from '../TonightSheet';
import { artistLabel, useLogStore, type LogSurvey } from './logStore';

/** decide caps survey notes at 2000 characters. */
export const SURVEY_NOTES_MAX = 2000;

export type SurveySheetProps = {
  /** The log record id (`kj_…` history_id or `app_…`). null: closed. */
  entryId: string | null;
  artist: string;
  title: string;
  /** Called after save or skip (the sheet is then done with this song). */
  onDone?: () => void;
  /** Previous answers to start from (reopened from "How did it go?"). */
  initial?: LogSurvey;
};

type Feel = NonNullable<LogSurvey['feel']>;
type Key = NonNullable<LogSurvey['key']>;
const FEELS: Feel[] = ['great', 'ok', 'bad'];
const KEYS: Key[] = ['too_low', 'right', 'too_high'];
type Vibe = NonNullable<LogSurvey['vibes']>[number];
type Reason = NonNullable<LogSurvey['reasons']>[number];
const VIBES: Vibe[] = ['party', 'ballad', 'warm_up', 'duet', 'emotional', 'rock_out', 'singalong'];
const REASONS: Reason[] = ['out_of_range', 'too_hard', 'crowd_quiet', 'awkward_music', 'too_long', 'didnt_know_it'];
const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const CROWD = ['yes', 'no'] as const;
/**
 * The questions scroll inside the sheet and Save / Not now stay pinned under them: with the vibe and why chips the
 * form is taller than the sheet's 85% cap, which clipped both buttons off the bottom of an iPhone 17 Pro.
 */
const BODY_STYLE = { flexShrink: 1 } as const;
const SCROLL_STYLE = { flexGrow: 0, flexShrink: 1 } as const;

function Chip({ testID, label, selected, onPress }: { testID: string; label: string; selected: boolean; onPress: () => void }) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`min-h-11 justify-center rounded-full border px-4 ${selected ? 'border-primary bg-primary/15' : 'border-border bg-card'}`}
    >
      <Text className={selected ? 'font-semibold text-primary' : ''}>{label}</Text>
    </Tappable>
  );
}

/** One of the three big "how was it" answers: a full-width target for a singer just off stage, drink in hand. */
function FeelButton({ testID, label, selected, onPress }: { testID: string; label: string; selected: boolean; onPress: () => void }) {
  return (
    <Tappable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      className={`min-h-14 items-center justify-center rounded-xl border px-4 py-2 ${selected ? 'border-primary bg-primary/15' : 'border-border-strong bg-card'}`}
    >
      <Text variant="subtitle" className={selected ? 'text-primary' : ''}>
        {label}
      </Text>
    </Tappable>
  );
}

/**
 * The post-song survey (spec §6.3). It opens on one question, how it felt, as three large buttons: that tap saves at
 * once, so closing the sheet afterwards keeps the answer. The other questions (key, crowd-pleaser, vibe, what got in
 * the way, notes) then appear with Done. Every answer is optional; it never blocks (closing it without a tap skips,
 * ruling E8-R3). Saving goes through the log store and the outbox (`{survey}` only; decide merges the sub-fields).
 */
export function SurveySheet({ entryId, artist, title, onDone, initial }: SurveySheetProps) {
  const t = useTranslations('tonight.survey');
  const skip = () => {
    if (entryId) useLogStore.getState().skipSurvey(entryId);
    onDone?.();
  };
  return (
    // holdsSurvey={false}: the survey must not hold itself back (the night screen already keeps the automatic one
    // closed while a manual "How did it go?" is open).
    <TonightSheet
      holdsSurvey={false}
      visible={entryId !== null}
      onClose={skip}
      title={t('title')}
      testID="survey"
      closeLabel={t('close')}
    >
      {/* Keyed by the song: a new song starts with blank answers. */}
      {entryId ? <SurveyForm key={entryId} entryId={entryId} artist={artist} title={title} initial={initial} onSkip={skip} onDone={onDone} /> : null}
    </TonightSheet>
  );
}

function SurveyForm({
  entryId,
  artist,
  title,
  onSkip,
  onDone,
  initial,
}: {
  initial?: LogSurvey;
  entryId: string;
  artist: string;
  title: string;
  onSkip: () => void;
  onDone?: () => void;
}) {
  const t = useTranslations('tonight.survey');
  const tOther = useTranslations('tonight.other');
  const [feel, setFeel] = useState<Feel | null>(initial?.feel ?? null);
  const [key, setKey] = useState<Key | null>(initial?.key ?? null);
  const [crowd, setCrowd] = useState<boolean | null>(initial?.crowd_pleaser ?? null);
  const [vibes, setVibes] = useState<Vibe[]>(initial?.vibes ?? []);
  const [reasons, setReasons] = useState<Reason[]>(initial?.reasons ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  // Editing earlier answers shows every question straight away; a new survey shows them after the first tap.
  const [revealed, setRevealed] = useState(() => Boolean(initial && Object.values(initial).some((v) => v !== undefined && v !== null)));

  const pickFeel = (v: Feel) => {
    setFeel(v);
    setRevealed(true);
    // Saved now, not at Done: a singer who taps once and swipes the sheet away has still answered.
    if (v !== feel) useLogStore.getState().saveSurvey(entryId, { feel: v });
  };

  const save = () => {
    const trimmed = notes.trim();
    // "What got in the way?" only applies to ok/bad: a reason picked before switching to great is dropped.
    const whyAsked = feel === 'ok' || feel === 'bad';
    const sendReasons = whyAsked && reasons.length > 0;
    const sendVibes = vibes.length > 0;
    // Edit mode: only a field that had values in `initial` and is now empty is cleared (reasons also when the feel is
    // now great, where "what got in the way?" no longer applies).
    const clear: ('vibes' | 'reasons' | 'notes')[] = [];
    if (!trimmed && initial?.notes?.trim()) clear.push('notes');
    if (!sendVibes && initial?.vibes?.length) clear.push('vibes');
    if (!sendReasons && initial?.reasons?.length) clear.push('reasons');
    useLogStore.getState().saveSurvey(
      entryId,
      {
        ...(feel ? { feel } : {}),
        ...(key ? { key } : {}),
        ...(crowd !== null ? { crowd_pleaser: crowd } : {}),
        ...(sendVibes ? { vibes } : {}),
        ...(sendReasons ? { reasons } : {}),
        ...(trimmed ? { notes: trimmed } : {}),
      },
      clear,
    );
    onDone?.();
  };

  return (
    <View style={BODY_STYLE}>
      <ScrollView testID="survey-scroll" style={SCROLL_STYLE} contentContainerClassName="gap-4 pb-2" keyboardShouldPersistTaps="handled">
        <Text variant="muted">{t('song', { title: isolate(title), artist: isolate(artistLabel(artist, tOther('unknownArtist'))) })}</Text>
        <View className="gap-2" accessibilityRole="radiogroup">
          <Text variant="subtitle">{t('feelQuestion')}</Text>
          {FEELS.map((v) => (
            <FeelButton key={v} testID={`survey-feel-${v}`} label={t(`feel.${v}`)} selected={feel === v} onPress={() => pickFeel(v)} />
          ))}
        </View>
        {revealed ? (
          <>
        <View className="gap-2">
          <Text className="font-semibold">{t('keyQuestion')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {KEYS.map((v) => (
              <Chip key={v} testID={`survey-key-${v}`} label={t(`key.${v}`)} selected={key === v} onPress={() => setKey(key === v ? null : v)} />
            ))}
          </View>
        </View>
        <View className="gap-2">
          <Text className="font-semibold">{t('crowdQuestion')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {CROWD.map((v) => {
              const value = v === 'yes';
              return (
                <Chip
                  key={v}
                  testID={`survey-crowd-${v}`}
                  label={t(`crowd.${v}`)}
                  selected={crowd === value}
                  onPress={() => setCrowd(crowd === value ? null : value)}
                />
              );
            })}
          </View>
        </View>
        <View className="gap-2">
          <Text className="font-semibold">{t('vibesLabel')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {VIBES.map((v) => (
              <Chip key={v} testID={`survey-vibe-${v}`} label={t(`vibe.${v}`)} selected={vibes.includes(v)} onPress={() => setVibes(toggle(vibes, v))} />
            ))}
          </View>
        </View>
        {feel === 'ok' || feel === 'bad' ? (
          <View className="gap-2">
            <Text className="font-semibold">{t('reasonsLabel')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {REASONS.map((v) => (
                <Chip
                  key={v}
                  testID={`survey-reason-${v}`}
                  label={t(`reason.${v}`)}
                  selected={reasons.includes(v)}
                  onPress={() => setReasons(toggle(reasons, v))}
                />
              ))}
            </View>
          </View>
        ) : null}
        <TextField
          testID="survey-notes"
          label={t('notesLabel')}
          placeholder={t('notesPlaceholder')}
          value={notes}
          onChangeText={(s) => setNotes(s.slice(0, SURVEY_NOTES_MAX))}
          autoCapitalize="sentences"
        />
          </>
        ) : null}
      </ScrollView>
      <View testID="survey-actions" className="gap-2 pt-3">
        {revealed ? (
          // Keys: two different buttons, not one that changes. Reused in place on Android, the pink Done came up
          // with no label (seen in the Tonight tour right after the first tap).
          <Button key="save" testID="survey-save" label={t('done')} onPress={save} />
        ) : (
          <Button key="skip" testID="survey-skip" variant="secondary" label={t('skip')} onPress={onSkip} />
        )}
      </View>
    </View>
  );
}
