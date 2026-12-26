import { ApiError } from '@nomad/api-decide';
import { create, type StoreApi, type UseBoundStore } from 'zustand';

import { useAuth } from '../auth/store';
import { userKeyFor } from '../auth/userKey';
import { appStorage } from '../storage';

/**
 * A generic per-account write outbox: FIFO, one item per `key` (a later write is merged into the queued one, keeping
 * the first insertion's position), persisted in MMKV per user, one flush at a time. A transient failure backs off, a
 * 401 stops the flush (retried after sign-in or on the next trigger), a permanent error drops the item.
 * A write coalesced while its predecessor is in flight is never lost: items carry a rev, and a successful send
 * removes the item only if its rev is unchanged.
 */
export type OutboxConfig<I extends { key: string }> = {
  storageKey: (userKey: string) => string;
  /** Sends one item; what it resolves to is handed to `onSent`. */
  send: (item: I) => Promise<unknown>;
  /**
   * Optional: a send succeeded (the account is still the owner). Runs BEFORE the item leaves the queue, so a cache
   * updated here never leaves a gap where neither the queue nor the cache has the write. Errors are swallowed.
   */
  onSent?: (item: I & { rev: number }, result: unknown, userKey: string) => void;
  /** Optional: a permanent error dropped this item (the account is still the owner), so its optimistic UI can roll back. Errors are swallowed. */
  onDropped?: (item: I & { rev: number }, error: unknown, userKey: string) => void;
  /** Merge `next` into the `queued` item for the same key. `null` drops the queued item (nothing to send). */
  merge: (queued: I & { attempted?: boolean }, next: I) => I | null;
  isPermanent: (e: unknown) => boolean;
  backoff: (attempts: number) => number;
  /** Optional: validate / upgrade a persisted raw item (return null to discard it). */
  parse?: (raw: unknown) => I | null;
};

/** `attempted`: a send of this key has started (it may have committed server-side even if it errored). */
type Stored<I> = I & { rev: number; attempted?: boolean };

export type OutboxStore<I extends { key: string }> = {
  userKey: string | null;
  items: Stored<I>[];
  /** Consecutive transient failures (drives the backoff). */
  attempts: number;
  /** When the next backoff retry fires (ms epoch), or null. */
  retryAt: number | null;
  /** Writes the server has accepted this session. */
  synced: number;
  enqueue(item: I): void;
  /** Queues a write for `userKey` even when that account is no longer signed in (a delete held for Undo across a sign-out). Never touches another account's queue. */
  enqueueFor(userKey: string, item: I): void;
  /** Sends the queue in order; resolves when it is empty, blocked (401 / transient error) or the user changed. */
  flush(): Promise<void>;
  rehydrate(email: string | null): void;
  /** Empties the current user's queue (memory and storage). */
  clear(): void;
  /** Removes a user's persisted queue (used to purge the previous owner's unsent items). */
  purge(userKey: string): void;
};

export type OutboxHook<I extends { key: string }> = UseBoundStore<StoreApi<OutboxStore<I>>> & {
  /** The MMKV key holding a user's queue. */
  storageKeyFor(userKey: string): string;
  /** Test hook: waits for the running flush (if any). */
  idle(): Promise<void>;
  /** Also told about every successful send (after `onSent`); returns an unsubscribe. */
  addSentListener(fn: NonNullable<OutboxConfig<I>['onSent']>): () => void;
  /** Told about every item dropped for a permanent error (after `onDropped`); returns an unsubscribe. */
  addDroppedListener(fn: NonNullable<OutboxConfig<I>['onDropped']>): () => void;
};

const emailOf = (): string | null => {
  const s = useAuth.getState().state;
  return s.status === 'signedIn' ? s.session.email : null;
};

export function createOutbox<I extends { key: string }>(cfg: OutboxConfig<I>): OutboxHook<I> {
  let rev = 0;
  let flushing: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: { key: string; rev: number } | null = null;
  const listeners = new Set<NonNullable<OutboxConfig<I>['onSent']>>();
  const notifySent = (item: Stored<I>, result: unknown, owner: string) => {
    for (const fn of [cfg.onSent, ...listeners]) {
      try {
        fn?.(item, result, owner);
      } catch (e) {
        console.warn(`[outbox] onSent failed for ${item.key}: ${String(e)}`);
      }
    }
  };
  const droppedListeners = new Set<NonNullable<OutboxConfig<I>['onDropped']>>();
  const notifyDropped = (item: Stored<I>, error: unknown, owner: string) => {
    for (const fn of [cfg.onDropped, ...droppedListeners]) {
      try {
        fn?.(item, error, owner);
      } catch (err) {
        console.warn(`[outbox] onDropped failed for ${item.key}: ${String(err)}`);
      }
    }
  };
  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const load = (userKey: string | null): Stored<I>[] => {
    if (!userKey) return [];
    let out: Stored<I>[] = [];
    try {
      const raw = appStorage.getString(cfg.storageKey(userKey));
      const v: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(v)) {
        for (const x of v) {
          if (!x || typeof x !== 'object') continue;
          const parsed = cfg.parse ? cfg.parse(x) : (x as I);
          if (!parsed || typeof parsed.key !== 'string') continue;
          const r = (x as { rev?: unknown }).rev;
          out.push({ ...parsed, rev: typeof r === 'number' ? r : 0 });
        }
      }
    } catch {
      out = [];
    }
    // The counter must stay above every stored rev, so a persisted item and a write coalesced onto it never share one.
    for (const i of out) if (i.rev > rev) rev = i.rev;
    return out;
  };

  /** `items` with `item` coalesced onto a queued write for the same key (or appended); null when nothing changes. */
  const coalesce = (queue: Stored<I>[], item: I): Stored<I>[] | null => {
    const items = [...queue];
    const i = items.findIndex((x) => x.key === item.key);
    const prev = i >= 0 ? items[i] : undefined;
    if (prev) {
      const { rev: _r, ...queued } = prev;
      const merged = cfg.merge(queued as unknown as I & { attempted?: boolean }, item);
      if ((merged as unknown) === (queued as unknown)) return null;
      const sending = inFlight?.key === item.key;
      if (merged === null && !sending) {
        items.splice(i, 1);
      } else {
        // A send already in flight cannot be recalled: keep a follow-up so it reaches the server.
        const { attempted: _a, ...rest } = (merged ?? item) as Stored<I>;
        items[i] = { ...(rest as unknown as I), rev: ++rev, ...(prev.attempted ? { attempted: true } : {}) };
      }
    } else {
      items.push({ ...item, rev: ++rev });
    }
    return items;
  };

  const store = create<OutboxStore<I>>((set, get) => {
    const persist = (items: Stored<I>[]) => {
      const { userKey } = get();
      if (!userKey) return;
      if (items.length) appStorage.set(cfg.storageKey(userKey), JSON.stringify(items));
      else appStorage.remove(cfg.storageKey(userKey));
      set({ items });
    };
    const without = (head: Stored<I>) => get().items.filter((i) => !(i.key === head.key && i.rev === head.rev));

    async function run(owner: string): Promise<void> {
      for (;;) {
        if (get().userKey !== owner) return; // account changed mid-flush: never send or touch the other queue
        const head = get().items[0];
        if (!head) return;
        inFlight = { key: head.key, rev: head.rev };
        if (!head.attempted) {
          persist(get().items.map((i) => (i.key === head.key && i.rev === head.rev ? { ...i, attempted: true } : i)));
          head.attempted = true;
        }
        let result: unknown;
        try {
          result = await cfg.send(head);
        } catch (e) {
          inFlight = null;
          if (get().userKey !== owner) return;
          if (cfg.isPermanent(e)) {
            const detail = e instanceof ApiError ? `${e.status} ${String(e.detail)}` : String(e);
            console.warn(`[outbox] dropped ${head.key}: ${detail}`);
            persist(without(head));
            notifyDropped(head, e, owner);
            continue;
          }
          if (e instanceof ApiError && e.status === 401) return;
          const attempts = get().attempts + 1;
          const delay = cfg.backoff(attempts);
          clearTimer();
          timer = setTimeout(() => {
            timer = null;
            void get().flush();
          }, delay);
          set({ attempts, retryAt: Date.now() + delay });
          return;
        }
        inFlight = null;
        if (get().userKey !== owner) return;
        notifySent(head, result, owner);
        set({ attempts: 0, retryAt: null, synced: get().synced + 1 });
        // Coalesced while in flight (a newer rev): kept, sent again with the merged value.
        persist(without(head));
      }
    }

    const initialKey = emailOf() ? userKeyFor(emailOf()!) : null;
    return {
      userKey: initialKey,
      items: load(initialKey),
      attempts: 0,
      retryAt: null,
      synced: 0,

      enqueue(item) {
        if (!get().userKey) return;
        const items = coalesce(get().items, item);
        if (!items) return; // nothing changed (the write was dropped)
        persist(items);
        void get().flush();
      },

      enqueueFor(userKey, item) {
        if (get().userKey === userKey) return get().enqueue(item);
        // Not the signed-in account (it signed out first): its stored queue only, sent when it signs back in.
        const items = coalesce(load(userKey), item);
        if (!items) return;
        if (items.length) appStorage.set(cfg.storageKey(userKey), JSON.stringify(items));
        else appStorage.remove(cfg.storageKey(userKey));
      },

      flush() {
        const owner = get().userKey;
        if (!owner || flushing) return flushing ?? Promise.resolve();
        clearTimer();
        set({ retryAt: null });
        flushing = run(owner).finally(() => {
          flushing = null;
          // The account changed mid-flush: the new user's queue gets its own flush.
          const now = get().userKey;
          if (now && now !== owner) void get().flush();
        });
        return flushing;
      },

      rehydrate(email) {
        clearTimer();
        const userKey = email ? userKeyFor(email) : null;
        set({ userKey, items: load(userKey), attempts: 0, retryAt: null });
      },

      purge(userKey) {
        appStorage.remove(cfg.storageKey(userKey));
        if (get().userKey === userKey) {
          clearTimer();
          set({ items: [], attempts: 0, retryAt: null });
        }
      },

      clear() {
        clearTimer();
        const { userKey } = get();
        if (userKey) appStorage.remove(cfg.storageKey(userKey));
        set({ items: [], attempts: 0, retryAt: null });
      },
    };
  });

  // Account switch: the new user's queue (or none), never the previous one's; then try to send it.
  useAuth.subscribe((s) => {
    const email = s.state.status === 'signedIn' ? s.state.session.email : null;
    const want = email ? userKeyFor(email) : null;
    if (want !== store.getState().userKey) {
      store.getState().rehydrate(email);
      if (want) void store.getState().flush();
    }
  });

  return Object.assign(store, {
    storageKeyFor: cfg.storageKey,
    idle: (): Promise<void> => flushing ?? Promise.resolve(),
    addSentListener: (fn: NonNullable<OutboxConfig<I>['onSent']>) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    addDroppedListener: (fn: NonNullable<OutboxConfig<I>['onDropped']>) => {
      droppedListeners.add(fn);
      return () => void droppedListeners.delete(fn);
    },
  });
}
