import { useTranslations } from '@nomad/i18n';
import { Redirect, Stack } from 'expo-router';

import { TipsRouteScreen } from '../../tonight/manage/TipsScreen';
import { tipsAvailable } from '../../tonight/manage/tipsAvailable';

/** Tip the host at tonight's Nomad night (spec §4.1 Tips). Not on iOS yet: a link there goes back to Tonight. */
export default function TonightTipsRoute() {
  const t = useTranslations('tonight.manage.tips');
  if (!tipsAvailable()) return <Redirect href="/tonight" />;
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <TipsRouteScreen />
    </>
  );
}
