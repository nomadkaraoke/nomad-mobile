// The one setup step Discover shows above the picks, and which ones this account has dismissed on this phone.
import { create } from 'zustand';

import { appStorage } from '../storage';

const KEY = 'discover.nextStep.dismissed.v1';

/** In the order they are offered: what improves the picks most comes first. */
export const NEXT_STEPS = ['stale', 'connect', 'voice', 'session'] as const;
export type NextStep = (typeof NEXT_STEPS)[number];

export type NextStepFacts = {
  /** A connected source has stopped sending listens (ListenBrainz with nothing new for 30 days). */
  stale: boolean;
  /** Whether any music is connected or imported; null while that isn't known yet. */
  hasMusic: boolean | null;
  hasVoice: boolean;
  /** The voice is already from a voice session. */
  voiceFromSession: boolean;
  /** decide offers the voice session to this account. */
  sessionEnabled: boolean;
};

/** The first step that applies and hasn't been dismissed, or null. */
export function pickNextStep(facts: NextStepFacts, dismissed: readonly string[]): NextStep | null {
  const applies: Record<NextStep, boolean> = {
    stale: facts.stale,
    connect: facts.hasMusic === false,
    voice: !facts.hasVoice,
    session: facts.sessionEnabled && !facts.voiceFromSession,
  };
  return NEXT_STEPS.find((s) => applies[s] && !dismissed.includes(s)) ?? null;
}

type Dismissed = Record<string, NextStep[]>;

function load(): Dismissed {
  try {
    const raw = appStorage.getString(KEY);
    const parsed: unknown = raw === undefined ? {} : JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Dismissed = {};
    for (const [user, steps] of Object.entries(parsed)) {
      if (Array.isArray(steps)) out[user] = steps.filter((s): s is NextStep => (NEXT_STEPS as readonly unknown[]).includes(s));
    }
    return out;
  } catch {
    appStorage.remove(KEY);
    return {};
  }
}

type NextStepStore = {
  /** Dismissed steps by account (`userKeyFor(email)`): one person's choice never hides a step for another. */
  dismissed: Dismissed;
  dismiss(userKey: string, step: NextStep): void;
  /** Re-reads storage (tests, and after storage was wiped). */
  reload(): void;
};

export const useNextStepStore = create<NextStepStore>((set, get) => ({
  dismissed: load(),
  dismiss(userKey, step) {
    const mine = get().dismissed[userKey] ?? [];
    if (mine.includes(step)) return;
    const dismissed = { ...get().dismissed, [userKey]: [...mine, step] };
    appStorage.set(KEY, JSON.stringify(dismissed));
    set({ dismissed });
  },
  reload() {
    set({ dismissed: load() });
  },
}));
