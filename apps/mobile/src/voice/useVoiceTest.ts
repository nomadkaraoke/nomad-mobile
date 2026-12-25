import {
  chestRangeBelowFalsetto,
  classifyVoice,
  createHeldNoteTracker,
  gateFrames,
  noiseFloor,
  summarizeRange,
  type Classification,
  type HeldNote,
  type PitchFrame,
  type RangeSummary,
  type VoicedFrame,
} from '@nomad/core';
import { useEffect, useState } from 'react';
import { createFramer, FRAME_SIZE } from './framer';
import type { PitchSource } from './pitchSource';

export type VoiceStep =
  | 'intro'
  | 'permission-denied'
  | 'permission-blocked'
  | 'mic-busy'
  | 'low' | 'high' | 'high-falsetto' | 'sing' | 'result' | 'no-notes';
/** `falsettoHigh`: the high step's top note when the singer said it was falsetto (then kept out of `range`). */
export type VoiceResult = { range: RangeSummary; voice: Classification; falsettoHigh: number | null };
/** The answer to "Was your top note falsetto or head voice?" (null: skipped). */
export type HighFalsettoAnswer = 'yes' | 'no' | 'unsure' | null;
type ActiveStep = 'low' | 'high' | 'sing';
/** `ready`: the sing step shows its prompt and waits for "I'm ready" (mic off, no countdown). */
export type VoicePhase = 'ready' | 'quiet' | 'listening';

/** Wall-clock fallback for the quiet->listening switch, started when start() resolves; the audio clock normally wins. */
const QUIET_FALLBACK_MS = 2000;
const NOTE_TIMEOUT_MS = 20_000;
/** The free sing listens this long after "I'm ready" (15 s felt rushed). */
export const SING_MS = 30_000;
const PITCH_INTERVAL_MS = 1000 / 15;

/** The level meter's scale: −60 dBFS (a quiet room) reads 0 and −12 dBFS (singing close to the phone) reads 1. */
const LEVEL_FLOOR_DB = -60;
const LEVEL_CEILING_DB = -12;

/** A frame's RMS (0..1 of full scale) as a 0..1 meter level, on a decibel scale so quiet sounds still show. */
export function levelFromRms(rms: number): number {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (db - LEVEL_FLOOR_DB) / (LEVEL_CEILING_DB - LEVEL_FLOOR_DB)));
}

type Setters = {
  initialSource: PitchSource;
  setStep: (s: VoiceStep) => void;
  setPhase: (p: VoicePhase) => void;
  setLivePitch: (m: number | null) => void;
  setLevel: (level: number) => void;
  setHeld: (h: HeldNote[]) => void;
  setStepHeldCount: (n: number) => void;
  setResult: (r: VoiceResult | null) => void;
  setSingStartedAt: (t: number | null) => void;
  setHighTop: (m: number | null) => void;
};

function createMachine({
  initialSource,
  setStep,
  setPhase,
  setLivePitch,
  setLevel,
  setHeld,
  setStepHeldCount,
  setResult,
  setSingStartedAt,
  setHighTop,
}: Setters) {
  const r = {
    source: initialSource,
    gen: 0,
    unmounted: false,
    requesting: false,
    active: false,
    beginId: 0,
    rate: 16000,
    listening: false,
    step: 'intro' as VoiceStep,
    quiet: [] as PitchFrame[],
    floor: null as number | null,
    /**
     * The step's held notes over ALL its listening audio. A low/high step with a held note has no timeout, so a
     * singer who never taps Done keeps it growing; the tracker finalises closed segments (and old runs of one long
     * gap-free segment) and drops their frames, so memory and the per-buffer work stay bounded with no time cap.
     * (An earlier 20 s cap on collected frames dropped the notes a slide reaches last: its extremes.)
     */
    tracker: createHeldNoteTracker(),
    /** Gated frames since the last buffer's held-note update (a buffer with none skips the update). */
    newFrames: 0,
    /** The sing step's voiced frames, for the comfort percentiles in summarizeRange. Only the sing step collects
     * them, and it listens for SING_MS at most (~2.8k frames at 48 kHz), so this stays bounded. */
    singFrames: [] as VoicedFrame[],
    stepHeld: [] as HeldNote[],
    committed: [] as HeldNote[],
    timers: [] as ReturnType<typeof setTimeout>[],
    lastPitchAt: 0,
    retryTo: 'low' as ActiveStep,
    /** The high step's held notes (rounded) and its top, for the falsetto question. */
    highNotes: [] as number[],
    highTop: null as number | null,
    highFalsetto: null as HighFalsettoAnswer,
  };

  const setStepBoth = (s: VoiceStep) => {
    r.step = s;
    setStep(s);
  };

  /** Invalidates the running step: later buffers and timers do nothing. */
  const stopRun = () => {
    r.gen++;
    r.active = false;
    setSingStartedAt(null);
    for (const t of r.timers) clearTimeout(t);
    r.timers = [];
    r.source.stop();
  };

  const onFrame = (f: PitchFrame) => {
    // Quiet second = frames whose whole window ends by 1.0 s of audio time. The sliver of frames that start
    // before 1.0 s but end after it is ignored entirely (not floor, not notes).
    if (f.t + FRAME_SIZE / r.rate <= 1.0 + 1e-9) {
      r.quiet.push(f);
      return;
    }
    if (f.t < 1.0) return;
    if (!r.listening) {
      r.listening = true;
      setPhase('listening');
    }
    r.floor ??= noiseFloor(r.quiet);
    const [v] = gateFrames([f], r.floor);
    if (v) {
      r.tracker.push(v);
      r.newFrames++;
      if (r.step === 'sing') r.singFrames.push(v);
    }
    const now = Date.now();
    if (now - r.lastPitchAt >= PITCH_INTERVAL_MS) {
      r.lastPitchAt = now;
      setLivePitch(v ? v.midi : null);
      // Every listening frame moves the meter, voiced or not: it shows the mic hears something before a note is found.
      setLevel(levelFromRms(f.rms));
    }
  };
  const framer = createFramer(onFrame);

  const fail = (retryTo: ActiveStep) => {
    stopRun();
    r.retryTo = retryTo;
    setLivePitch(null);
    setStepBoth('no-notes');
  };

  /**
   * Ends the sing step, also while it still waits for "I'm ready" (the sing is optional): then there are no sing
   * frames and no sing notes, and summarizeRange takes comfort a quarter of the span in from the low and high notes.
   */
  const finishSing = () => {
    if (r.step !== 'sing') return;
    stopRun();
    const all = [...r.committed, ...r.tracker.notes()];
    const measured = summarizeRange(all, r.singFrames);
    const falsettoHigh = r.highFalsetto === 'yes' ? r.highTop : null;
    const range =
      measured && falsettoHigh !== null ? chestRangeBelowFalsetto(measured, r.highNotes, falsettoHigh) : measured;
    setLivePitch(null);
    if (!range) {
      r.committed = [];
      setHeld([]);
      fail('low');
      return;
    }
    setHeld(all);
    setResult({ range, voice: classifyVoice(range), falsettoHigh });
    setStepBoth('result');
  };

  const enterStep = async (s: ActiveStep): Promise<void> => {
    stopRun();
    const gen = r.gen;
    r.quiet = [];
    r.floor = null;
    r.tracker.reset();
    r.newFrames = 0;
    r.singFrames = [];
    r.stepHeld = [];
    r.lastPitchAt = 0;
    r.listening = false;
    r.active = true;
    framer.reset();
    setStepBoth(s);
    setPhase('quiet');
    setLivePitch(null);
    setStepHeldCount(0);
    setHeld(r.committed);

    const onBuffer: Parameters<PitchSource['start']>[0] = (b) => {
      if (gen !== r.gen) return;
      r.rate = b.sampleRate;
      r.newFrames = 0;
      framer.push(b);
      if (gen !== r.gen || r.newFrames === 0) return;
      const notes = r.tracker.notes();
      // Notes are only ever appended or grow at the end (finalised ones never change), so a change in count is the
      // only change the UI needs: Done enables on the first, and every held note's key stays pink.
      if (notes.length !== r.stepHeld.length) {
        setStepHeldCount(notes.length);
        setHeld([...r.committed, ...notes]);
      }
      r.stepHeld = notes;
    };
    try {
      await r.source.start(onBuffer, s);
    } catch {
      // Permission was just granted, so a failing start() means the mic is busy (a call, another app recording),
      // not a permission problem: say so, and let retry() re-enter this same step.
      if (gen === r.gen && !r.unmounted) {
        stopRun();
        r.retryTo = s;
        setLivePitch(null);
        setStepBoth('mic-busy');
      }
      return;
    }
    if (gen !== r.gen) {
      // Stopped while start() was pending: don't leave the mic running, unless a newer run now owns the source.
      if (!r.active) r.source.stop();
      return;
    }
    // Timers start once capture is running, so mic start-up latency isn't charged to the singer.
    r.timers.push(
      setTimeout(() => {
        if (gen === r.gen && !r.listening) {
          r.listening = true;
          setPhase('listening');
        }
      }, QUIET_FALLBACK_MS),
    );
    if (s === 'sing') {
      // The screen's countdown runs from this same moment, so it never shows less time than the singer has.
      setSingStartedAt(Date.now());
      r.timers.push(setTimeout(() => gen === r.gen && finishSing(), SING_MS));
    }
    else r.timers.push(setTimeout(() => gen === r.gen && r.stepHeld.length === 0 && fail(s), NOTE_TIMEOUT_MS));
  };

  const begin = async (): Promise<void> => {
    if (r.requesting || r.unmounted) return;
    if (r.step !== 'intro' && r.step !== 'permission-denied' && r.step !== 'permission-blocked') return;
    r.requesting = true;
    const id = ++r.beginId;
    let perm: 'granted' | 'denied' | 'blocked';
    try {
      perm = await r.source.requestPermission();
    } catch {
      perm = 'denied';
    } finally {
      r.requesting = false;
    }
    if (r.unmounted || id !== r.beginId) return;
    if (perm === 'denied') setStepBoth('permission-denied');
    else if (perm === 'blocked') setStepBoth('permission-blocked');
    else {
      r.committed = [];
      setResult(null);
      await enterStep('low');
    }
  };

  return {
    begin,
    done() {
      if ((r.step !== 'low' && r.step !== 'high') || r.stepHeld.length < 1) return;
      r.committed = [...r.committed, ...r.stepHeld];
      if (r.step === 'low') {
        void enterStep('high');
        return;
      }
      // Then the falsetto question about the high step's top note, mic off (done() needs a held note, so one exists).
      stopRun();
      r.highNotes = r.stepHeld.map((h) => h.note);
      r.highTop = Math.max(...r.highNotes);
      r.highFalsetto = null;
      r.tracker.reset();
      r.stepHeld = [];
      setHighTop(r.highTop);
      setStepBoth('high-falsetto');
      setLivePitch(null);
      setStepHeldCount(0);
      setHeld(r.committed);
    },
    /** The answer to the top-note question (null = skipped); then the sing step waits for "I'm ready". */
    answerHighFalsetto(answer: HighFalsettoAnswer) {
      if (r.step !== 'high-falsetto') return;
      r.highFalsetto = answer;
      // The sing step first waits for "I'm ready", so the singer can think of a song: the mic is off meanwhile.
      setStepBoth('sing');
      setPhase('ready');
      setLivePitch(null);
      setStepHeldCount(0);
      setHeld(r.committed);
    },
    /** "I'm ready" on the sing step: starts listening (quiet second, then capture) and the SING_MS countdown. */
    async ready(): Promise<void> {
      if (r.step !== 'sing' || r.active) return;
      await enterStep('sing');
    },
    async retry(): Promise<void> {
      if (r.step === 'permission-denied' || r.step === 'permission-blocked') return begin();
      if (r.step === 'mic-busy') return enterStep(r.retryTo);
      if (r.step === 'no-notes') {
        if (r.retryTo === 'low') {
          r.committed = [];
          r.highFalsetto = null;
        }
        setResult(null);
        return enterStep(r.retryTo);
      }
    },
    skipSing: finishSing,
    cancel() {
      r.beginId++;
      r.requesting = false;
      stopRun();
      r.committed = [];
      r.stepHeld = [];
      r.tracker.reset();
      r.singFrames = [];
      r.highFalsetto = null;
      r.highTop = null;
      setHighTop(null);
      setResult(null);
      setHeld([]);
      setStepHeldCount(0);
      setLivePitch(null);
      setPhase('quiet');
      setStepBoth('intro');
    },
    mount() {
      r.unmounted = false;
    },
    setSource(next: PitchSource) {
      r.source = next;
    },
    dispose() {
      r.unmounted = true;
      stopRun();
    },
  };
}

/**
 * The ~60 s phone mic test as a state machine:
 *
 *   intro --begin()--> (permission) --denied--> permission-denied --retry()--> (permission again)
 *                                   --blocked-> permission-blocked --retry()--> (permission again)
 *                                   --granted-> low --done() [>=1 held]--> high --done() [>=1 held]--> high-falsetto
 *   high-falsetto ("was your top note falsetto?", mic off) --answerHighFalsetto(yes|no|unsure|null)--> sing (ready)
 *   sing (ready: prompt only, mic off, no timer) --ready()--> sing (quiet, listening) | --skipSing()--> result from low/high
 *   low/high/sing --source.start() throws--> mic-busy --retry()--> the same step
 *   low/high --20 s with no held note--> no-notes --retry()--> the same step
 *   sing --30 s after ready() | skipSing()--> result (range from >=2 held notes spanning >=3 semitones) | no-notes --retry()--> low
 *
 * Each of low/high/sing starts with a 1 s `quiet` phase (the step's noise floor), then `listening`. Every step
 * resets the framer. The floor uses only frames whose 2048-sample window ends by 1.0 s of AUDIO time; frames
 * straddling 1.0 s are ignored; `listening` starts at the first frame at/after 1.0 s (wall-clock fallback 2 s
 * after start() resolves). The 20 s / 30 s timers also start when start() resolves.
 * `source.stop()` runs on every step change and on unmount; buffers from a stopped step are dropped.
 * `cancel()` stops the run and returns to 'intro' with no result: Task 18's screen MUST call it on blur and when
 * the app is backgrounded.
 */
export function useVoiceTest(source: PitchSource) {
  const [step, setStep] = useState<VoiceStep>('intro');
  const [phase, setPhase] = useState<VoicePhase>('quiet');
  const [livePitch, setLivePitch] = useState<number | null>(null);
  const [level, setLevel] = useState(0);
  const [held, setHeld] = useState<HeldNote[]>([]);
  const [stepHeldCount, setStepHeldCount] = useState(0);
  const [result, setResult] = useState<VoiceResult | null>(null);
  const [singStartedAt, setSingStartedAt] = useState<number | null>(null);
  const [highTop, setHighTop] = useState<number | null>(null);

  // Built once, outside the render analysis: the machine is imperative (timers, refs, Date.now).
  const [api] = useState(() =>
    createMachine({
      initialSource: source,
      setStep,
      setPhase,
      setLivePitch,
      setLevel,
      setHeld,
      setStepHeldCount,
      setResult,
      setSingStartedAt,
      setHighTop,
    }),
  );
  useEffect(() => {
    api.setSource(source);
  }, [api, source]);
  // StrictMode runs setup, cleanup, setup: mount() re-arms the machine that dispose() shut down.
  useEffect(() => {
    api.mount();
    return () => api.dispose();
  }, [api]);

  return {
    step,
    phase,
    livePitch,
    /** The mic's input level, 0..1, from the latest listening frame. Only meaningful while `phase` is 'listening'. */
    level,
    held,
    result,
    /** Date.now() when sing capture started (and its SING_MS timer with it); null otherwise. */
    singStartedAt,
    /** The high step's top note (MIDI), asked about on the `high-falsetto` step. */
    highTop,
    /** True once the current low/high step has at least one held note, i.e. done() will advance. */
    canDone: (step === 'low' || step === 'high') && stepHeldCount > 0,
    begin: api.begin,
    done: api.done,
    ready: api.ready,
    answerHighFalsetto: api.answerHighFalsetto,
    retry: api.retry,
    skipSing: api.skipSing,
    cancel: api.cancel,
  };
}
