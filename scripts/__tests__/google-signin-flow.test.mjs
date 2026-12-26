// node --test 'scripts/__tests__/*.test.mjs'  (CI: .github/workflows/ci.yml)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const flow = readFileSync(new URL('../../maestro/common/google-signin.yaml', import.meta.url), 'utf8');

test('the sign-in re-tap is keyed on a testID, not English text', () => {
  // review-9-rtl runs the app in Hebrew: a `when: visible: "Continue with Google"` never matched there, so a tap
  // lost to the keyboard animation was never repeated (nightly 2026-12-26).
  assert.doesNotMatch(flow, /when:\s*\n\s*visible:\s*"/);
  assert.match(flow, /when:\s*\n\s*visible:\s*\n\s*id: "signin-sheet"/);
});
