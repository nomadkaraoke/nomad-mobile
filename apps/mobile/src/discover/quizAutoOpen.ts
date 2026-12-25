import { userKeyFor } from '../auth/userKey';
import { appStorage } from '../storage';

/**
 * The quiz opens by itself once, right after signing in from Discover's card, when the account has no music
 * profile (the card promised "tell us what you like"). Never after a Make or Tonight sign-in: only a sign-in that
 * returns to exactly `/discover` arms it.
 */
const DISCOVER_RETURN = '/discover';
/** A sign-in older than this is no longer "just now" (Discover's picks failed to load, the app sat in the background). */
const FRESH_MS = 2 * 60 * 1000;
const openedKey = (email: string) => `discover.quizAutoOpened.v1.${userKeyFor(email)}`;

let signedInFromCardAt: number | null = null;

/** Called by every sign-in screen as it finishes, with the path it returns to. */
export function noteSignInFinished(returnTo: string | undefined, now = Date.now()): void {
  signedInFromCardAt = returnTo === DISCOVER_RETURN ? now : null;
}

/**
 * Whether to open the quiz now, asked once Discover knows if the account has a profile. Consumes the sign-in
 * either way, and remembers per account that the quiz was opened, so it never opens by itself twice.
 */
export function shouldAutoOpenQuiz(email: string, hasProfile: boolean, now = Date.now()): boolean {
  const at = signedInFromCardAt;
  signedInFromCardAt = null;
  if (at === null || now - at > FRESH_MS || hasProfile) return false;
  const key = openedKey(email);
  if (appStorage.getBoolean(key)) return false;
  appStorage.set(key, true);
  return true;
}

/** Tests only. */
export function resetQuizAutoOpen(): void {
  signedInFromCardAt = null;
}
