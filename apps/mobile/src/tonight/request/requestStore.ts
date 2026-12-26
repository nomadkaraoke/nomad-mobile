import type { SearchSong, SearchVersion, SubmitRequest } from '@nomad/api-kjbox';
import { randomUUID } from 'expo-crypto';
import { useEffect } from 'react';
import { create } from 'zustand';

import { useNightStore } from '../nightStore';

/** new = a request; change = swap one of my songs, keeping its queue slot (A.39); friend = a song for someone else (A.10). */
export type RequestMode = 'new' | 'change' | 'friend';

/** The song a change replaces (shown as "Replacing {title}"). */
export type Replaces = { id: number; title: string };

export type PendingRequest = {
  song: SearchSong;
  /** A concrete version, or 'auto' = kj_pick with every version (the box binds the best, A.20, A.24). */
  version: SearchVersion | 'auto';
  mode: RequestMode;
  replaces?: Replaces;
  friendName?: string;
  /** The Nomad night this pick is for; part of the signature, so a later night never reuses an ambiguous send's id. */
  nightId?: string;
  /** Duet partners (up to 3); part of the signature, so other partners never reuse an ambiguous send's id. */
  partners?: string[];
  /** Idempotency key: minted when the singer taps Request; the same pick after an unknown outcome reuses it (Review Focus 3). */
  clientRequestId: string;
  /** What the singer typed. */
  searched?: string;
};

type RequestStore = {
  /** The flow the singer is in before a song is picked. */
  mode: RequestMode;
  replaces?: Replaces;
  friendName?: string;
  /**
   * Duet partners chosen on the search screen before a song is picked (up to 3): every pick of this flow carries
   * them. Never on a change (the change body has no singers; the song keeps its own).
   */
  partners: string[];
  /** The last picked song: what the one-tap Request sent, or is sending. */
  pending: PendingRequest | null;
  /**
   * The last send whose outcome is unknown (unreachable, busy_retry, internal): it may have landed. Re-picking the
   * same song and version reuses its client_request_id so the box dedupes it. Kept across clear() (the singer may
   * back out and come back); forgotten after a send that clearly succeeded or failed.
   */
  ambiguous: { signature: string; clientRequestId: string } | null;
  startChange(replaces: Replaces): void;
  startFriend(name: string): void;
  /** Picks a song: a fresh client_request_id for this send, or the ambiguous send's when it is the same pick. */
  pick(song: SearchSong, version: SearchVersion | 'auto', searched?: string): PendingRequest;
  /** Forgets the pending pick and any change/friend mode (leaving search, A.39). */
  clear(): void;
  /** Sets the flow's duet partners. They are part of a pick's signature, so other partners never reuse an ambiguous send's id. */
  setPartners(names: string[]): void;
  /** Records how the pending pick's send ended: 'ambiguous' (may have landed) or 'settled' (it did, or clearly didn't). */
  noteSend(p: PendingRequest, outcome: 'ambiguous' | 'settled'): void;
};

/** Same request = same night, mode, target and song/source (kj_pick by song, not by its version snapshot). */
export function requestSignature(p: Pick<PendingRequest, 'song' | 'version' | 'mode' | 'replaces' | 'friendName' | 'partners' | 'nightId'>): string {
  const { song_artist, song_title, source_type, source_ref } = sourceFor(p.song, p.version);
  const partners = (p.partners ?? []).map((n) => n.trim().toLocaleLowerCase()).sort();
  return JSON.stringify([p.nightId ?? null, p.mode, p.replaces?.id ?? null, p.friendName ?? null, song_artist, song_title, source_type, source_ref, partners]);
}

/** A UUID v4 (expo-crypto, with a Math.random fallback where the native module is missing). */
export function newRequestId(): string {
  try {
    const id: unknown = randomUUID();
    if (typeof id === 'string' && id) return id;
  } catch {
    // fall through
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

export const useRequestStore = create<RequestStore>((set, get) => ({
  mode: 'new',
  partners: [],
  pending: null,
  ambiguous: null,
  startChange(replaces) {
    set({ mode: 'change', replaces, friendName: undefined, partners: [], pending: null });
  },
  startFriend(name) {
    set({ mode: 'friend', friendName: name.trim(), replaces: undefined, pending: null });
  },
  pick(song, version, searched) {
    const { mode, replaces, friendName, partners, ambiguous } = get();
    const active = useNightStore.getState().active;
    const target = {
      ...(active?.kind === 'nomad' ? { nightId: active.nightId } : {}),
      song,
      version,
      mode,
      ...(mode === 'change' && replaces ? { replaces } : {}),
      ...(mode === 'friend' && friendName ? { friendName } : {}),
      ...(mode !== 'change' && partners.length ? { partners } : {}),
    };
    const reuse = ambiguous && ambiguous.signature === requestSignature(target) ? ambiguous.clientRequestId : null;
    const pending: PendingRequest = { ...target, clientRequestId: reuse ?? newRequestId(), ...(searched ? { searched } : {}) };
    set({ pending });
    return pending;
  },
  setPartners(names) {
    set({ partners: names });
  },
  clear() {
    set({ mode: 'new', replaces: undefined, friendName: undefined, partners: [], pending: null });
  },
  noteSend(p, outcome) {
    set({ ambiguous: outcome === 'ambiguous' ? { signature: requestSignature(p), clientRequestId: p.clientRequestId } : null });
  },
}));

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The song + source part of a submit/change body, as the web builds it (sing.js pickSpecificVersion / pickKjChoice). */
export type SourceFields = Pick<SubmitRequest, 'song_artist' | 'song_title' | 'source_type' | 'source_ref' | 'source_meta'>;

export function sourceFor(song: SearchSong, version: SearchVersion | 'auto'): SourceFields {
  const base = { song_artist: song.artist, song_title: song.title };
  if (version === 'auto') {
    // kj_pick carries every version; the box keeps the best 50 (ruling E5-R2, A.24).
    return {
      ...base,
      source_type: 'kj_pick',
      source_ref: null,
      source_meta: { group_key: song.key, version_count: song.version_count ?? song.versions.length, versions: song.versions },
    };
  }
  if (version.source === 'local') {
    const local = obj(version.local);
    return {
      song_artist: str(local.artist) || song.artist,
      song_title: str(local.title) || song.title,
      source_type: 'local',
      source_ref: str(local.path),
    };
  }
  const kn = obj(version.kn);
  const divebar = obj(kn.divebar);
  if (str(divebar.file_id)) {
    return {
      ...base,
      source_type: 'divebar',
      source_ref: str(divebar.file_id),
      source_meta: { brand_code: kn.brand_code, disc_id: divebar.drive_path, format: divebar.format },
    };
  }
  return { ...base, source_type: 'kn', source_ref: str(kn.youtube_url) || str(kn.url), source_meta: { brand_code: kn.brand_code } };
}

/** What Request on a song's row picks: the one version of a single-version song, else the auto-pick. */
export const defaultChoice = (song: SearchSong): SearchVersion | 'auto' =>
  song.versions.length === 1 && song.versions[0] ? song.versions[0] : 'auto';

/** After the search screen is removed, the flow is cleared this much later (unless another search screen took over). */
export const FLOW_LEAVE_GRACE_MS = 300;
let flowMounted = 0;

/**
 * Call in the search screen. Leaving it (back to the night, a sent request) clears the pick, the duet partners and
 * any change or friend mode, so an abandoned change can't misroute a later request (A.39, ruling E5-R4). "Leaving"
 * is the screen being removed, not losing focus: a screen pushed over search (Make it, the sign-in sheet) is part of
 * the same flow, and on Back the singer must still be picking for the friend, or replacing the same song.
 */
export function useRequestFlowScope(): void {
  useEffect(() => {
    flowMounted += 1;
    return () => {
      flowMounted -= 1;
      setTimeout(() => {
        if (flowMounted === 0) useRequestStore.getState().clear();
      }, FLOW_LEAVE_GRACE_MS);
    };
  }, []);
}
