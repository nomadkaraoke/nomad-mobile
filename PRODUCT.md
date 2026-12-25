# Product

<!-- impeccable:product-schema 1 -->

Sources: [docs/VISION.md](docs/VISION.md) (agreed with Andrew, 2026-10-17 and 2026-10-21),
[CLAUDE.md](CLAUDE.md), and the
[Phase 7 design](docs/superpowers/specs/2026-12-25-mobile-phase7-ux-polish-design.md). Phase 7's direction
decisions were made by the working session, not by Andrew, and he can reverse any of them; they are marked
"(Phase 7)" below. Nothing here was collected in an interview. The visual system is in [DESIGN.md](DESIGN.md).

## Platform

adaptive

One Expo / React Native app for iOS and Android (`com.nomadkaraoke.mobile`). It follows each platform where they
differ: touch feedback, minimum target size, back behaviour, native headers and sheets.

## Users

Singers. KJs, Andrew included, run nights from the kjbox dashboard, not from this app.

One person can be any of these on a given night:

| Who | Situation | Job |
|---|---|---|
| Singer at any karaoke night | Deciding what to put their name down for | "What should I sing?": personal picks from their music data and vocal range |
| Singer at a night that plays from YouTube | The song has no karaoke version | Make one, review it on the phone, hand the YouTube link to the KJ, sing it the same night |
| Patron at a Nomad Karaoke night | Wants a song in the rotation | Request, follow the queue, know when they are up, change or cancel |
| Karaoke regular | Between and after nights | Keep a history of what they sang and how it went, setlists, better picks, songs to get made |

The app is mostly used one-handed, standing, in a dark and loud bar, often with a drink in the other hand and
seconds of attention. The exceptions are the lyrics review and the guided voice session, which people do sitting
down, the session at home with headphones.

## Product Purpose

One Nomad Karaoke app that brings every Nomad Karaoke project into a single experience and makes each one quick
on a phone. In Andrew's words:

> the end goal is for there to be a single Nomad Karaoke mobile app which combines all the capabilities of all of
> the Nomad Karaoke projects into a single user experience, and makes them all really easy and quick to use on a
> mobile device.

It is a second UI on the same backends and the same account as the websites. Why an app as well as the web:

1. Customer acquisition through the app stores, converting some people into paying video customers.
2. A persistent profile (songs you know, songs you sang and how each went) that makes recommendations better at
   any bar.
3. A richer experience at Nomad nights: songs saved to the profile automatically, push notifications, a
   home-screen icon instead of re-scanning a QR code.

Success for a screen (Phase 7): it can be used without explanation. One obvious next action, feedback for every
tap, the same component for the same job everywhere, text that can be read in a dark bar.

## Positioning

- It can make the karaoke version that doesn't exist and have it singable the same night.
- Recommendations use the singer's own listening history, measured vocal range and their record of how past
  songs went, not a generic chart.
- At Nomad nights it is the signed-in way into the live rotation, with the singer's history kept afterwards.

## Operating Context

Four tabs, organised around what the singer is doing:

| Tab | Contents |
|---|---|
| Discover | Search, personal recommendations, filters, the taste quiz, connecting music services, the voice test |
| Tonight | At a Nomad night: requests, the queue, your turn. At any other bar: a personal log of what you requested and sang, with the post-song survey |
| Make | Your videos, job progress, lyrics and instrumental review |
| Me | Your songs and history, setlists, stats, credits; Settings behind a gear |

- Every song page offers the same actions: add to a setlist, request tonight (at a Nomad night) or add to tonight
  (elsewhere), make it, mark as sung.
- A Nomad night is joined by QR code, night code or a kjbox.cc / sing link. The web singer page
  (sing.nomadkaraoke.com) keeps working with only a free-text name; the app is the signed-in option.
- Connectivity in bars is poor. The singer's library, setlists, karaoke log and voice profile are written on the
  phone first and synced later. Search works offline from an opt-in downloaded song list.
- Credits pay for videos. They are shared with the web and bought in the app or, where allowed, on the web.

## Capabilities and Constraints

- **Signed-in app.** The gen account is the identity across gen, decide and kjbox. Signed-out people can search
  and are told what each tab is for and how to get in.
- **33 locales**, English fallback, including right-to-left Arabic and Hebrew. No hardcoded user-facing strings
  (ESLint fails on JSX text). The language follows the phone; there is no in-app picker (Phase 7).
- **iOS and Android**, phones first. Dark theme only; system fonts; no rebrand (Phase 7 non-goals).
- **All native.** Web apps are reference designs. A web view is only ever a temporary bridge.
- **Same endpoints as the web.** The app adds no backend of its own.
- **Offline is stated per feature.** Making a track, the Gemini fallback and new uploads need a connection.
- **Tonight request is one tap** with a "Sent" toast and Undo, no confirm screen (Phase 7, matching the web
  singer page).
- **No welcome carousel** (Phase 7 non-goal).
- **No accounts or spend without asking Andrew** (store, EAS, RevenueCat, Sentry, PostHog).
- Not published yet: store submission waits for Andrew's manual pass.

Terms to keep: "credits" (not tokens or coins), "setlist", "Nomad night", "karaoke log", "Make it",
"Request tonight", "go-tos", "Get this made". In Tonight, versions are "Original" or "Cover band"; in Discover,
libraries are "Community" and "KaraFun".

Deferred, not built: welcome screen, drag reorder, in-app language picker, "+ Add singer", time estimates on
jobs, native tabs, a Dynamic Type pass at 200%. The full list is in the Phase 7 design under "Deferred".

## Brand Commitments

- Name: Nomad Karaoke. URL scheme `nomadkaraoke`.
- Assets: the "N" icon (vector in `packages/ui/src/nomadN.ts`, strip at
  `apps/mobile/assets/brand/nomad-n-strip.svg`) and `apps/mobile/assets/brand/nomad-logo-square-transparent.png`.
- The pink accent and the N strip stay. Palette started from karaoke-gen's web app; the app has diverged where
  the web's colours failed contrast.
- Voice: plain and literal, about the singer's task. No marketing verbs, no slogans, no hint text that repeats
  the button beside it. Singers never see reliability or system-state copy.
- Third-party marks follow their owners' rules: Apple's and Google's sign-in button styles, music service logos.

## Evidence on Hand

- Screenshots per phase and platform: `docs/screenshots/` (Maestro flows and screen tours, including `ar` and
  `he`). Phase 7 "before" set: `.e2e-ci/phase7-before/` (not committed).
- Phase 7 research with Mobbin references, six documents: `docs/superpowers/specs/phase7-research/`.
- Store listing drafts and screenshots: `docs/store/`.
- Review behaviour written platform-neutrally for gen web: `docs/REVIEW-UX.md`.
- No user testimonials, usage figures or reviews exist. Do not invent any.

## Product Principles

1. **One obvious next action per screen.** Everything else is neutral.
2. **Every tap answers.** A pressed state on every control; a toast for what just happened, with Undo where it
   can be undone.
3. **The same component for the same job.** A song is the same row in picks, search, setlists and history.
4. **Phone first, offline where possible.** Write locally, sync later, and say what needs a connection.
5. **Say it plainly.** Words under a loader, a sentence in an empty state, a number only where a number is known.

## Accessibility & Inclusion

- **WCAG 2.2 AA is the floor.** Text at 4.5:1 and boundaries people must see at 3:1 are checked by a jest test
  against the colour tokens.
- Touch targets are at least 44 pt on iOS and 48 dp on Android.
- Screen readers: VoiceOver and TalkBack. Changes a sighted person would see are announced.
- Text scales with the OS setting, up to 200% for body text. A full pass at the largest sizes is deferred.
- Reduce Motion stops every looping animation.
- Right-to-left layouts are first-class: layout uses start and end, and directional icons flip.
- Selection never rests on colour alone (the selected tab's icon is filled, the others outlined).
