import { cancelRequest, changeRequest, KjboxError, submitRequest } from '@nomad/api-kjbox';
import { isolate, useTranslations } from '@nomad/i18n';
import { toast } from '@nomad/ui';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback } from 'react';

import { track } from '../../observability';
import { consentFields, loadNightConsent, serverNightConsent } from '../manage/NightConsent';
import { storedPhone } from '../manage/PhoneSheet';
import { useNightStore, type NomadNight } from '../nightStore';
import { nightKey } from '../nomad/queries';
import { errorCopy } from './errorCopy';
import { sourceFor, useRequestStore, type PendingRequest } from './requestStore';

/** Where a sent request (or a night that ended under it) goes back to: the night screen. */
export const NIGHT_ROUTE = '/tonight';

/** How long "Sent: {title}" and its Undo stay up (the web's Sent note: 15 s). */
export const SENT_TOAST_MS = 15_000;

/**
 * How a send ended. `error` is translated copy to show by the button that sent; null means the screen is already
 * leaving (the night ended under the request), so there is nothing to show.
 */
export type SendOutcome = { ok: true } | { ok: false; error: string | null };

// One send at a time, whichever button started it (a search row, a version, the song page): two taps in one frame
// both see stale React state, and a second tap on another row must not send a second song.
let inFlight = false;

/** Test hook: a send left in flight by a test that ended early. */
export const resetSendInFlight = () => {
  inFlight = false;
};

/**
 * One-tap Request (Andrew, 2026-10-29; the web singer page since kjbox v0.145): sends the pick with no confirm step.
 * One request per pick, idempotent on its client_request_id: `requestStore.pick` reuses the id of a send whose outcome
 * is unknown, so tapping the same row again after a timeout never makes a second request (Review Focus 3). A change
 * keeps the queue slot (POST /requests/{id}/change, A.39). On success the night queries are invalidated (never patched
 * with the partial response, A.85), the singer goes back to the night screen and a toast names the song for 15 s with
 * Undo, which cancels that request. A swap has no Undo: cancelling it would give up the place in line.
 */
export function useSendRequest(): (p: PendingRequest) => Promise<SendOutcome> {
  const t = useTranslations('tonight.request');
  const tManage = useTranslations('tonight.manage');
  const tAll = useTranslations();
  const queryClient = useQueryClient();

  return useCallback(
    async (p: PendingRequest): Promise<SendOutcome> => {
      if (inFlight) return { ok: false, error: null };
      const { active: night, userKey } = useNightStore.getState();
      if (night?.kind !== 'nomad') {
        // The night ended (night_changed, or ended elsewhere) while search was open: nothing can be sent to it.
        router.dismissTo(NIGHT_ROUTE);
        return { ok: false, error: null };
      }
      inFlight = true;
      const src = sourceFor(p.song, p.version);
      const title = isolate(p.song.title);
      const refresh = () => void queryClient.invalidateQueries({ queryKey: nightKey(night, userKey) });
      try {
        let sentId: number | null = null;
        if (p.mode === 'change' && p.replaces) {
          // Idempotent like submit (ruling E5-R9). A replay answers with the superseding request, whose id may differ
          // from the path id; nothing here relies on it (the night queries refetch).
          await changeRequest(night.code, p.replaces.id, { ...src, night_id: night.nightId, client_request_id: p.clientRequestId });
        } else {
          const friend = p.mode === 'friend' && p.friendName;
          // The phone kept on this device (ruling E6-R5): kjbox stores a phone only on requests. Never on a friend's.
          const phone = friend ? null : storedPhone(userKey);
          // Own requests carry the night-wide photo answer when the singer has given one (asked in Your songs now);
          // unknown is never sent (A.91); never on a friend's. The box's own answer (/me) wins over this device's.
          const media = friend ? {} : consentFields(loadNightConsent(userKey, night.nightId), serverNightConsent(queryClient, night, userKey));
          const res = await submitRequest(night.code, {
            ...src,
            night_id: night.nightId,
            client_request_id: p.clientRequestId,
            ...(friend ? { for_friend: true, friend_name: p.friendName } : {}),
            ...(phone ? { phone } : {}),
            ...media,
            ...(p.partners?.length ? { additional_singers: p.partners.map((name) => ({ name })) } : {}),
          });
          sentId = typeof res?.request?.id === 'number' ? res.request.id : null;
        }
        useRequestStore.getState().noteSend(p, 'settled');
        track('song_requested', { mode: p.mode });
        refresh();
        const message =
          p.mode === 'change'
            ? t('swapped', { title })
            : p.mode === 'friend' && p.friendName
              ? t('sentFriend', { name: isolate(p.friendName), title })
              : t('sent', { title });
        const undoId = sentId;
        toast.show({
          testID: 'tonight-sent-toast',
          message,
          duration: SENT_TOAST_MS,
          action:
            undoId == null
              ? undefined
              : {
                  testID: 'tonight-sent-undo',
                  label: t('undo'),
                  onPress: () => void undoSend(night, undoId, refresh, tManage('cancelled', { title }), (e) => tAll(errorCopy(e).key, errorCopy(e).values)),
                },
        });
        // Leaving search clears the pick and any change or friend mode (useRequestFlowScope).
        router.dismissTo(NIGHT_ROUTE);
        return { ok: true };
      } catch (e) {
        // Unknown outcome (it may have landed): tapping the same song again keeps this client_request_id.
        const ambiguous = !(e instanceof KjboxError) || e.unreachable || e.code === 'busy_retry' || e.code === 'internal';
        useRequestStore.getState().noteSend(p, ambiguous ? 'ambiguous' : 'settled');
        if (e instanceof KjboxError && e.code === 'night_changed') {
          // The host started a new night (A.89): this request can't land in it.
          useNightStore.getState().end();
          router.dismissTo(NIGHT_ROUTE);
          return { ok: false, error: null };
        }
        const c = errorCopy(e);
        return { ok: false, error: tAll(c.key, c.values) };
      } finally {
        inFlight = false;
      }
    },
    [queryClient, t, tManage, tAll],
  );
}

/** Undo on the Sent toast: cancels that request (the box has no other undo), then says so. */
async function undoSend(night: NomadNight, id: number, refresh: () => void, cancelled: string, failed: (e: unknown) => string): Promise<void> {
  try {
    await cancelRequest(night.code, id, night.nightId);
    toast.show({ testID: 'tonight-undo-toast', message: cancelled });
  } catch (e) {
    if (e instanceof KjboxError && e.code === 'night_changed') {
      useNightStore.getState().end();
      return;
    }
    toast.show({ testID: 'tonight-undo-toast', message: failed(e) });
  } finally {
    refresh();
  }
}
