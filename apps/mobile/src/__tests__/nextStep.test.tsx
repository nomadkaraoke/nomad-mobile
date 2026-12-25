import { NEXT_STEPS, pickNextStep, useNextStepStore, type NextStepFacts } from '../discover/nextStep';
import { appStorage } from '../storage';

const ALL: NextStepFacts = { stale: true, hasMusic: false, hasVoice: false, voiceFromSession: false, sessionEnabled: true };

beforeEach(() => {
  appStorage.clearAll();
  useNextStepStore.getState().reload();
});

describe('pickNextStep', () => {
  it('offers one step at a time, in order: stalled history, connect music, voice test, voice session', () => {
    const dismissed: string[] = [];
    const seen: string[] = [];
    for (;;) {
      const step = pickNextStep(ALL, dismissed);
      if (!step) break;
      seen.push(step);
      dismissed.push(step);
    }
    expect(seen).toEqual([...NEXT_STEPS]);
  });

  it('skips what is already done', () => {
    expect(pickNextStep({ ...ALL, stale: false, hasMusic: true }, [])).toBe('voice');
    expect(pickNextStep({ ...ALL, stale: false, hasMusic: true, hasVoice: true }, [])).toBe('session');
    expect(pickNextStep({ ...ALL, stale: false, hasMusic: true, hasVoice: true, voiceFromSession: true }, [])).toBeNull();
    expect(pickNextStep({ ...ALL, stale: false, hasMusic: true, hasVoice: true, sessionEnabled: false }, [])).toBeNull();
  });

  it('does not offer connecting music until it is known that none is connected', () => {
    expect(pickNextStep({ ...ALL, stale: false, hasMusic: null }, [])).toBe('voice');
  });
});

describe('dismissals', () => {
  it('are kept per step and per account, across launches', () => {
    useNextStepStore.getState().dismiss('user-a', 'connect');
    useNextStepStore.getState().dismiss('user-a', 'connect');
    useNextStepStore.getState().dismiss('user-a', 'voice');
    expect(useNextStepStore.getState().dismissed['user-a']).toEqual(['connect', 'voice']);
    expect(useNextStepStore.getState().dismissed['user-b']).toBeUndefined();
    useNextStepStore.setState({ dismissed: {} });
    useNextStepStore.getState().reload();
    expect(useNextStepStore.getState().dismissed).toEqual({ 'user-a': ['connect', 'voice'] });
  });

  it('ignores junk in storage', () => {
    appStorage.set('discover.nextStep.dismissed.v1', '{"user-a":["connect","bogus"],"user-b":"x"}');
    useNextStepStore.getState().reload();
    expect(useNextStepStore.getState().dismissed).toEqual({ 'user-a': ['connect'] });
    appStorage.set('discover.nextStep.dismissed.v1', 'not json');
    useNextStepStore.getState().reload();
    expect(useNextStepStore.getState().dismissed).toEqual({});
  });
});
