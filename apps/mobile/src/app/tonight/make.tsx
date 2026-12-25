import { useTranslations } from '@nomad/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { parsePartners, TonightMake } from '../../tonight/make/TonightMake';

/**
 * Make on the spot inside Tonight (ruling E7-R1). Params: `artist` + `title` (search's pre-fill, E5) and `friend` (a
 * song for a friend) and `partners` (a JSON list of duet partners' names): they travel as params so the screen still
 * knows them when it is reopened from its own link after sign-in.
 */
export default function TonightMakeRoute() {
  const t = useTranslations('tonight.make');
  const { artist, title, friend, partners } = useLocalSearchParams<{ artist?: string; title?: string; friend?: string; partners?: string }>();
  const names = useMemo(() => parsePartners(partners), [partners]);
  return (
    <>
      <Stack.Screen options={{ title: t('title') }} />
      <TonightMake artist={artist ?? ''} title={title ?? ''} friend={friend || undefined} partners={names} />
    </>
  );
}
