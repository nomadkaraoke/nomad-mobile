# P3 additions (from the release-blockers session, 2026-12-25)

These join package P3 (Discover, song page, voice). They come from the release-blockers session; wording is ours to adjust.

## Song page crowd line in words
Exact figures ("8 of 11 singers", "72% of baritones") can reveal one person's answer in a small group. Show bands in
words: "Most baritones found the key comfortable", "About half of…", "Few…". Keep decide's threshold of 5 answers. Flow
me-12 asserts the literal "100% of baritones found the key comfortable" and must change with it.

## Voice session: say how sure we are
Relies on decide v0.39.0: `evidence_attempts` on the result, `budget_paused` / `budget_resets_at` on the personal pool
status, and voice type `unknown` when there is no evidence. Parse all three defensively (older decide lacks them).
Namespace `voiceSession` in en.json:

- `result.basedOn` (new, from `evidence_attempts`): "{n, plural, one {Based on # song} other {Based on # songs}}. More
  songs can change this."
- `result.partial` (also after 12 songs): "We're not sure yet, so take this as a first guess."
- `result.noEvidence` (new; replaces the type and range when `evidence_attempts` is 0 and the type is `unknown`): "We
  can't tell your voice type yet. Sing a few songs you know well."
- `personal.paused` (when `budget_paused`): "We've prepared as many songs as we can this month. You can ask again on
  {date}." Today the app says to try again tomorrow, which is wrong once the monthly budget is used up.
- On Me, a low-confidence session reads "Likely Baritone" (`voice/voiceLabels.ts`, "session") while the result screen
  says "Probably…, but we need more songs". Hedge on Me the same way.

The voice session opens to every user in the first release (Andrew, 2026-12-25), so its entry point, 2.12 (session
hierarchy) and 2.10 (voice test level meter, "See songs that fit you") are in P3.
