/** "$6" for whole-unit per-credit prices, "$8.33" otherwise (in the currency's own minor digits: "¥600"). */
export const formatEach = (each: number, currency: string, locale: string) => {
  const digits = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(each) ? 0 : digits,
    maximumFractionDigits: digits,
  }).format(each);
};

export type PackPrice = { id: string; credits: number; amount: number };

/**
 * What each credit costs in every pack, and the saving against buying credits one at a time. Computed from the
 * prices on screen (the store's own, or the web's), so it is right in any currency. No saving is claimed when the
 * 1-credit pack isn't on sale here, or when a pack is no cheaper per credit.
 */
export function packValues(packs: PackPrice[]): Map<string, { each: number; savePercent: number | null }> {
  const single = packs.find((p) => p.credits === 1 && p.amount > 0);
  return new Map(
    packs.map((p) => {
      const each = p.amount / p.credits;
      const percent = single && p.credits > 1 ? Math.round((1 - each / single.amount) * 100) : 0;
      return [p.id, { each, savePercent: percent > 0 ? percent : null }];
    }),
  );
}
