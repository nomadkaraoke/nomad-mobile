import { useTranslations } from '@nomad/i18n';
import { Text } from '@nomad/ui';

import { creditsNeeded, DEFAULT_COST } from './balance';

/**
 * Shown wherever a balance below zero blocks a new video: why it is negative, and how many credits clear it.
 * Renders nothing for a balance of zero or more.
 */
export function NegativeBalanceNote({ balance, cost = DEFAULT_COST, testID }: { balance: number; cost?: number; testID: string }) {
  const t = useTranslations('credits');
  if (balance >= 0) return null;
  return (
    <Text testID={testID} variant="muted" className="text-gold">
      {t('negativeBalance', { balance, needed: creditsNeeded(balance, cost) })}
    </Text>
  );
}
