import { useTranslations } from '@nomad/i18n';
import { Button, Text } from '@nomad/ui';
import { View } from 'react-native';

/** Signed out, above the popular list: what signing in gets you, then the way in. */
export function SignInCard({ onSignIn }: { onSignIn: () => void }) {
  const t = useTranslations('discover');
  return (
    <View testID="discover-signin-card" className="gap-2 rounded-xl border border-border bg-card p-3">
      <Text variant="subtitle">{t('signInCardTitle')}</Text>
      <Text variant="muted">{t('signInCardBody')}</Text>
      <Button testID="discover-signin" label={t('signInCardAction')} onPress={onSignIn} />
    </View>
  );
}
