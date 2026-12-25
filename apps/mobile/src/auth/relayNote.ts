import { useTranslations } from '@nomad/i18n';
import { useToast } from '@nomad/ui';
import { useCallback } from 'react';

/** Long enough to read two sentences. */
const RELAY_NOTE_MS = 10_000;

/**
 * Shows the note for an Apple sign-in with a hidden email (the account is not linked to an existing
 * nomadkaraoke.com one). The sign-in sheet shows it as it closes; after a sign-in from Discover's card, Discover
 * shows it once the quiz is out of the way (`holdRelayNoteForQuiz`).
 */
export function useShowRelayNote(): () => void {
  const t = useTranslations('signIn');
  const toast = useToast();
  return useCallback(
    () => toast.show({ message: t('appleRelayToast'), duration: RELAY_NOTE_MS, testID: 'signin-relay-note' }),
    [t, toast],
  );
}
