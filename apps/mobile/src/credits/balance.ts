import { ApiError } from '@nomad/api-gen';

/**
 * The balance to show. Never clamped: a store refund after the credits were spent takes gen's balance below 0,
 * and gen refuses new videos until it is back above it, so hiding the minus would hide why.
 */
export const displayCredits = (credits: number) => credits;

/** What one karaoke video costs when nothing says otherwise. */
export const DEFAULT_COST = 1;

/** How many credits to buy before a video costing `cost` can be made: the cost, plus whatever the balance owes. */
export const creditsNeeded = (balance: number, cost: number = DEFAULT_COST) => Math.max(0, cost - balance);

export type CreditShortage = {
  /**
   * `negative`: the balance is below zero (a refund after the credits were used). `insufficient`: an ordinary
   * shortage, which is also what a 402 with no recognisable code means.
   */
  kind: 'negative' | 'insufficient';
  /** gen's `credits_available`, when it sent one. */
  available: number | null;
  /** gen's `credits_required`, when it sent one. */
  required: number | null;
};

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/**
 * Reads a 402 from gen, or null for anything else. gen's newer body carries `error`
 * (`negative_credit_balance` / `insufficient_credits`) with `credits_available` and `credits_required`, either as
 * the body itself or under `detail`; older gens send a plain string, which reads as an ordinary shortage.
 */
export function creditShortage(e: unknown): CreditShortage | null {
  if (!(e instanceof ApiError) || e.status !== 402) return null;
  const outer = record(e.detail);
  const body = record(outer?.detail) ?? outer;
  const available = num(body?.credits_available);
  const code = typeof body?.error === 'string' ? body.error : typeof body?.code === 'string' ? body.code : null;
  return {
    kind: code === 'negative_credit_balance' || (available !== null && available < 0) ? 'negative' : 'insufficient',
    available,
    required: num(body?.credits_required),
  };
}
