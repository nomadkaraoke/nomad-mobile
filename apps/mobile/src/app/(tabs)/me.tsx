import { getMe } from '@nomad/api-gen';
import { useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { colors, Screen, SignedOutPrompt, Skeleton, Tappable, Text } from '@nomad/ui';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';

import { openSignIn } from '../../auth/signInUi';
import { useAuth } from '../../auth/store';
import { displayCredits } from '../../credits/balance';
import { MeHome } from '../../me/MeHome';

/** The balance and the way to buy more, as one compact row at the end of Me (it was a headline and a pink button). */
function CreditsRow({ email }: { email: string }) {
  const t = useTranslations('account');
  const me = useQuery({ queryKey: ['me', email], queryFn: getMe });
  return (
    <View className="min-h-12 flex-row items-center justify-between gap-3 rounded-xl border border-border bg-card ps-4 pe-2">
      {me.data ? (
        <Text testID="me-credits" variant="bodyStrong" className="flex-1">
          {t('credits', { credits: displayCredits(me.data.credits) })}
        </Text>
      ) : (
        <View testID="me-credits-loading" className="flex-1">
          <Skeleton className="h-4 w-24" />
        </View>
      )}
      <Tappable testID="me-buy" accessibilityRole="button" onPress={() => router.push('/credits')} className="min-h-11 justify-center px-2">
        <Text className="font-semibold text-primary">{t('buyCredits')}</Text>
      </Tappable>
    </View>
  );
}

/**
 * Me: the singer's own collection (MeHome), ending at the stats and one credits row. Everything else (account,
 * notifications, language, the offline song list, help, sign out) is in Settings, behind the gear, which is there
 * signed out too.
 */
export default function MeScreen() {
  const t = useTranslations('account');
  const tSettings = useTranslations('settings');
  const state = useAuth((s) => s.state);
  const signedIn = state.status === 'signedIn';

  return (
    <Screen testID="me-screen" scroll>
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="screenTitle" className="flex-1">
          {t('title')}
        </Text>
        <Tappable
          testID="me-settings"
          accessibilityRole="button"
          accessibilityLabel={tSettings('title')}
          onPress={() => router.push('/me/settings')}
          className="h-11 w-11 items-center justify-center"
        >
          <Ionicons name="settings-outline" size={24} color={colors.text} />
        </Tappable>
      </View>
      {signedIn ? (
        <>
          <MeHome />
          <CreditsRow email={state.session.email} />
        </>
      ) : (
        <SignedOutPrompt
          testID="me-signed-out"
          title={t('signedOutTitle')}
          body={[t('signedOutHistory'), t('signedOutSetlists'), t('signedOutPicks')]}
          primary={{ testID: 'me-signin', label: t('signIn'), onPress: () => openSignIn('/me') }}
        />
      )}
    </Screen>
  );
}
