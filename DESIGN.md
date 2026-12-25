---
name: Nomad Karaoke (mobile)
description: Dark, high-contrast singer's app with one pink action per view, built from @nomad/ui.
colors:
  bg: "#0f0f0f"
  card: "#1a1a1a"
  surface-raised: "#2e2e2e"
  border: "#2a2a2a"
  border-strong: "#6b6b6b"
  text: "#e5e5e5"
  muted: "#a3a3a3"
  primary: "#ff7acc"
  primary-fg: "#0f0f0f"
  gold: "#ffdf6b"
  success: "#22c55e"
  danger: "#f87171"
  purple: "#a78bfa"
  orange: "#fb923c"
  waveform: "#0d1117"
typography:
  display: { fontFamily: "system-ui", fontSize: "48px", fontWeight: 700, lineHeight: "56px" }
  screen-title: { fontFamily: "system-ui", fontSize: "32px", fontWeight: 700, lineHeight: "40px" }
  title: { fontFamily: "system-ui", fontSize: "22px", fontWeight: 700, lineHeight: "28px" }
  subtitle: { fontFamily: "system-ui", fontSize: "18px", fontWeight: 600, lineHeight: "24px" }
  body: { fontFamily: "system-ui", fontSize: "16px", fontWeight: 400, lineHeight: "24px" }
  body-strong: { fontFamily: "system-ui", fontSize: "16px", fontWeight: 600, lineHeight: "24px" }
  muted: { fontFamily: "system-ui", fontSize: "14px", fontWeight: 400, lineHeight: "20px" }
  label: { fontFamily: "system-ui", fontSize: "14px", fontWeight: 600, lineHeight: "20px" }
  caption: { fontFamily: "system-ui", fontSize: "12px", fontWeight: 600, lineHeight: "16px" }
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  sheet: "24px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
components:
  button-primary: { backgroundColor: "{colors.primary}", textColor: "{colors.primary-fg}", rounded: "{rounded.lg}", padding: "10px 16px", height: "48px" }
  button-secondary: { backgroundColor: "{colors.card}", textColor: "{colors.text}", rounded: "{rounded.lg}", padding: "10px 16px", height: "48px" }
  button-danger: { backgroundColor: "{colors.danger}", textColor: "{colors.primary-fg}", rounded: "{rounded.lg}", padding: "10px 16px", height: "48px" }
  chip: { backgroundColor: "{colors.card}", textColor: "{colors.text}", rounded: "{rounded.full}", padding: "8px 16px", height: "44px" }
  chip-selected: { backgroundColor: "{colors.primary}", textColor: "{colors.primary-fg}", rounded: "{rounded.full}" }
  text-field: { backgroundColor: "{colors.card}", textColor: "{colors.text}", rounded: "{rounded.lg}", padding: "12px", height: "48px" }
  toast: { backgroundColor: "{colors.surface-raised}", textColor: "{colors.text}", rounded: "{rounded.xl}", padding: "4px 16px", height: "48px" }
  sheet: { backgroundColor: "{colors.card}", textColor: "{colors.text}", rounded: "{rounded.sheet}", padding: "12px 16px 24px" }
---

# Design System: Nomad Karaoke (mobile)

Recorded from the code on `feat/phase7-p6-consistency` (Phase 7 P1 to P6), not from the plan. Tokens:
`packages/ui/src/tokens.ts` and `apps/mobile/global.css` (a jest test keeps the two equal and checks contrast).
Components: `packages/ui/src/`. Product context: [PRODUCT.md](PRODUCT.md).

## Overview

**Creative North Star: "Readable at arm's length in a dark bar."**

A near-black page, light text, and one pink thing per view that says what to do next. Everything else is
neutral. Structure comes from spacing, type weight and hairlines. There are no shadows, no custom fonts and no
light theme. Styling is Uniwind (Tailwind v4) class names; the `colors` export is only for code that cannot take
a class (Skia paints, the navigation theme, icon colours).

**Key Characteristics:**
- Dark only. Every text colour passes 4.5:1 on `bg`, `card` and `surface-raised`.
- Pink is spent on the primary action, the selected state and text links.
- Every touch shows: ripple on Android, dim or fill on iOS. System fonts, capped OS text scaling.
- Logical layout (start / end) so Arabic and Hebrew mirror correctly.

## Colors

Contrast ratios are WCAG 2.x, against `bg` / `card` / `surface-raised`.

| Token | Hex | Role | Contrast |
|---|---|---|---|
| `bg` | #0f0f0f | Page background, headers, pinned footers | |
| `card` | #1a1a1a | Cards, fields, sheets, tab bar, unselected chips | |
| `surface-raised` | #2e2e2e | Toasts, action tiles, skeleton blocks, iOS pressed fill, unlit meter bars | |
| `border` | #2a2a2a | Hairlines and card outlines. Decorative: never the only sign of a control | 1.3 / 1.2 / 1.1 |
| `border-strong` | #6b6b6b | The resting edge of a control people must find: text fields, code boxes, unselected chips | 3.6 / 3.3 / 2.6 |
| `text` | #e5e5e5 | Primary text and icons | 15.2 / 13.8 / 10.8 |
| `muted` | #a3a3a3 | Supporting text, placeholders, inactive tabs, chevrons | 7.6 / 6.9 / 5.4 |
| `primary` | #ff7acc | Primary button, selected chip, focused field border, links, active tab, back chevron | 8.1 / 7.4 / 5.8 |
| `primary-fg` | #0f0f0f | Text on `primary` (8.1:1) and on `danger` (6.9:1). Never white on pink (2.4:1) | |
| `gold` | #ffdf6b | "Needs you" and caution: Make tab badge, job cards, a voice fit that is a stretch, the comfort band on the keyboard, review issues | 14.6 / 13.3 / 10.4 |
| `success` | #22c55e | A positive state: good voice fit, "your turn" (takeover, status tile, Tonight tab dot), and done / confirmed / saved. Never a library or a source | 8.4 / 7.6 / 6.0 |
| `danger` | #f87171 | Error text, error field border, the `danger` button, destructive list rows | 6.9 / 6.3 / 4.9 |
| `purple` | #a78bfa | Art tile gradient start, live pitch line, review: singer chip and word highlight | 7.0 / 6.4 / 5.0 |
| `orange` | #fb923c | Review only: words not matched to reference lyrics, vocal-gap callouts | 8.5 / 7.7 / 6.0 |
| `waveform` | #0d1117 | Waveform canvas background | |

Tints are the same colours at 10 to 20% over `card` with a 40% border (`bg-gold/10 border-gold/40`), for notices.
`muted` stays above 4.5:1 on the 15% tints.

### Named Rules

**The One Pink Rule.** One `primary` button per view. Other actions are `secondary`. Pink otherwise means
selected or a text link. Headings are never pink.

**The Colour Meaning Rule.** Each colour has one job, in rows and everywhere else:

- **Green** is a positive state: the song fits the singer's voice, it is your turn, or something is confirmed,
  saved or done. It never names a library or a source.
- **Library and source pills are neutral** (`bg-surface-raised`, `caption` text): Community, KaraFun and
  Commercial in Discover, Original and Cover band in Tonight.
- **Pink** is the one primary action in a view, the selected state, and text links.
- **Red** is destructive actions and errors.
- **Gold** is "needs you" and caution (a voice fit that is a stretch).

**The Red Rule.** `Button variant="danger"` only for actions that destroy something, at most once per view,
behind a confirm. A failed load is neutral (`ErrorState`); red text is for the short failure line beside a
control.

## Typography

System fonts only: San Francisco on iOS, Roboto on Android. No font is bundled. Use `Text` with a `variant`;
the default is `body`.

| Variant | Size / line | Weight | Colour | Max OS scale | Use |
|---|---|---|---|---|---|
| `display` | 48 / 56 | bold | text | 1.3 | One big readout (queue place, "You're on") |
| `screenTitle` | 32 / 40 | bold | text | 1.5 | The title of a tab root (Tonight, Make, Me); a screen-reader heading |
| `title` | 22 / 28 | bold | text | 1.8 | Page and sheet-level titles; a screen-reader heading |
| `subtitle` | 18 / 24 | semibold | text | 2 | Section heading; state titles |
| `body` | 16 / 24 | regular | text | 2 | Default |
| `bodyStrong` | 16 / 24 | semibold | text | 2 | A row's main line (song title) |
| `muted` | 14 / 20 | regular | muted | 2 | Supporting text |
| `label` | 14 / 20 | semibold | text | 2 | Text links, chip-sized labels |
| `caption` | 12 / 16 | semibold | muted | 1.6 | Row metadata, badges |
| `error` | 14 / 20 | regular | danger | 2 | Failure line beside a control |

- A caller's `className` comes after the variant's classes and wins (Uniwind: last class wins). Never add a
  `leading-*` class: it overrides the line height of any later size class.
- `Text` is start-aligned (an explicit `left`, which React Native mirrors under RTL). `StartText` is the same
  alignment with no variant, for one-off sizes.
- Tab roots use `screenTitle` for the in-body title (Tonight, Make, Me; Discover has none). The title shares its
  row with a 44 pt control, so the row is no taller than it was with `title`. Screens move to variants as they
  are touched; some still set raw `text-lg` / `text-2xl` classes.

## Layout

- 4 pt grid. Gaps in use, most to least: 8, 12, 4, 16. Screen padding is 16 with a 16 gap between blocks
  (`Screen`, `FooterScreen`). Cards pad 12 or 16.
- Minimum touch target: 44 pt iOS, 48 dp Android (`MIN_TOUCH_TARGET`). `Tappable` adds hit slop to anything
  smaller. Buttons, fields and toasts are 48 high; chips and icon buttons 44; song rows at least 56.
- Use `ps-` / `pe-` / `ms-` / `me-` / `start-` / `end-`, never left / right. Directional icons flip with
  `I18nManager.isRTL` (`Icon mirrorInRTL`). Wrap interpolated names in `isolate()` from `@nomad/i18n`.
- Tab roots draw their own title in the body (no header). Pushed screens get the native header: `bg`
  background, no shadow, title in `text`, pink back chevron with no label.

## Elevation & Depth

Flat. No shadows or elevation anywhere. Depth is three tones: `bg` (page) → `card` (contained) →
`surface-raised` (floating or pressed). Sheets dim the page behind with black at 60%.

Motion is limited to: the press response (opacity 0.6, a `surface-raised` fill, or the Android ripple at white
16%), the skeleton pulse (opacity 1 → 0.45, 900 ms, ease in-out), the loader strip (linear scroll) and native
sheet and navigation transitions. Both loops stop under Reduce Motion (`useReduceMotion`).

## Shapes

| Radius | Used for |
|---|---|
| 8 (`rounded-lg`) | Buttons, text fields, code boxes, action tiles |
| 12 (`rounded-xl`) | Cards, notices, grouped list blocks, toasts, large art |
| 9999 (`rounded-full`) | Chips, badges, sign-in buttons, meter bars |
| 6 / 4 / 24 | Row art tiles and small icon buttons / skeleton lines / sheet top corners |

Borders are 1 px: `border` for hairlines and card outlines, `border-strong` for the edge of a control. Rows are
separated by a bottom hairline, not boxed. Icons are Ionicons: outline by default, filled for the selected tab
or an "on" state. An icon beside a label goes through `Icon` (sizes 16 / 20 / 24, colour from a token).

## Components

Everything below is exported from `@nomad/ui`. All take a required `testID` unless noted; labels arrive
translated.

| Component | For | Key props and rules |
|---|---|---|
| `Tappable` | Every pressable in the app | `feedback`: `opacity` (default; buttons, links, cards), `fill` (flat rows), `none` (backdrops). Measures itself and adds hit slop to reach the minimum target; `hitSlop={0}` opts out. ESLint bans `Pressable` in `apps/mobile/src` |
| `Button` | A labelled action | `variant`: `primary` \| `secondary` \| `danger`; `loading` swaps the label for a spinner and disables; disabled is 50% opacity |
| `SocialButton`, `GoogleLogo` | Provider sign-in | `variant`: `apple` (white), `google` (dark, outlined), `outline`. Full-width pill, icon at the edge, label centred. Colours are the providers' own |
| `Chip`, `ChipRow` | Filters and single choices | `selected` fills pink; at rest the edge is `border-strong`. `role="radio"` for one-of-many. `caret` when it opens a list and shows the current value. `ChipRow` is one horizontally scrolling line |
| `TextField` | Text input | `label` is required and shown above. `variant="search"`: magnifier, label read but not shown, clear button (`clearLabel`). Border: `border-strong` at rest, pink focused, red with `error` (message shown below and announced) |
| `CodeField` | One-time code | Boxes over one real input, so paste and autofill work. Always left-to-right. Box edge: `border-strong` at rest, pink for the next digit, red when `invalid` |
| `Icon` | A pictogram beside text that says what it means | Ionicons `name`; `size` 16 (beside caption or label text), 20 (beside body text), 24 (alone); `tone` is a colour token (`text`, `muted`, `primary`, `primaryFg`, `success`, `gold`, `danger`). Hidden from screen readers. `mirrorInRTL` for icons that point along the reading direction (forward chevrons and arrows), not for up / down |
| `Text`, `StartText` | All text | See Typography |
| `Screen` | A simple screen | Safe area, 16 padding. `scroll`; `underHeader` for pushed screens |
| `List` | Every long list | The only list primitive (wraps FlashList). `showNewRowsAtTop` when rows are added at the top or the header changes height |
| `Sheet` | Bottom sheet over a screen | `title`, `closeLabel`, `onClose`; `fullHeight` (92%) else at most 85% tall. Closes by backdrop or the header close button. `onDismiss` is iOS only. Keep long content in a scroll area with buttons pinned below |
| `SongRow` | A song, everywhere | 48 art tile, title (2 lines), artist, at most 2 `meta` items (`tone`: `neutral` \| `fit` \| `caution`), optional `index`, `trailing`, `actions`, `menu` (⋯), `footer`. Without `onPress` it is plain text |
| `ArtTile` | Generated song art | Cover image, else initials on the purple-to-pink gradient. Hidden from screen readers |
| `BrandIcon` | A music service's mark | `brand`: spotify, apple_music, youtube_music, lastfm, listenbrainz. Decorative; the name sits beside it |
| `ActionTile` | 2 to 4 equal actions on a thing | Icon over a short label, equal widths in a `flex-row gap-2`. `selected` turns the icon pink |
| `MenuRow` | One action in a menu sheet | Icon and label; `tone="muted"` for the rarely wanted action, kept last; `busy` shows a spinner |
| `NomadLoader` | A wait whose result has no known shape | The scrolling N strip with words under it. `label` is required |
| `Skeleton`, `SkeletonRows` | A list whose shape is known | `SkeletonRows`: `label` (all a screen reader hears), `count`, `art`, `card`. One pulse for the block |
| `EmptyState` | Nothing here yet, or no results | `title`, `body`, up to two actions (first is primary), optional outline `icon`. `layout`: `screen` (centred) or `inline` |
| `ErrorState` | A part failed to load | Same shape, neutral colours, action is secondary ("Try again"), announced |
| `SignedOutPrompt` | Where a signed-out person's things would be | `title`, `body` lines, `primary` (sign in), optional `secondary` way forward |
| `ToastHost`, `useToast`, `toast` | Confirmation and Undo | One toast at a time; a new one replaces the old. `show({ message, action?, duration?, testID? })`, default 4 s, `duration: null` until hidden. `useToastBottomOffset` (tab bar) and `useToastLift` (a pinned footer) raise it |
| `useAnnounce`, `useReduceMotion` | Accessibility hooks | Announce changes a sighted person would see (`hasLiveRegion` when the text is also in a live region). Reduce Motion is `null` until known: start no loop until it is `false` |
| `StepProgress` | A short fixed sequence | Segments filled to the current step; needs an `accessibilityLabel` ("Step 2 of 3") |
| `LevelMeter` | Live mic level | `level` 0 to 1 as 16 bars; proof the mic hears something |
| `PianoStrip`, `WaveformCanvas` | Skia drawings | A vocal range on a keyboard (`marks`, `band`, `live` pitch line); an audio waveform (`peaks`, `progress`, `onSeek`, `markers`) |
| `nomadN` exports | The N icon as vector data | Source for the loader and the brand strip SVG |

### Component rules

- **A song row's accessibility label** carries everything known about the song (title, artist, reason, fit,
  libraries), including facts the row has no room to show. Maestro flows match on it.
- **Toasts only through `ToastHost`** (mounted once in `AppProviders`). A sheet or native modal covers it: show
  the change inside the sheet and toast when it closes.
- **FlashList and Skia are imported only inside `packages/ui`** (ESLint). Add a wrapper there if you need more.
- **`testID` on every interactive element**, kept when an element survives a redesign. No hardcoded strings:
  components take translated text and ESLint fails on JSX text.

### App-level patterns (`apps/mobile/src/ui`)

| Piece | Use |
|---|---|
| `FooterScreen` | A pushed screen whose main action stays pinned at the bottom, above the home indicator and riding the keyboard (song page, pick screen, credits). `keepVisible` scrolls a focused field into view |
| `useKeyboardHeight` | Pad a sticky footer by this on screens that reach the bottom of the screen. Used instead of `KeyboardAvoidingView` with a measured offset, which was wrong under iOS page sheets and Android edge-to-edge |
| `HeaderBack`, `headerBackWhenFirst`, `HeaderClose` | A back button for a screen that can open cold (deep link, notification), where the native header draws none, with a fallback route; a close button for a modal that opens by itself |
| `ListSection`, `ListRow` | Settings-style grouped rows in one bordered block: label, hint, value, chevron; `role="link"` for rows that leave the app; `tone="danger"` |
| `ArrowButton` | 44 pt move up / down while reordering (no drag); `direction` picks the chevron |
| `Loading` | A screen or section wait in words: `NomadLoader` with "Loading…", `searching` for "Searching…", or the caller's `label` |
| `useStateToast` | A toast whose lifetime is owned by state elsewhere (undo windows) |
| `useAfterDismiss` | Run what follows a sheet from its `onDismiss` on iOS, which drops a modal or alert presented while another is closing |
| Tab badges (`useTabBadges`) | Make: gold count of jobs waiting on the singer. Tonight: green dot when on stage or up next, dropped after 3 minutes without fresh data. Read from the query cache; never fetch for a badge. The selected tab's icon is filled |

### States

| Situation | Use |
|---|---|
| A list loading, shape known (Make tab, Discover picks) | `SkeletonRows` where the list will be |
| A wait with no known shape (a screen or section loading, searching, opening review, preparing a preview) | `NomadLoader` with a sentence saying what is loading; `Loading` when "Loading…" or "Searching…" says enough |
| A wait inside a control (a button sending, a row refreshing) | The control's own spinner, with `accessibilityState={{ busy: true }}` on the control. Beside a line of text, a small spinner is fine: the text is the words |
| Nothing yet, or filters match nothing | `EmptyState`: what will be here, how to get it |
| A part failed | `ErrorState` in place of only that part, with Try again |
| Signed out on a personal tab | `SignedOutPrompt`: what the tab is for, then the way in |
| Something just happened | A toast, with Undo when it can be undone |

## Do's and Don'ts

### Do:
- **Do** use `Tappable`, `Button`, `Chip`, `SongRow` and the state components before writing a new one.
- **Do** keep one `primary` button per view and make the rest `secondary`.
- **Do** say what is loading in words, and what an empty screen will hold in a sentence. A spinner never
  stands alone.
- **Do** use `border-strong` for any boundary a person has to find, and pair colour with an icon or words.
- **Do** write copy about the singer's task in plain words, and check it in Arabic or Hebrew with a long title.

### Don't:
- **Don't** add a gradient, glow, shadow, blur or animation that does not show state or hierarchy. The art tile
  gradient is the only gradient.
- **Don't** put a monospace or uppercase "eyebrow" label, section number or `//` above a heading.
- **Don't** badge a normal, permanent state, and never pulse a badge. Badges here mean "needs you" or
  "your turn".
- **Don't** surface the stack, the backend's state or internal names in copy ("queued", "synced", field names).
  No reliability copy in Tonight.
- **Don't** write marketing voice (Elevate, Supercharge, Unleash, Seamless) or hint text that repeats the
  button beside it.
- **Don't** nest cards in cards (separate with spacing, a hairline or type weight) or put emoji or text glyphs (✓ ▶ → ↑ ♥) in headings,
  buttons, labels, badges or navigation: use `Icon` beside the words, and only where the pictogram adds
  clarity. An arrow between menu names in how-to prose ("Share → Copy link") is text and may stay; so is an
  emoji a host typed into their own notice.
- **Don't** use white text on pink, pink headings, a second pink button, or green (or purple) for a library or
  source pill: green is a positive state only.
- **Don't** import `Pressable`, FlashList or Skia in app code, show a toast any other way, or use left / right.
