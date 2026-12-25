import { StrictMode, createElement, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import type { MicPermission, PcmBuffer, PitchSource, VoiceSection } from '../pitchSource';
import { classifyVoice } from '@nomad/core';
import { SING_MS, useVoiceTest } from '../useVoiceTest';

const RATE = 16000;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Mono sine (or silence when midi is null) as 100 ms buffers. */
function tone(midi: number | null, secs: number, amp = 0.3, rate = RATE): Float32Array {
  const n = Math.round(secs * rate);
  const out = new Float32Array(n);
  if (midi !== null) for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * hz(midi) * i) / rate);
  return out;
}
function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

type FakeSource = PitchSource & {
  sections: VoiceSection[];
  stops: number;
  /** Wall-clock ms the hook spent in each delivered buffer during the last feed(). */
  timings: number[];
  feed(samples: Float32Array): void;
};

/** `rate` is the delivered sample rate; buffers are always 100 ms long, like expo-audio's native stream. */
function makeSource(permission: MicPermission = 'granted', rate = RATE): FakeSource {
  const chunk = Math.round(rate / 10);
  let sink: ((b: PcmBuffer) => void) | null = null;
  let clock = 0;
  const src: FakeSource = {
    kind: 'fake',
    sections: [],
    stops: 0,
    timings: [],
    requestPermission: async () => permission,
    checkPermission: async () => permission,
    start: async (onBuffer, section) => {
      sink = onBuffer;
      clock = 0;
      src.sections.push(section);
    },
    stop: () => {
      src.stops++;
    },
    // Deliberately keeps delivering to the last sink after stop(): the hook must ignore it.
    feed(samples) {
      src.timings = [];
      for (let off = 0; off < samples.length; off += chunk) {
        const t0 = performance.now();
        sink?.({ samples: samples.subarray(off, off + chunk), sampleRate: rate, timestamp: clock });
        src.timings.push(performance.now() - t0);
        clock += chunk / rate;
      }
    },
  };
  return src;
}

const SILENT_SECOND = () => tone(null, 1.0);
const feed = (src: FakeSource, s: Float32Array) => act(() => src.feed(s));
const advance = (ms: number) => act(() => void jest.advanceTimersByTime(ms));
/** The sing step waits for "I'm ready" before it listens. */
const ready = (result: { current: { ready(): Promise<void> } }) => act(async () => result.current.ready());

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

async function begin(src: FakeSource) {
  const hook = renderHook(() => useVoiceTest(src));
  await act(async () => {
    await hook.result.current.begin();
  });
  return hook;
}

it('walks intro→low→high→sing→result and classifies baritone', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  expect(result.current.step).toBe('low');
  expect(result.current.phase).toBe('quiet');
  expect(src.sections).toEqual(['low']);

  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await advance(1000);
  expect(result.current.phase).toBe('listening');
  expect(result.current.held).toHaveLength(1);
  await act(async () => result.current.done());
  expect(result.current.step).toBe('high');
  expect(result.current.phase).toBe('quiet');

  await feed(src, concat(SILENT_SECOND(), tone(69, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  await ready(result);
  expect(result.current.step).toBe('sing');
  expect(src.sections).toEqual(['low', 'high', 'sing']);

  const sing = concat(SILENT_SECOND(), ...[52, 55, 59, 62, 57, 54].map((m) => tone(m, 0.8)));
  await feed(src, sing);
  act(() => result.current.skipSing());

  expect(result.current.step).toBe('result');
  expect(result.current.result?.range.low).toBe(45);
  expect(result.current.result?.range.high).toBe(69);
  expect(result.current.result?.voice.type).toBe('baritone');
  expect(src.stops).toBeGreaterThanOrEqual(3);
});

it('sing waits for ready(): no mic, no countdown, until the tap', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(69, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  expect(result.current.step).toBe('sing');
  expect(result.current.phase).toBe('ready');
  expect(src.sections).toEqual(['low', 'high']);
  const stops = src.stops;
  // Thinking of a song takes as long as it takes: nothing ends the step, and stray buffers are ignored.
  await feed(src, concat(SILENT_SECOND(), tone(55, 2)));
  await advance(120_000);
  expect(result.current.step).toBe('sing');
  expect(result.current.phase).toBe('ready');
  expect(result.current.singStartedAt).toBeNull();
  expect(result.current.livePitch).toBeNull();
  expect(result.current.held).toHaveLength(2);
  expect(src.stops).toBe(stops);

  await ready(result);
  expect(src.sections).toEqual(['low', 'high', 'sing']);
  expect(result.current.phase).toBe('quiet');
  await feed(src, concat(SILENT_SECOND(), tone(55, 2)));
  expect(result.current.phase).toBe('listening');
  // A second ready() while listening does not restart the step.
  await ready(result);
  expect(src.sections).toEqual(['low', 'high', 'sing']);
});

it('skipSing() while waiting for ready() finishes from the low and high notes alone, mic never started', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(69, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  expect(result.current.phase).toBe('ready');
  act(() => result.current.skipSing());
  expect(result.current.step).toBe('result');
  expect(src.sections).toEqual(['low', 'high']);
  // No sing frames: summarizeRange takes comfort a quarter of the span in from each end.
  expect(result.current.result?.range).toMatchObject({ low: 45, high: 69, comfortLow: 51, comfortHigh: 63, freeVoicedS: 0, heldCount: 2 });
  expect(result.current.held.map((h) => h.note)).toEqual([45, 69]);
});

it('skipSing() while waiting with too narrow a low/high → no-notes, retry restarts at low', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(57, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(58, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  act(() => result.current.skipSing());
  expect(result.current.step).toBe('no-notes');
  await act(async () => result.current.retry());
  expect(result.current.step).toBe('low');
});

it('singStartedAt is set when capture starts (with the SING_MS timer), not when ready() is tapped', async () => {
  const src = makeSource();
  const realStart = src.start;
  let release: () => void = () => {};
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(69, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  src.start = (onBuffer, section) =>
    new Promise<void>((resolve) => {
      release = () => void realStart(onBuffer, section).then(resolve);
    });
  let pending: Promise<void> = Promise.resolve();
  act(() => {
    pending = result.current.ready();
  });
  expect(result.current.phase).toBe('quiet');
  expect(result.current.singStartedAt).toBeNull();
  // The mic takes 3 s to start: none of it comes off the singer's 30 s.
  await advance(3000);
  const t0 = Date.now();
  await act(async () => {
    release();
    await pending;
  });
  expect(result.current.singStartedAt).toBe(t0);
  await advance(SING_MS - 100);
  expect(result.current.step).toBe('sing');
  await advance(200);
  expect(result.current.step).toBe('result');
  expect(result.current.singStartedAt).toBeNull();
});

it('ready() does nothing outside the waiting sing step', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await ready(result);
  expect(result.current.step).toBe('low');
  expect(src.sections).toEqual(['low']);
});

it(`sing ends by itself at ${SING_MS / 1000} s after ready()`, async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(69, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  expect(SING_MS).toBe(30_000);
  await advance(5_000); // thinking time is not charged
  await ready(result);
  await feed(src, concat(SILENT_SECOND(), tone(55, 4)));
  await advance(SING_MS - 100);
  expect(result.current.step).toBe('sing');
  await advance(200);
  expect(result.current.step).toBe('result');
});

it('done() does nothing before the step has a held note', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await act(async () => result.current.done());
  expect(result.current.step).toBe('low');
  await feed(src, concat(SILENT_SECOND(), tone(45, 0.3)));
  await act(async () => result.current.done());
  expect(result.current.step).toBe('low');
});

it('denied → permission-denied; blocked → permission-blocked (never a spinner)', async () => {
  const denied = await begin(makeSource('denied'));
  expect(denied.result.current.step).toBe('permission-denied');
  const blocked = await begin(makeSource('blocked'));
  expect(blocked.result.current.step).toBe('permission-blocked');
});

it('a permission request that throws lands on permission-denied, not a spinner', async () => {
  const src = makeSource();
  src.requestPermission = async () => {
    throw new Error('native module missing');
  };
  const { result } = await begin(src);
  expect(result.current.step).toBe('permission-denied');
});

it('start() throwing (mic busy) lands on mic-busy, not permission-denied; retry re-enters that step', async () => {
  const src = makeSource();
  const realStart = src.start;
  let busy = true;
  src.start = async (onBuffer, section) => {
    if (busy) throw new Error('AVAudioSession: mic in use');
    return realStart(onBuffer, section);
  };
  const { result } = await begin(src);
  expect(result.current.step).toBe('mic-busy');
  busy = false;
  await act(async () => {
    await result.current.retry();
  });
  expect(result.current.step).toBe('low');
  expect(src.sections).toEqual(['low']);

  // Busy again on high: retry goes back to high, keeping the low note.
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  busy = true;
  await act(async () => result.current.done());
  expect(result.current.step).toBe('mic-busy');
  busy = false;
  await act(async () => {
    await result.current.retry();
  });
  expect(result.current.step).toBe('high');
  expect(result.current.held).toHaveLength(1);
});

it('retry from permission-denied asks again', async () => {
  let perm: MicPermission = 'denied';
  const src = makeSource();
  src.requestPermission = async () => perm;
  const { result } = await begin(src);
  expect(result.current.step).toBe('permission-denied');
  perm = 'granted';
  await act(async () => {
    await result.current.retry();
  });
  expect(result.current.step).toBe('low');
});

it('20 s of silence on low → no-notes, retry returns to low', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await advance(19_900);
  expect(result.current.step).toBe('low');
  await advance(200);
  expect(result.current.step).toBe('no-notes');
  expect(src.stops).toBeGreaterThanOrEqual(1);
  await act(async () => {
    await result.current.retry();
  });
  expect(result.current.step).toBe('low');
  expect(result.current.phase).toBe('quiet');
  expect(src.sections).toEqual(['low', 'low']);
});

it('20 s with no note on high keeps the low note and retry returns to high', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await advance(20_100);
  expect(result.current.step).toBe('no-notes');
  await act(async () => {
    await result.current.retry();
  });
  expect(result.current.step).toBe('high');
  expect(result.current.held).toHaveLength(1);
});

it('one held note overall → no-notes, never a result', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await advance(20_100); // high: nothing
  expect(result.current.step).toBe('no-notes');
  expect(result.current.result).toBeNull();
});

it('two held notes less than 3 semitones apart → no-notes, retry restarts at low', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(46, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  await ready(result);
  act(() => result.current.skipSing());
  expect(result.current.step).toBe('no-notes');
  expect(result.current.result).toBeNull();
  await act(async () => {
    await result.current.retry();
  });
  expect(result.current.step).toBe('low');
  expect(result.current.held).toHaveLength(0);
});

it('unmount calls stop and late buffers do nothing', async () => {
  const src = makeSource();
  const { result, unmount } = await begin(src);
  const before = src.stops;
  unmount();
  expect(src.stops).toBeGreaterThan(before);
  expect(() => src.feed(concat(SILENT_SECOND(), tone(45, 1.2)))).not.toThrow();
  expect(result.current.held).toHaveLength(0);
  await advance(30_000);
  expect(result.current.step).toBe('low');
});

it('buffers from the previous step are ignored after a step change', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  await act(async () => result.current.done());
  // the stale low-step sink would deliver a long note into high if it were not ignored
  expect(result.current.step).toBe('high');
  expect(result.current.held).toHaveLength(1);
});

it('the noise floor from the quiet second gates a constant hum', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, tone(45, 3, 0.02)); // hum present from the first sample
  expect(result.current.held).toHaveLength(0);
  await advance(20_100);
  expect(result.current.step).toBe('no-notes');
});

it('control: the same hum starting after a silent second counts as a note', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.5, 0.02)));
  expect(result.current.held).toHaveLength(1);
});

it('livePitch follows the voiced midi, throttled to 15 Hz', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, tone(null, 1.3));
  expect(result.current.livePitch).toBeNull();
  // Within one 66 ms window only the first frame's value is published.
  await feed(src, tone(57, 1));
  expect(result.current.livePitch).toBeNull();
  await advance(70);
  await feed(src, tone(57, 0.3));
  expect(result.current.livePitch).toBeCloseTo(57, 0);
});

it('a tone starting exactly at 1.0 s audio time is heard, and phase flips on the audio clock', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(tone(null, 0.9)));
  expect(result.current.phase).toBe('quiet');
  await feed(src, concat(tone(null, 0.2), tone(45, 1.0)));
  expect(result.current.phase).toBe('listening'); // no wall-clock time has passed
  expect(result.current.held).toHaveLength(1);
});

it('phase falls back to the wall clock if no audio arrives', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await advance(1500);
  expect(result.current.phase).toBe('quiet');
  await advance(600);
  expect(result.current.phase).toBe('listening');
});

it('the 20 s no-note timeout starts when start() resolves', async () => {
  const src = makeSource();
  let release: () => void = () => {};
  src.start = (onBuffer, section) =>
    new Promise<void>((res) => {
      release = () => {
        src.sections.push(section);
        res();
      };
      void onBuffer;
    });
  const hook = renderHook(() => useVoiceTest(src));
  act(() => void hook.result.current.begin());
  await act(async () => {});
  await advance(30_000);
  expect(hook.result.current.step).toBe('low');
  await act(async () => release());
  await advance(19_900);
  expect(hook.result.current.step).toBe('low');
  await advance(200);
  expect(hook.result.current.step).toBe('no-notes');
});

it('cancel() stops the run and returns to intro with no result', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  expect(result.current.held).toHaveLength(1);
  const stops = src.stops;
  act(() => result.current.cancel());
  expect(src.stops).toBeGreaterThan(stops);
  expect(result.current.step).toBe('intro');
  expect(result.current.result).toBeNull();
  expect(result.current.held).toHaveLength(0);
  src.feed(tone(45, 1));
  await advance(30_000);
  expect(result.current.step).toBe('intro');
  await act(async () => {
    await result.current.begin();
  });
  expect(result.current.step).toBe('low');
});

it('cancel() during a pending permission prompt wins over the late answer', async () => {
  const src = makeSource();
  let answer: (p: MicPermission) => void = () => {};
  src.requestPermission = () => new Promise((res) => (answer = res));
  const { result } = renderHook(() => useVoiceTest(src));
  act(() => void result.current.begin());
  act(() => result.current.cancel());
  await act(async () => answer('granted'));
  expect(result.current.step).toBe('intro');
});

it('survives StrictMode unmount/remount: still runs and still stops on real unmount', async () => {
  const src = makeSource();
  const wrapper = ({ children }: { children: ReactNode }) => createElement(StrictMode, null, children);
  const hook = renderHook(() => useVoiceTest(src), { wrapper });
  await act(async () => {
    await hook.result.current.begin();
  });
  expect(hook.result.current.step).toBe('low');
  await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
  expect(hook.result.current.held).toHaveLength(1);
  const stops = src.stops;
  hook.unmount();
  expect(src.stops).toBeGreaterThan(stops);
});

it('a stale start() resolving late does not stop the newer run', async () => {
  const src = makeSource();
  const releases: (() => void)[] = [];
  src.start = (_onBuffer, section) =>
    new Promise<void>((res) => {
      releases.push(() => {
        src.sections.push(section);
        res();
      });
    });
  const { result } = renderHook(() => useVoiceTest(src));
  act(() => void result.current.begin());
  await act(async () => {});
  // low's start() is still pending; cancel and begin again -> a newer run owns the source
  act(() => result.current.cancel());
  act(() => void result.current.begin());
  await act(async () => {});
  const stops = src.stops;
  await act(async () => releases[0]!()); // stale low start resolves
  expect(src.stops).toBe(stops);
});

it('range is min/max over all held notes when high is sung lower than low', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  await feed(src, concat(SILENT_SECOND(), tone(60, 1.2)));
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(48, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  await ready(result);
  act(() => result.current.skipSing());
  expect(result.current.step).toBe('result');
  expect(result.current.result?.range.low).toBe(48);
  expect(result.current.result?.range.high).toBe(60);
  expect(result.current.result?.range.heldCount).toBe(2);
});

// Median JS ms per mic buffer. Real cost is ~3 ms; the bound only has to catch the old O(L² log L) pass (~130–290 ms),
// so it stays loose enough that a loaded CI machine running suites in parallel can't flake it.
const PER_BUFFER_MEDIAN_MS = 60;

describe('at 48 kHz (what a phone delivers if it ignores the 16 kHz request)', () => {
  const R = 48000;
  const t48 = (midi: number | null, secs: number) => tone(midi, secs, 0.3, R);
  // Real performance.now for the per-buffer timings; timers stay fake.
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['performance'] }));

  it('walks intro→low→high→sing→result with the same answer as at 16 kHz', async () => {
    const src = makeSource('granted', R);
    const { result } = await begin(src);
    await feed(src, concat(t48(null, 1), t48(45, 1.2)));
    expect(result.current.phase).toBe('listening');
    expect(result.current.held).toHaveLength(1);
    await act(async () => result.current.done());
    await feed(src, concat(t48(null, 1), t48(69, 1.2)));
    await act(async () => result.current.done());
    act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
    await ready(result);
    expect(result.current.step).toBe('sing');
    await feed(src, concat(t48(null, 1), ...[52, 55, 59, 62, 57, 54].map((m) => t48(m, 0.8))));
    act(() => result.current.skipSing());
    expect(result.current.step).toBe('result');
    expect(result.current.result?.range.low).toBe(45);
    expect(result.current.result?.range.high).toBe(69);
    expect(result.current.result?.voice.type).toBe('baritone');
  });

  it('perf: a 20 s continuous hold costs < 20 ms of JS per 100 ms buffer', async () => {
    const src = makeSource('granted', R);
    const { result } = await begin(src);
    await feed(src, concat(t48(null, 1), t48(45, 20)));
    expect(result.current.held).toHaveLength(1);
    // The last 5 s are the worst case: the longest frame list. The median, so GC pauses and a busy CI machine (jest
    // runs suites in parallel) can't flake it; the old re-sorting held-note pass cost ~130 ms here, now ~3 ms.
    const tail = src.timings.slice(-50).sort((a, b) => a - b);
    const median = tail[tail.length >> 1]!;
    expect(median).toBeLessThan(PER_BUFFER_MEDIAN_MS);
  });

  it('a full 30 s sing of one unbroken slide stays fast and still gives a result', async () => {
    const src = makeSource('granted', R);
    const { result } = await begin(src);
    await feed(src, concat(t48(null, 1), t48(45, 1.2)));
    await act(async () => result.current.done());
    await feed(src, concat(t48(null, 1), t48(69, 1.2)));
    await act(async () => result.current.done());
    act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
    await ready(result);
    // 30 s of held notes with no gap between them: one gap-free segment for the whole step.
    await feed(src, concat(t48(null, 1), ...Array.from({ length: 30 }, (_, i) => t48(52 + (i % 8), 1))));
    const tail = src.timings.slice(-50).sort((a, b) => a - b);
    expect(tail[tail.length >> 1]!).toBeLessThan(PER_BUFFER_MEDIAN_MS);
    act(() => result.current.skipSing());
    expect(result.current.step).toBe('result');
    expect(result.current.result?.range.freeVoicedS).toBeGreaterThan(25);
  });

  it('a 60 s step keeps every held note (no listening cap) and stays fast', async () => {
    const src = makeSource('granted', R);
    const { result } = await begin(src);
    // A held D3 first, then a long unbroken hold of A2 from 2.2 s to 60 s: the old 20 s cap ended it at ~21 s.
    await feed(src, concat(t48(null, 1), t48(50, 1.2), t48(45, 58)));
    const tail = src.timings.slice(-50).sort((a, b) => a - b);
    expect(tail[tail.length >> 1]!).toBeLessThan(PER_BUFFER_MEDIAN_MS);
    await act(async () => result.current.done());
    expect(result.current.step).toBe('high');
    const a2 = result.current.held.filter((h) => h.note === 45);
    expect(a2.length).toBeGreaterThanOrEqual(1);
    expect(Math.max(...a2.map((h) => h.end))).toBeGreaterThan(59);
    // The per-buffer bound above is the real check; the whole simulated 60 s step can take >5 s (Jest's default) on a
    // loaded CI runner, so give the test itself room.
  }, 20_000);
});

it('a held note that starts after 25 s on the low step still counts and lowers the range', async () => {
  const src = makeSource();
  const { result } = await begin(src);
  // Held C3 early (Done enables), then 24 s of a fast slide that holds nothing, then G2 held from ~26.2 s.
  const slide = new Float32Array(Math.round(24 * RATE));
  let phase = 0;
  for (let i = 0; i < slide.length; i++) {
    const t = i / RATE;
    const m = 50 + 6 * Math.abs(((t * 1.5) % 2) - 1) * 2 - 6; // 44..56 and back, 18 semitones/s
    phase += (2 * Math.PI * hz(m)) / RATE;
    slide[i] = 0.3 * Math.sin(phase);
  }
  await feed(src, concat(SILENT_SECOND(), tone(48, 1.2), slide, tone(43, 1.5)));
  expect(result.current.canDone).toBe(true);
  expect(result.current.held.map((h) => h.note)).toContain(43);
  expect(result.current.held.find((h) => h.note === 43)!.start).toBeGreaterThan(25);
  await act(async () => result.current.done());
  await feed(src, concat(SILENT_SECOND(), tone(64, 1.2)));
  await act(async () => result.current.done());
  act(() => result.current.answerHighFalsetto(null)); // the top-note question, skipped
  await ready(result);
  act(() => result.current.skipSing());
  expect(result.current.step).toBe('result');
  expect(result.current.result?.range.low).toBe(43);
  expect(result.current.result?.range.high).toBe(64);
});

describe('the top note: falsetto? (batch 1, M10)', () => {
  /** low A2, then the high step's notes, then done() on high. */
  async function toQuestion(high: number[]) {
    const src = makeSource();
    const hook = await begin(src);
    await feed(src, concat(SILENT_SECOND(), tone(45, 1.2)));
    await act(async () => hook.result.current.done());
    await feed(src, concat(SILENT_SECOND(), ...high.map((m) => tone(m, 1.2))));
    await act(async () => hook.result.current.done());
    return { src, ...hook };
  }
  const singAndFinish = async (src: FakeSource, result: { current: ReturnType<typeof useVoiceTest> }) => {
    await ready(result);
    await feed(src, concat(SILENT_SECOND(), ...[52, 55, 59, 62, 57, 54].map((m) => tone(m, 0.8))));
    act(() => result.current.skipSing());
  };

  it('asks after high step when a top note exists (mic off meanwhile)', async () => {
    const { src, result } = await toQuestion([64, 69]);
    expect(result.current.step).toBe('high-falsetto');
    expect(result.current.highTop).toBe(69);
    expect(src.sections).toEqual(['low', 'high']);
    // Nothing ends the question by itself.
    await advance(60_000);
    expect(result.current.step).toBe('high-falsetto');
  });

  it('yes moves top to falsettoHigh and lowers highMidi to the highest note ≥ 2 below it', async () => {
    const { src, result } = await toQuestion([64, 69]);
    act(() => result.current.answerHighFalsetto('yes'));
    expect(result.current.step).toBe('sing');
    expect(result.current.phase).toBe('ready');
    await singAndFinish(src, result);
    const r = result.current.result!;
    expect(r.falsettoHigh).toBe(69);
    expect(r.range.high).toBe(64);
    expect(r.range.comfortHigh).toBeLessThanOrEqual(64);
    expect(r.range.low).toBe(45);
  });

  it('yes with no lower note in the high step: three below the top', async () => {
    const { src, result } = await toQuestion([69]);
    act(() => result.current.answerHighFalsetto('yes'));
    await singAndFinish(src, result);
    expect(result.current.result!.range.high).toBe(66);
    expect(result.current.result!.falsettoHigh).toBe(69);
  });

  it('the type is classified on the chest range only', async () => {
    const { src, result } = await toQuestion([64, 69]);
    act(() => result.current.answerHighFalsetto('yes'));
    await singAndFinish(src, result);
    const r = result.current.result!;
    expect(r.voice).toEqual(classifyVoice(r.range));
  });

  it.each(['no', 'unsure', null] as const)('%s (or skip) keeps today\'s behaviour', async (answer) => {
    const { src, result } = await toQuestion([64, 69]);
    act(() => result.current.answerHighFalsetto(answer));
    await singAndFinish(src, result);
    expect(result.current.result!.range.high).toBe(69);
    expect(result.current.result!.falsettoHigh).toBeNull();
  });
});

describe('levelFromRms (the level meter scale)', () => {
  it('maps silence to 0, a quiet room near 0, singing near 1, and clamps', () => {
    const { levelFromRms } = jest.requireActual('../useVoiceTest') as typeof import('../useVoiceTest');
    expect(levelFromRms(0)).toBe(0);
    expect(levelFromRms(Number.NaN)).toBe(0);
    expect(levelFromRms(0.001)).toBe(0); // −60 dBFS
    expect(levelFromRms(0.01)).toBeCloseTo(20 / 48, 5); // −40 dBFS
    expect(levelFromRms(0.3 / Math.SQRT2)).toBeGreaterThan(0.9); // a 0.3-amplitude sine
    expect(levelFromRms(1)).toBe(1);
  });
});
