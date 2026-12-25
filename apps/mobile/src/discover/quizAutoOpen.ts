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

/** Apple's hidden-email note, held back because the quiz may be about to open over the toast. */
let relayNoteHeld = false;

/** Called by every sign-in screen as it finishes, with the path it returns to. */
export function noteSignInFinished(returnTo: string | undefined, now = Date.now()): void {
  signedInFromCardAt = returnTo === DISCOVER_RETURN ? now : null;
  relayNoteHeld = false;
}

/**
 * Whether to open the quiz now, asked once Discover knows if the account has a profile. Consumes the sign-in
 * either way. The caller calls `markQuizAutoOpened` when it really opens the quiz, so it never opens by itself
 * twice for an account; a cancelled open is not remembered.
 */
export function shouldAutoOpenQuiz(email: string, hasProfile: boolean, now = Date.now()): boolean {
  const at = signedInFromCardAt;
  signedInFromCardAt = null;
  if (at === null || now - at > FRESH_MS || hasProfile) return false;
  return !appStorage.getBoolean(openedKey(email));
}

/** Remembers, per account, that the quiz has opened by itself. Call just before opening it. */
export function markQuizAutoOpened(email: string): void {
  appStorage.set(openedKey(email), true);
}

/**
 * The sign-in sheet asks this instead of showing the hidden-email note itself. True after a sign-in from
 * Discover's card: the quiz modal may open a moment later and would cover the toast, so Discover shows the note
 * once it knows the quiz is not opening, or after the quiz has closed (`takeHeldRelayNote`). Call it after
 * `finishSignIn`.
 */
export function holdRelayNoteForQuiz(returnTo: string | undefined): boolean {
  relayNoteHeld = returnTo === DISCOVER_RETURN;
  return relayNoteHeld;
}

/** Whether a held note is due; it is due once. */
export function takeHeldRelayNote(): boolean {
  const held = relayNoteHeld;
  relayNoteHeld = false;
  return held;
}

/** Tests only. */
export function resetQuizAutoOpen(): void {
  signedInFromCardAt = null;
  relayNoteHeld = false;
}
