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
  // Sung songs count too (`allSongs`): the row toggle waits for this answer, so with only sung songs left and no
  // card, a singer who skipped the question had no way to answer it.
  if (!m || !m.askConsent || m.readOnly || ![...songs, ...m.allSongs].some(showsConsent)) return null;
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
  // The answer tapped while another was on its way: the LAST answer is the one the box must end up with.
  const queued = useRef<{ next: NightConsent; finish: boolean } | null>(null);
  // What the box last accepted from this card: a failed save shows this again, never an answer that wasn't saved.
  const saved = useRef<NightConsent>({});
  const [saving, setSaving] = useState(false);

  const serverAnswered = m.profile?.photo_consent === 'yes' || m.profile?.photo_consent === 'no';
  // A yes keeps the card up for the handle until Done, even once /me carries the answer.
  const askingHandle = value.consent === 'yes' && !done;
  // Never hidden mid-save: /me may already carry the first answer while a later one is still going out.
  if (done || answeredBefore || (serverAnswered && !askingHandle && !saving)) return null;

  const send = async (first: NightConsent, firstFinish: boolean) => {
    if (inFlight.current) {
      queued.current = { next: first, finish: firstFinish };
      return;
    }
    inFlight.current = true;
    setSaving(true);
    let job: { next: NightConsent; finish: boolean } | null = { next: first, finish: firstFinish };
    try {
      while (job) {
        const { next, finish } = job;
        const handle = next.consent === 'yes' ? sanitizeInstagram(next.instagram) : '';
        let failure: unknown = null;
        try {
          await updateMe(m.night.code, { photo_consent: next.consent, ...(handle ? { instagram: handle } : {}), night_id: m.night.nightId });
          saveNightConsent(m.userKey, m.night.nightId, next);
          saved.current = next;
        } catch (e) {
          failure = e ?? new Error('failed');
        }
        job = queued.current;
        queued.current = null;
        // A newer answer is waiting: it decides how this ends.
        if (job) continue;
        if (failure) {
          // Done on a typed handle keeps what was typed; a failed yes / no goes back to the last saved answer.
          if (!(finish && next.consent === 'yes')) setValue(saved.current);
          const c = errorCopy(failure);
          m.notify(
            failure instanceof KjboxError && !failure.unreachable && failure.code === 'rate_limited' ? tAll(c.key, c.values) : tAll('tonight.manage.consent.failed'),
            'error',
          );
        } else if (finish) {
          setDone(true);
        }
      }
    } finally {
      inFlight.current = false;
      queued.current = null;
      setSaving(false);
      invalidate();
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
