import { appStorage } from '../../storage';
import { noteSignInFinished, resetQuizAutoOpen, shouldAutoOpenQuiz } from '../quizAutoOpen';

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
});
