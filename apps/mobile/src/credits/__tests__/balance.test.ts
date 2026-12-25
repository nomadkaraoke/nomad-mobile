import { ApiError } from '@nomad/api-gen';

import { creditShortage, creditsNeeded, displayCredits } from '../balance';
import { packValues } from '../packValues';

describe('balance', () => {
  it('is shown as it is, including below zero', () => {
    expect(displayCredits(3)).toBe(3);
    expect(displayCredits(0)).toBe(0);
    expect(displayCredits(-2)).toBe(-2);
  });

  it.each([
    // balance, cost, credits to buy
    [-1, 1, 2],
    [-3, 1, 4],
    [-1, 2, 3],
    [0, 1, 1],
    [0, 3, 3],
    [1, 2, 1],
    [1, 1, 0],
    [5, 1, 0],
  ])('balance %i with a cost of %i needs %i more', (balance, cost, needed) => {
    expect(creditsNeeded(balance, cost)).toBe(needed);
  });

  it('assumes one credit when the cost is not known', () => {
    expect(creditsNeeded(-1)).toBe(2);
    expect(creditsNeeded(0)).toBe(1);
  });
});

describe('creditShortage (gen 402 bodies)', () => {
  const e = (detail: unknown, status = 402) => new ApiError(status, detail);

  it('negative_credit_balance, as the body itself or under detail', () => {
    const body = { error: 'negative_credit_balance', credits_available: -1, credits_required: 1 };
    expect(creditShortage(e(body))).toEqual({ kind: 'negative', available: -1, required: 1 });
    expect(creditShortage(e({ detail: body }))).toEqual({ kind: 'negative', available: -1, required: 1 });
  });

  it('insufficient_credits', () => {
    expect(creditShortage(e({ error: 'insufficient_credits', credits_available: 0, credits_required: 2 }))).toEqual({
      kind: 'insufficient',
      available: 0,
      required: 2,
    });
  });

  it("today's 402 shapes still read as an ordinary shortage", () => {
    expect(creditShortage(e({ credits_available: 0, credits_required: 1 }))).toEqual({ kind: 'insufficient', available: 0, required: 1 });
    expect(creditShortage(e('Insufficient credits'))).toEqual({ kind: 'insufficient', available: null, required: null });
    expect(creditShortage(e(undefined))).toEqual({ kind: 'insufficient', available: null, required: null });
    expect(creditShortage(e({ message: 'Payment required', credits_required: '1' }))).toEqual({
      kind: 'insufficient',
      available: null,
      required: null,
    });
  });

  it('a balance below zero without the new code is still a negative balance', () => {
    expect(creditShortage(e({ credits_available: -2, credits_required: 1 }))?.kind).toBe('negative');
  });

  it('is null for anything that is not a 402', () => {
    expect(creditShortage(e({ error: 'insufficient_credits' }, 400))).toBeNull();
    expect(creditShortage(new Error('offline'))).toBeNull();
    expect(creditShortage(null)).toBeNull();
  });
});

describe('packValues', () => {
  const packs = [
    { id: '1', credits: 1, amount: 10 },
    { id: '3', credits: 3, amount: 24 },
    { id: '5', credits: 5, amount: 35 },
    { id: '10', credits: 10, amount: 60 },
  ];

  it('gives the price per credit and the saving against the 1-credit pack', () => {
    const v = packValues(packs);
    expect(v.get('1')).toEqual({ each: 10, savePercent: null });
    expect(v.get('3')).toEqual({ each: 8, savePercent: 20 });
    expect(v.get('5')).toEqual({ each: 7, savePercent: 30 });
    expect(v.get('10')).toEqual({ each: 6, savePercent: 40 });
  });

  it('claims no saving when the 1-credit pack is not on sale', () => {
    const v = packValues(packs.slice(1));
    expect(v.get('3')).toEqual({ each: 8, savePercent: null });
    expect(v.get('10')).toEqual({ each: 6, savePercent: null });
  });

  it('claims no saving for a pack that is no cheaper per credit', () => {
    const v = packValues([{ id: '1', credits: 1, amount: 9 }, { id: '3', credits: 3, amount: 27 }, { id: '5', credits: 5, amount: 50 }]);
    expect(v.get('3')?.savePercent).toBeNull();
    expect(v.get('5')?.savePercent).toBeNull();
  });

  it("uses the store's own prices: rounding to a whole percent", () => {
    const v = packValues([{ id: '1', credits: 1, amount: 8.99 }, { id: '3', credits: 3, amount: 19.99 }]);
    expect(v.get('3')?.savePercent).toBe(26);
  });
});
