import { KjboxError, updateMe, type Song } from '@nomad/api-kjbox';
import { useTranslations } from '@nomad/i18n';
import { Button } from '@nomad/ui';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { errorCopy } from '../request/errorCopy';
import { showsConsent } from './ConsentToggle';
import { loadNightConsent, NightConsentQuestion, sanitizeInstagram, saveNightConsent, type NightConsent } from './NightConsent';
import { useInvalidateNight, useManage, type ManageContextValue } from './SongActions';

/**
 * The once-per-night photo question, in Your songs (it was on the confirm step until Request became one tap; the web
 * moved it to My songs in kjbox v0.145). Shown only when the host asks, the singer has a song of their own tonight and
 * neither the box nor this phone has an answer. The answer goes to the box at once (PUT /me), so it covers the songs
 * already requested; a yes then offers the optional Instagram handle. Optional throughout: it never blocks anything.
 */
export function NightConsentCard({ songs }: { songs: Song[] }) {
  const m = useManage();
  if (!m || !m.askConsent || m.readOnly || !songs.some(showsConsent)) return null;
  return <Card key={`${m.userKey ?? 'anon'}:${m.night.nightId}`} m={m} />;
}

function Card({ m }: { m: ManageContextValue }) {
  const t = useTranslations('tonight.manage.nightConsent');
  const tAll = useTranslations();
  const invalidate = useInvalidateNight(m.night, m.userKey);
  // Answered before this screen opened (here, or on the web): nothing to ask.
  const [answeredBefore] = useState(() => loadNightConsent(m.userKey, m.night.nightId).consent !== undefined);
  const [value, setValue] = useState<NightConsent>({});
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);

  const serverAnswered = m.profile?.photo_consent === 'yes' || m.profile?.photo_consent === 'no';
  // A yes keeps the card up for the handle until Done, even once /me carries the answer.
  const askingHandle = value.consent === 'yes' && !done;
  if (done || answeredBefore || (serverAnswered && !askingHandle)) return null;

  const send = async (next: NightConsent, finish: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    const handle = next.consent === 'yes' ? sanitizeInstagram(next.instagram) : '';
    try {
      await updateMe(m.night.code, { photo_consent: next.consent, ...(handle ? { instagram: handle } : {}), night_id: m.night.nightId });
      saveNightConsent(m.userKey, m.night.nightId, next);
      if (finish) setDone(true);
      invalidate();
    } catch (e) {
      if (!finish) setValue({});
      const c = errorCopy(e);
      m.notify(e instanceof KjboxError && !e.unreachable && e.code === 'rate_limited' ? tAll(c.key, c.values) : tAll('tonight.manage.consent.failed'), 'error');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const change = (next: NightConsent) => {
    const answered = next.consent !== value.consent;
    setValue(next);
    // The yes / no tap saves at once; typing the handle waits for Done.
    if (answered && next.consent) void send(next, next.consent === 'no');
  };

  return (
    <View className="gap-2">
      <NightConsentQuestion value={value} onChange={change} />
      {askingHandle ? (
        <Button testID="tonight-night-consent-done" variant="secondary" label={t('done')} loading={saving} onPress={() => void send(value, true)} />
      ) : null}
    </View>
  );
}
