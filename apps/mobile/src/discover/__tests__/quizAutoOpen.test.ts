import { appStorage } from '../../storage';
import {
  holdRelayNoteForQuiz,
  markQuizAutoOpened,
  noteSignInFinished,
  resetQuizAutoOpen,
  shouldAutoOpenQuiz as decide,
  takeHeldRelayNote,
} from '../quizAutoOpen';

/** As Discover does when its timer fires: decide, then remember the account as the quiz opens. */
const shouldAutoOpenQuiz = (email: string, hasProfile: boolean, now?: number) => {
  const open = decide(email, hasProfile, now);
  if (open) markQuizAutoOpened(email);
  return open;
};

beforeEach(() => {
  resetQuizAutoOpen();
  appStorage.clearAll();
});

describe('quiz auto-open after signing in from the Discover card', () => {
  it('opens once for an account with no profile', () => {
    noteSignInFinished('/discover');
    expect(shouldAutoOpenQuiz('a@example.com', false)).toBe(true);
    // The sign-in is consumed, and the account is remembered.
    expect(shouldAutoOpenQuiz('a@example.com', false)).toBe(false);
    noteSignInFinished('/discover');
    expect(shouldAutoOpenQuiz('A@Example.com ', false)).toBe(false);
  });

  it('is per account', () => {
    noteSignInFinished('/discover');
    expect(shouldAutoOpenQuiz('a@example.com', false)).toBe(true);
    noteSignInFinished('/discover');
    expect(shouldAutoOpenQuiz('b@example.com', false)).toBe(true);
  });

  it('never opens for an account that has a profile, and that sign-in is spent', () => {
    noteSignInFinished('/discover');
    expect(shouldAutoOpenQuiz('a@example.com', true)).toBe(false);
    expect(shouldAutoOpenQuiz('a@example.com', false)).toBe(false);
  });

  it.each(['/make/new', '/(tabs)/make', '/tonight/join?t=2121', '/me', '/discover/quiz', '/discover/connect', undefined])(
    'never after a sign-in returning to %s',
    (returnTo) => {
      noteSignInFinished(returnTo);
      expect(shouldAutoOpenQuiz('a@example.com', false)).toBe(false);
    },
  );

  it('a later sign-in elsewhere cancels an unused Discover one', () => {
    noteSignInFinished('/discover');
    noteSignInFinished('/make/new');
    expect(shouldAutoOpenQuiz('a@example.com', false)).toBe(false);
  });

  it('a stale sign-in does not open the quiz', () => {
    noteSignInFinished('/discover', 1_000);
    expect(shouldAutoOpenQuiz('a@example.com', false, 1_000 + 5 * 60 * 1000)).toBe(false);
  });

  it('an open that never happened (the timer was cancelled) is not remembered: the next card sign-in opens it', () => {
    noteSignInFinished('/discover');
    expect(decide('a@example.com', false)).toBe(true);
    // Discover's timer was cancelled before it called markQuizAutoOpened.
    noteSignInFinished('/discover');
    expect(decide('a@example.com', false)).toBe(true);
    markQuizAutoOpened('a@example.com');
    noteSignInFinished('/discover');
    expect(decide('a@example.com', false)).toBe(false);
  });
});

describe("Apple's hidden-email note after a sign-in from the Discover card", () => {
  it('is held for Discover to show, once', () => {
    noteSignInFinished('/discover');
    expect(holdRelayNoteForQuiz('/discover')).toBe(true);
    expect(takeHeldRelayNote()).toBe(true);
    expect(takeHeldRelayNote()).toBe(false);
  });

  it.each(['/make/new', '/me', '/discover/quiz', undefined])('is not held after a sign-in returning to %s', (returnTo) => {
    noteSignInFinished(returnTo);
    expect(holdRelayNoteForQuiz(returnTo)).toBe(false);
    expect(takeHeldRelayNote()).toBe(false);
  });

  it('a note nobody showed is dropped by the next sign-in', () => {
    noteSignInFinished('/discover');
    holdRelayNoteForQuiz('/discover');
    noteSignInFinished('/discover');
    expect(takeHeldRelayNote()).toBe(false);
  });
});
