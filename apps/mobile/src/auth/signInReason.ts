/** Why the sign-in sheet was opened, worked out from where it returns to. Picks the sheet's title and body. */
export type SignInReason = 'makeSong' | 'make' | 'tonight' | 'picks' | 'me' | 'credits' | 'generic';

const under = (path: string, root: string) => path === root || path.startsWith(`${root}/`);

/**
 * A pure function of `returnTo` (the path sign-in lands on). `hasSong` says the make flow still holds a fresh
 * song, so the title can name it.
 */
export function signInReason(returnTo: string | undefined, hasSong = false): SignInReason {
  if (!returnTo) return 'generic';
  const path = returnTo.split(/[?#]/)[0]?.replace(/\/+$/, '') ?? '';
  if (path === '/make/new') return hasSong ? 'makeSong' : 'make';
  if (path === '/(tabs)/make' || path === '/make' || under(path, '/tonight/make')) return 'make';
  if (under(path, '/tonight')) return 'tonight';
  if (path === '/(tabs)/discover' || under(path, '/discover')) return 'picks';
  if (path === '/(tabs)/me' || under(path, '/me')) return 'me';
  if (under(path, '/credits')) return 'credits';
  return 'generic';
}

/** Apple's "Hide My Email" addresses: an account made with one can't match an existing nomadkaraoke.com account. */
export const isApplePrivateRelay = (email: string) => email.trim().toLowerCase().endsWith('@privaterelay.appleid.com');
