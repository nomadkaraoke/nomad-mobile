import { isolate, useTranslations } from '@nomad/i18n';
import { Ionicons } from '@expo/vector-icons';
import { colors, GoogleLogo, Screen, SocialButton, Tappable, Text, TextField } from '@nomad/ui';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useShowRelayNote } from '../../auth/relayNote';
import { isApplePrivateRelay, signInReason, type SignInReason } from '../../auth/signInReason';
import { finishSignIn, useSignInErrorText, type SignInParams } from '../../auth/signInUi';
import { appleAvailable, signInWithApple, signInWithGoogle, type SocialResult } from '../../auth/social';
import { useAuth } from '../../auth/store';
import { fakeSocialEnabled } from '../../config';
import { holdRelayNoteForQuiz } from '../../discover/quizAutoOpen';
import { isFreshIntent, useMakeIntent } from '../../make/intentStore';

const PRIVACY_URL = 'https://nomadkaraoke.com/privacy';

/** Title and body keys per reason (`makeSong` takes the song's title). */
const COPY: Record<SignInReason, { title: string; body: string }> = {
  makeSong: { title: 'sheetTitle', body: 'sheetBody' },
  make: { title: 'reason.makeTitle', body: 'sheetBody' },
  tonight: { title: 'reason.tonightTitle', body: 'reason.tonightBody' },
  picks: { title: 'reason.picksTitle', body: 'reason.picksBody' },
  me: { title: 'reason.meTitle', body: 'reason.meBody' },
  credits: { title: 'reason.creditsTitle', body: 'reason.creditsBody' },
  generic: { title: 'sheetTitleGeneric', body: 'reason.genericBody' },
};

/**
 * The sign-in sheet: Apple (iOS, first, as Apple asks), Google, or email. Opened by the make flow with
 * returnTo=/make/new. Provider buttons follow each provider's branding for dark backgrounds.
 */
export default function SignInSheet() {
  const t = useTranslations('signIn');
  const errorText = useSignInErrorText();
  const { returnTo } = useLocalSearchParams<SignInParams>();
  const intent = useMakeIntent((s) => s.intent);
  const signInWithSession = useAuth((s) => s.signInWithSession);
  const [showApple, setShowApple] = useState(false);
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [fakeEmail, setFakeEmail] = useState('');
  const fake = fakeSocialEnabled();
  const showRelayNote = useShowRelayNote();
  const hasSong = isFreshIntent(intent);
  const copy = COPY[signInReason(returnTo, hasSong)];
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  useEffect(() => {
    let live = true;
    // Fake mode shows Apple everywhere so E2E can drive the fake Apple path on Android too.
    void (fake ? Promise.resolve(true) : appleAvailable()).then((ok) => live && setShowApple(ok));
    return () => {
      live = false;
    };
  }, [fake]);

  const social = async (provider: 'google' | 'apple', run: (o: { fakeEmail: string }) => Promise<SocialResult>) => {
    setBusy(provider);
    setError(undefined);
    try {
      const result = await run({ fakeEmail });
      if (result === 'cancelled') return;
      await signInWithSession(result, provider);
      finishSignIn(returnTo);
      // Only for the people it applies to, once they have chosen to hide their email (not a caveat on the sheet).
      // After a sign-in from Discover's card the quiz may open over the toast, so Discover shows it instead.
      if (provider === 'apple' && isApplePrivateRelay(result.email) && !holdRelayNoteForQuiz(returnTo)) showRelayNote();
    } catch (e) {
      setError(errorText(e, provider));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen testID="signin-sheet" scroll bottomInset>
      <View className="flex-row items-start gap-2">
        <Text variant="title" testID="signin-title" className="flex-1">
          {hasSong && intent ? t(copy.title, { title: isolate(intent.title) }) : t(copy.title)}
        </Text>
        <Tappable
          testID="signin-close"
          accessibilityRole="button"
          accessibilityLabel={t('close')}
          onPress={close}
          className="-me-2 -mt-1 h-11 w-11 items-center justify-center rounded-full"
        >
          <Ionicons name="close" size={24} color={colors.muted} />
        </Tappable>
      </View>
      <Text variant="muted" testID="signin-body">
        {t(copy.body)}
      </Text>
      {fake ? (
        <TextField
          testID="signin-fake-email"
          label={t('fakeEmailLabel')}
          value={fakeEmail}
          onChangeText={setFakeEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
      ) : null}
      {showApple ? (
        <SocialButton
          testID="signin-apple"
          variant="apple"
          label={t('apple')}
          icon={<Ionicons name="logo-apple" size={22} color="#000000" />}
          onPress={() => void social('apple', signInWithApple)}
          loading={busy === 'apple'}
          disabled={busy !== null}
        />
      ) : null}
      <SocialButton
        testID="signin-google"
        variant="google"
        label={t('google')}
        icon={<GoogleLogo size={20} />}
        onPress={() => void social('google', signInWithGoogle)}
        loading={busy === 'google'}
        disabled={busy !== null}
      />
      <View className="flex-row items-center gap-3 py-1">
        <View className="h-px flex-1 bg-border" />
        <Text variant="muted">{t('or')}</Text>
        <View className="h-px flex-1 bg-border" />
      </View>
      <SocialButton
        testID="signin-email-start"
        variant="outline"
        label={t('email')}
        icon={<Ionicons name="mail-outline" size={20} color="#F4F4F5" />}
        disabled={busy !== null}
        onPress={() => router.replace({ pathname: '/sign-in/email', params: returnTo ? { returnTo } : {} })}
      />
      {error ? (
        <Text testID="signin-error" variant="error">
          {error}
        </Text>
      ) : null}
      <Tappable
        testID="signin-privacy"
        accessibilityRole="link"
        onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_URL)}
        className="min-h-11 justify-center self-center"
      >
        <Text variant="muted" className="underline">
          {t('privacy')}
        </Text>
      </Tappable>
    </Screen>
  );
}
