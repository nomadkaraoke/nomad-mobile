import { useTranslations } from '@nomad/i18n';
import { Stack } from 'expo-router';

import { JoinScreen } from '../../tonight/JoinScreen';

/** Join a Nomad night: `/tonight/join?t=<code>` (QR, link, typed code; spec §4.2). */
export default function TonightJoinRoute() {
  const t = useTranslations('tonight.join');
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <JoinScreen />
    </>
  );
}
