import { isApplePrivateRelay, signInReason } from '../signInReason';

describe('signInReason', () => {
  it.each([
    [undefined, 'generic'],
    ['', 'generic'],
    ['/make/new', 'make'],
    ['/(tabs)/make', 'make'],
    ['/tonight/make?artist=A&title=B', 'make'],
    ['/tonight/join?t=2121', 'tonight'],
    ['/tonight', 'tonight'],
    ['/discover', 'picks'],
    ['/discover/quiz', 'picks'],
    ['/discover/connect/playlist', 'picks'],
    ['/me', 'me'],
    ['/me/music-profile', 'me'],
    ['/credits', 'credits'],
    ['/credits?returnTo=%2Fmake%2Fnew', 'credits'],
    ['/song/adele%7Chello', 'generic'],
    ['/merch', 'generic'],
  ])('%s → %s', (returnTo, reason) => {
    expect(signInReason(returnTo)).toBe(reason);
  });

  it('names the song only for the make flow, and only while it holds one', () => {
    expect(signInReason('/make/new', true)).toBe('makeSong');
    expect(signInReason('/(tabs)/make', true)).toBe('make');
    expect(signInReason('/discover', true)).toBe('picks');
  });
});

it('isApplePrivateRelay matches only Hide My Email addresses', () => {
  expect(isApplePrivateRelay('abc123@privaterelay.appleid.com')).toBe(true);
  expect(isApplePrivateRelay(' ABC@PrivateRelay.AppleID.com ')).toBe(true);
  expect(isApplePrivateRelay('me@icloud.com')).toBe(false);
  expect(isApplePrivateRelay('privaterelay.appleid.com@example.com')).toBe(false);
});
