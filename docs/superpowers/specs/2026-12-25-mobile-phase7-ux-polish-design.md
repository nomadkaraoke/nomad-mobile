# Phase 7: UX review and polish (design)

Phase 7 of [VISION.md](../../VISION.md). Research per area is in [phase7-research/](phase7-research/) (six docs, each with
Mobbin references, the current state and ranked changes). This document records what Phase 7 builds and the decisions
taken.

**Who decided.** Andrew (2026-12-25) asked the session to review the app itself and use its own judgement, without a
brainstorm or a manual test from him. Every decision below is therefore the session's call, not Andrew's, and he can
reverse any of them. Decisions Andrew recorded in earlier phases stand unless a row here says otherwise.

## Goal

The app should be easy to use without explanation: one obvious next action per screen, feedback for every tap, the same
component for the same job everywhere, and text that can be read in a dark bar. WCAG 2.2 AA is the floor.

## Non-goals

- No new features. Anything that needs a new backend route, a new native capability or a new paid service is out
  (listed under "Deferred").
- No rebrand. Dark theme only, system fonts, the pink accent and the N strip stay.
- No welcome carousel. It would touch every Maestro flow for a screen people skip.

## Direction decisions

| Topic | Decision |
|---|---|
| Accent colour | Pink means: the one primary action in a view, the selected state, and inline text links. Other actions are neutral. Dashed pink prompts go. |
| Destructive actions | A `danger` button variant (red). Delete account uses it, with a second confirm. |
| Button shape | Unchanged. |
| Loading | Every `NomadLoader` shows words under the strip (required `label`). Lists whose shape is known (Make tab, Discover picks) show skeleton rows instead. |
| Feedback | Every pressable shows a pressed state. One toast host for confirmations and Undo. |
| Tabs | JS tabs stay. Filled icon when selected. A badge on Make when a job needs the singer, and on Tonight when the singer is up next or on stage. |
| Headers | Tab roots keep the in-body title. Pushed screens show a real native title and no blank band. |
| Type | `Text` gains variants with line heights (scale in research doc 6). Screens move to them as they are touched; no big-bang rewrite. |
| Signed out | Make and Me explain the tab and offer a way forward. The Discover card leads with the benefit. The sign-in sheet's copy follows the reason. |
| Quiz | Opens once, automatically, after signing in from the Discover card when the account has no profile. |
| Song page | One sticky primary action by state: Request tonight (at a night), else Play best version (a YouTube version exists), else Make it. Make it stays visible as a secondary when versions exist. |
| Tonight request | One tap sends, as on the web singer page since kjbox v0.145. A "Sent" toast offers Undo. No confirm screen. No "+ Add singer" yet (needs a kjbox route). |
| Tonight wording | Singers never see reliability copy. Pills read Original / Cover band, in Tonight only. Discover keeps Community / KaraFun, which name libraries. |
| Your turn | A full-screen "You're on" takeover until dismissed. "Up next" stays one line. |
| Reorder | Up and down buttons stay (Andrew's A.57). No drag library. |
| Survey | The first tap (how it felt) saves at once; the other questions appear after it. |
| Me | Utilities move to one Settings screen behind a gear. Credits stay on Me as one compact row. |
| Credits unit | "Credits" stays. Each pack shows its price per credit and saving. |
| Language row | Read-only line in Settings saying it follows the phone's language. No in-app picker. |

## Work packages

Each is one PR, in this order. A package lists the research rows it takes (`area.row`); the research doc has the detail.
Rows not listed are deferred.

### P1. Foundation (`@nomad/ui` and app shell)
6.1 pressed feedback · 6.5 colour fixes (+ `border-strong`, `surface-raised`) · 6.4 type variants (added, adopted only
where P1 touches) · 6.6 toast host · 6.2 `EmptyState`, `ErrorState`, `SignedOutPrompt` · 6.3 `Skeleton` · 3.1 loader
label · `Button` `danger` · 6.15 `TextField` border and `search` variant · 6.8 tab icons and badges (3.7) · 6.13 hit
slop · 6.9 `useAnnounce` · 6.10/5.4 pushed-screen header band and titles.

### P2. First run, sign-in and Make
1.1 sheet copy by reason · 1.2 quiz after Discover sign-in · 1.3 signed-out Make and Me · 1.5 sheet close button, relay
note only when relevant · 1.9 Discover card leads with value · 3.2 Make tab always has "Find a song" · 3.3 compact
working card (no time estimate: gen has no figure) · 3.4 job screen with live steps, and a working card opens it ·
3.5 pinned footer on pick · 3.6 ready screen heading and next step · 3.9 price per credit · 3.10 credits says why ·
Tonight 4.12 / Make Q2 compact pick card with Details · 5.13 delete account in red with a confirm.

### P3. Discover
2.1 filter-aware no-results · 2.2 next setup step as one dismissible card above picks · 2.3 full row menu, "Not for me"
last · 2.4 song page hierarchy and sticky primary · 2.5 one control row, search field without a doubled label ·
2.6 compact shared `SongRow` · 2.7 chips show their value, clear-all · 2.9 Connect hub as a grouped list.
2.12 voice session hierarchy and 2.10 the voice test's level meter and "See songs that fit you": the voice session now
ships in the first release (Andrew, 2026-12-25, BACKLOG 4.3), so real users see these screens.

### P4. Tonight
4.1 wording · 4.2 one-tap request with Sent toast and Undo · 4.3 compact search rows · 4.4 night home order and status
hero · 4.5 sticky Request · 4.6 takeover · 4.7 survey · 4.9 keep awake near the turn · 4.10 options as flat rows ·
4.11 freshness only when stale.

### P5. Me
5.3 Settings screen · 5.5 shared `SongRow` and one menu · 5.1 setlist rows open the song · 5.2 collection filters in a
sheet · 5.8 toasts and Undo · 5.9 add-to-setlist sheet · 5.11 compact profile card and stat grid · 5.12 grouped
notifications.

## Rules for every package

- Phase rules hold: no hardcoded strings (33 locales, `pnpm i18n:translate`), `testID` on every interactive element,
  FlashList and Skia only through `@nomad/ui`. Keep existing testIDs wherever the element survives.
- Read `~/.claude/docs/LLM_UI_SMELLS.md` before writing UI. No decoration without a job; no badges for normal states;
  no emoji in headings, buttons or navigation.
- Update the Maestro flows and screen tours a change breaks, in the same PR.
- Evidence: the package's screen tours run on the build host before and after (`scripts/e2e-ci.sh run --screens …`),
  with before/after shots in the PR. The "before" set is `.e2e-ci/phase7-before/`.
- Nothing heavy on Andrew's MacBook: unit tests, typecheck and lint only. Never `expo install`; new dependencies are
  hand-edited in `apps/mobile/package.json` and installed from the repo root with `timeout 300 pnpm install`.
- New dependency allowed: `expo-keep-awake` (P4). Nothing else without a reason written in the PR.

## Deferred (to BACKLOG, each needs a decision or backend work)

Welcome screen (1.10) · email "open mail app" and code-screen rework (1.7) · save actions while signed out (1.8) ·
focused search with recents (2.8) · quiz one-tap love (2.11) · time estimates on jobs (3.3, needs gen data) · denser lyric rows (3.11) · "+ Add singer" (4.2,
kjbox route) · time-sensitive pushes (4.8, entitlement and kjbox) · Live Activity · scanner redesign (4.13) · other-bar
log rows (4.14) · tips sheet (4.15) · karaoke diary (5.6) · drag reorder (5.7) · music profile index (5.10) · rate while
marking sung (5.14) · sheet drag-to-dismiss (6.7) · native tabs (SDK 58) · Dynamic Type pass at 200% (6.17).

## Done means

All five PRs merged with green E2E on both platforms, tours rerun, the release APK rebuilt from main, VISION and
CLAUDE.md updated, BACKLOG 4.7 closed with the deferred list filed, and the manual-pass list updated.
