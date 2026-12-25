// Mirrors apps/mobile/global.css @theme. Started from karaoke-gen/frontend/app/globals.css; the app now leads on
// contrast (Phase 7): muted, purple and danger are lighter than gen web's so they pass WCAG AA on cards and tints.
// Use classNames for styling; these are for non-className consumers (Skia paints, navigation theme).
export const colors = {
  bg: '#0f0f0f',
  card: '#1a1a1a',
  border: '#2a2a2a',
  // A boundary people must see (text fields): 3:1 against bg and card, where `border` is 1.3:1.
  borderStrong: '#6b6b6b',
  // One step above card: toasts and other surfaces that float over the page.
  surfaceRaised: '#2e2e2e',
  text: '#e5e5e5',
  muted: '#a3a3a3',
  primary: '#ff7acc',
  // Gen web puts white on pink (2.4:1, below WCAG AA). The app uses near-black (8.1:1) for legibility.
  primaryFg: '#0f0f0f',
  gold: '#ffdf6b',
  purple: '#a78bfa',
  // Review: words not matched to reference lyrics (gen web's gap colour).
  orange: '#fb923c',
  danger: '#f87171',
  success: '#22c55e',
  waveform: '#0d1117',
} as const;
