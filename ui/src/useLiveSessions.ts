import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatEvent, ProviderChange, SessionsResponse } from '@shared/types';
import * as api from './api';
import { notificationsEnabled } from './notify';
import { applyEvents, baseline, loadUnread, markSeen, prune, saveUnread, type UnreadState } from './unread';

export type PendingMessage = {
  id: string;
  text: string;
  ts: string;
  /** Set once the message could not be delivered (left the hub queue without an event, or the session dropped). */
  failed?: boolean;
  /** When a session list fetched while idle after the send first lacked this id (starts the grace window). */
  leftAt?: number;
  /** Sent or marked "send now" (spec 2026-12-02-send-now): delivered into the running turn. */
  now?: boolean;
};

/** After the id leaves pendingAppMessageIds the matching user event normally arrives within this window. */
export const GRACE_MS = 5000;

const tsOf = (iso: string) => {
  const n = Date.parse(iso);
  return Number.isNaN(n) ? 0 : n;
};

const MAX_DELAY = 10_000;

/** Reconnect delay for the nth consecutive failure: 1 s, 2 s, 4 s ... capped at 10 s. */
export const nextDelay = (attempt: number): number => Math.min(1000 * 2 ** attempt, MAX_DELAY);

/**
 * A hub that stays unreachable this long is taken as gone for good (a new one may listen on another port,
 * with another token): the page ends like on a token loss, "this window can be closed", instead of
 * retrying forever behind a stale list (spec 2026-11-27-old-window-after-update).
 */
export const LOST_MS = 2 * 60_000;

/** Replaces events with the same id (in place) or appends them, then orders by ts (stable). */
export function mergeEvents(current: ChatEvent[], incoming: ChatEvent[]): ChatEvent[] {
  const out = current.slice();
  const index = new Map(out.map((e, i) => [e.id, i]));
  for (const e of incoming) {
    const at = index.get(e.id);
    if (at === undefined) {
      index.set(e.id, out.length);
      out.push(e);
    } else {
      out[at] = e;
    }
  }
  return out.sort((a, b) => tsOf(a.ts) - tsOf(b.ts));
}

const appIds = (events: ChatEvent[]) =>
  new Set(events.flatMap((e) => (e.kind === 'user' && e.appMessageId ? [e.appMessageId] : [])));

type Session = SessionsResponse['connected'][number];

/**
 * The session to show once `gone` left the list: the nearest one after it in `before` (the list that still
 * had it) that `now` lists, else the nearest one before it, else the first of `now`, else none.
 */
export function neighbourOf(before: Session[], gone: string, now: Session[]): string | null {
  const at = Math.max(before.findIndex((s) => s.sessionId === gone), 0);
  const order = before.map((s) => s.sessionId).filter((id) => id !== gone);
  const live = new Set(now.map((s) => s.sessionId));
  const after = order.slice(at).find((id) => live.has(id));
  const prior = order.slice(0, at).reverse().find((id) => live.has(id));
  return after ?? prior ?? now[0]?.sessionId ?? null;
}

export function useLiveSessions() {
  const [data, setData] = useState<SessionsResponse>({ connected: [], others: [] });
  const [eventsById, setEventsById] = useState<Record<string, ChatEvent[]>>({});
  const [pending, setPendingState] = useState<Record<string, PendingMessage[]>>({});
  const [unread, setUnread] = useState<UnreadState>(loadUnread);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /**
   * The conversation open beside the selected one (side-by-side conversations): loaded and kept like the selected
   * one; its replies count as seen while it shows (`besideShown`; a narrow window shows only the selected one).
   */
  const [besideId, setBesideId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  /** The sessions whose conversation is being read from the hub. */
  const [loadingIds, setLoadingIds] = useState<Record<string, true>>({});
  const setLoadingOf = useCallback((sid: string, on: boolean) => {
    setLoadingIds((cur) => {
      if (Boolean(cur[sid]) === on) return cur;
      const next = { ...cur };
      if (on) next[sid] = true;
      else delete next[sid];
      return next;
    });
  }, []);
  /** Sessions whose conversation could not be read from the hub (shown with a "Try again"). */
  const [loadFailed, setLoadFailedState] = useState<Record<string, true>>({});
  const loadFailedRef = useRef(loadFailed);
  const setLoadFailed = useCallback((sid: string, failed: boolean) => {
    const cur = loadFailedRef.current;
    if (Boolean(cur[sid]) === failed) return;
    const next = { ...cur };
    if (failed) next[sid] = true;
    else delete next[sid];
    loadFailedRef.current = next;
    setLoadFailedState(next);
  }, []);

  const unreadRef = useRef(unread);
  const selectedRef = useRef<string | null>(null);
  const besideRef = useRef<string | null>(null);
  const besideShown = useRef(true);
  const dataRef = useRef(data);
  const eventsRef = useRef(eventsById);
  const pendingRef = useRef(pending);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const fetched = useRef(new Set<string>());
  const seq = useRef(0);
  /** `select`, for the refresh defined before it. */
  const selectRef = useRef<(id: string | null) => void>(() => {});
  const inFlight = useRef(false);
  const trailing = useRef(false);

  const commit = useCallback((next: UnreadState) => {
    if (next === unreadRef.current) return;
    // Only the last-seen times are stored: an unread count alone changing does not rewrite storage.
    if (next.lastSeen !== unreadRef.current.lastSeen) saveUnread(next);
    unreadRef.current = next;
    setUnread(next);
  }, []);

  const updatePending = useCallback((fn: (p: Record<string, PendingMessage[]>) => Record<string, PendingMessage[]>) => {
    const next = fn(pendingRef.current);
    if (next === pendingRef.current) return;
    pendingRef.current = next;
    setPendingState(next);
  }, []);

  const patchPending = useCallback(
    (sid: string, id: string, patch: Partial<PendingMessage>) =>
      updatePending((p) => {
        if (!p[sid]?.some((m) => m.id === id)) return p;
        return { ...p, [sid]: p[sid].map((m) => (m.id === id ? { ...m, ...patch } : m)) };
      }),
    [updatePending],
  );

  const cancelGrace = useCallback((sid: string, id: string) => {
    const key = `${sid}/${id}`;
    const t = timers.current.get(key);
    if (t !== undefined) clearTimeout(t);
    timers.current.delete(key);
  }, []);

  const markFailed = useCallback(
    (sid: string, id: string) => {
      cancelGrace(sid, id);
      patchPending(sid, id, { failed: true });
    },
    [cancelGrace, patchPending],
  );

  /** Grace expiry: a session that is working (busy or at a prompt) may still be handling the message. */
  const graceExpired = useCallback(
    (sid: string, id: string) => {
      const state = dataRef.current.connected.find((s) => s.sessionId === sid)?.state;
      if (state === 'busy' || state === 'waiting') {
        cancelGrace(sid, id);
        patchPending(sid, id, { leftAt: undefined });
        return;
      }
      markFailed(sid, id);
    },
    [cancelGrace, markFailed, patchPending],
  );

  /** Applies a sessions list fetched at `startedAt` to the local pending items. */
  const reconcilePending = useCallback(
    (res: SessionsResponse, startedAt: number) => {
      for (const s of res.connected) {
        for (const m of pendingRef.current[s.sessionId] ?? []) {
          if (m.failed) continue;
          const key = `${s.sessionId}/${m.id}`;
          if (s.state === 'disconnected') {
            markFailed(s.sessionId, m.id);
          } else if (s.pendingAppMessageIds.includes(m.id) || s.editingAppMessages?.some((e) => e.id === m.id) || s.state === 'busy' || s.state === 'waiting') {
            // Still queued, or the session is working (it may be handling this very message):
            // never fail it now; the grace window only runs while the session is idle.
            cancelGrace(s.sessionId, m.id);
            if (m.leftAt !== undefined) patchPending(s.sessionId, m.id, { leftAt: undefined });
          } else if (m.leftAt === undefined && startedAt >= tsOf(m.ts)) {
            patchPending(s.sessionId, m.id, { leftAt: Date.now() });
            timers.current.set(
              key,
              setTimeout(() => graceExpired(s.sessionId, m.id), GRACE_MS),
            );
          }
        }
      }
    },
    [cancelGrace, graceExpired, markFailed, patchPending],
  );

  /** Messages the hub still has queued but this tab does not know (a reload, another tab): show them as queued. */
  const adoptQueued = useCallback(
    (res: SessionsResponse) =>
      updatePending((p) => {
        let next = p;
        for (const s of res.connected) {
          const known = new Set([...(next[s.sessionId] ?? []).map((m) => m.id), ...appIds(eventsRef.current[s.sessionId] ?? [])]);
          // A message in edit (spec 2026-12-01-queue-edit) is shown too: it is still the author's, held back.
          const add = [...(s.pendingAppMessages ?? []), ...(s.editingAppMessages ?? [])].filter((m) => !known.has(m.id));
          if (add.length === 0) continue;
          next = {
            ...next,
            [s.sessionId]: [...(next[s.sessionId] ?? []), ...add.map((m) => ({ id: m.id, text: m.text, ts: m.createdAt, ...('now' in m && m.now ? { now: true } : {}) }))],
          };
        }
        return next;
      }),
    [updatePending],
  );

  const putEvents = useCallback((sid: string, events: ChatEvent[]) => {
    const merged = mergeEvents(eventsRef.current[sid] ?? [], events);
    eventsRef.current = { ...eventsRef.current, [sid]: merged };
    setEventsById(eventsRef.current);
    const ids = appIds(events);
    if (ids.size > 0) {
      updatePending((p) => {
        const list = p[sid];
        if (!list?.some((m) => ids.has(m.id))) return p;
        return { ...p, [sid]: list.filter((m) => !ids.has(m.id)) };
      });
    }
  }, [updatePending]);

  /** Reads the session list; resolves to the list it applied, or null (failed, superseded or merged into one in flight). */
  const refresh = useCallback(async (): Promise<SessionsResponse | null> => {
    if (inFlight.current) {
      trailing.current = true;
      return null;
    }
    inFlight.current = true;
    const mine = ++seq.current;
    const startedAt = Date.now();
    try {
      const res = await api.getSessions();
      if (mine === seq.current) {
        const before = dataRef.current.connected;
        dataRef.current = res;
        setData(res);
        setError(false);
        adoptQueued(res);
        reconcilePending(res, startedAt);
        const now = new Date();
        const listed = new Set(res.connected.map((s) => s.sessionId));
        commit(prune(res.connected.reduce((st, s) => baseline(st, s.sessionId, s.lastEvent?.ts, now), unreadRef.current), listed));
        // A session that left the list (removed from the app) takes its conversation out of the tab's memory.
        const sel0 = selectedRef.current;
        const side0 = besideRef.current;
        const gone = Object.keys(eventsRef.current).filter((sid) => !listed.has(sid) && sid !== sel0 && sid !== side0);
        if (gone.length > 0) {
          const kept = { ...eventsRef.current };
          for (const sid of gone) {
            delete kept[sid];
            fetched.current.delete(sid);
          }
          eventsRef.current = kept;
          setEventsById(kept);
        }
        // The open conversation left the list (removed in another window, say): show the one beside it, else a
        // neighbour, or the list itself at narrow width. A selection the list never had (a /cc focus request
        // that arrived ahead of the list) stays until the session shows up.
        const left = (sid: string | null) => sid !== null && before.some((s) => s.sessionId === sid) && !listed.has(sid);
        if (left(besideRef.current)) besideRef.current = null;
        const sel = selectedRef.current;
        if (left(sel)) {
          const side = besideRef.current;
          besideRef.current = null;
          selectRef.current(side ?? neighbourOf(before, sel!, res.connected));
        }
        setBesideId(besideRef.current);
        return res;
      }
      return null;
    } catch {
      setError(true);
      return null;
    } finally {
      inFlight.current = false;
      if (trailing.current) {
        trailing.current = false;
        void refresh();
      }
    }
  }, [commit, reconcilePending, adoptQueued]);

  const loadEvents = useCallback(
    async (sid: string) => {
      setLoadingOf(sid, true);
      try {
        putEvents(sid, await api.getEvents(sid));
        fetched.current.add(sid);
        setLoadFailed(sid, false);
      } catch {
        fetched.current.delete(sid);
        setLoadFailed(sid, true);
      } finally {
        setLoadingOf(sid, false);
      }
    },
    [putEvents, setLoadFailed, setLoadingOf],
  );

  /** Reads the conversation again (the "Try again" of a failed load). */
  const reload = useCallback(
    (sid: string) => {
      fetched.current.add(sid);
      void loadEvents(sid);
    },
    [loadEvents],
  );

  const onChange = useCallback(
    (c: ProviderChange) => {
      if (c.type === 'sessions') {
        void refresh();
        return;
      }
      // The conversation shown beside the selected one is read as it arrives, like the selected one.
      const seen = besideShown.current && besideRef.current === c.sessionId ? c.sessionId : selectedRef.current;
      commit(applyEvents(unreadRef.current, c.sessionId, c.events, seen, new Date()));
      putEvents(c.sessionId, c.events);
      const last = c.events[c.events.length - 1];
      if (last) {
        setData((d) => {
          const next = {
            ...d,
            connected: d.connected.map((s) => (s.sessionId === c.sessionId ? { ...s, lastEvent: last } : s)),
          };
          dataRef.current = next;
          return next;
        });
      }
    },
    [refresh, commit, putEvents],
  );

  useEffect(() => {
    void refresh();
    let closed = false;
    let failures = 0;
    let failed = false;
    /** When the reconnect checks started finding nothing on the port (null while the hub answers). */
    let unreachableSince: number | null = null;
    /** Stream closed on purpose while the page is hidden. */
    let paused = false;
    /** The events this tab held when a clean pause closed the stream (null when not resuming from one). */
    let heldAtPause: Record<string, ChatEvent[]> | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let close: (() => void) | undefined;

    /** After a stream failure: resync once over HTTP (only with a hub that proved itself), then reconnect. */
    const retryLater = () => {
      timer = setTimeout(() => {
        timer = undefined;
        if (!closed && !paused) connect();
      }, nextDelay(failures++));
    };
    // Audit S4-S3: every (re)connect first asks the server on this port to prove it knows the token. A
    // server that cannot (the hub is gone and something else listens there) gets neither the token in the
    // stream URL nor anything else: the token is dropped and the app shows the "open the /cc link" screen.
    const connect = () => {
      void api.verifyHub().then((check) => {
        if (closed || paused || close !== undefined) return;
        if (check === 'mismatch') return api.forgetToken();
        if (check === 'unreachable') {
          failed = true;
          unreachableSince ??= Date.now();
          if (Date.now() - unreachableSince >= LOST_MS) return api.forgetToken();
          return retryLater();
        }
        unreachableSince = null;
        open();
      });
    };
    const open = () => {
      close = api.openStream(onChange, {
        onOpen: () => {
          failures = 0;
          const held = heldAtPause;
          heldAtPause = null;
          if (failed) {
            failed = false;
            void refresh();
            resyncAll();
          } else if (held) {
            void resumeAfterPause(held);
          }
        },
        onError: () => {
          if (closed || paused || timer !== undefined) return;
          failed = true;
          close?.();
          close = undefined;
          // EventSource hides the status: the reconnect proves the hub first (a hub restarted with a new
          // token fails the proof: the token is dropped and the "open the /cc link" screen shows instead
          // of retrying forever), then resyncs on open.
          retryLater();
        },
      });
    };
    /** After a stream failure: the open conversations are read again, the others on their next open. */
    const resyncAll = () => {
      // A conversation that failed to load is tried again too: the hub answers again.
      const keep = [selectedRef.current, besideRef.current].filter(
        (sid): sid is string => sid !== null && (fetched.current.has(sid) || Boolean(loadFailedRef.current[sid])),
      );
      // Other conversations may have missed events while disconnected: refetch them on next open.
      fetched.current = new Set(keep);
      for (const sid of keep) void loadEvents(sid);
    };
    /**
     * After a clean pause the hub sends, on the first poll of the reopened stream, what it read while no
     * stream was open, so a conversation whose last event this tab already held when it paused missed
     * nothing (and what comes later arrives on the open stream). One that changed while hidden may have had
     * its events taken by another window's stream: it is read again (the open one now, the others on their
     * next open). Without a fresh list nothing can be told apart: resync as after a failure.
     */
    const resumeAfterPause = async (held: Record<string, ChatEvent[]>) => {
      const res = await refresh();
      if (closed) return;
      if (!res) return resyncAll();
      const open = [selectedRef.current, besideRef.current];
      for (const id of [...fetched.current]) {
        const last = res.connected.find((s) => s.sessionId === id)?.lastEvent?.id;
        if (last === undefined || held[id]?.some((e) => e.id === last)) continue;
        if (open.includes(id)) void loadEvents(id);
        else fetched.current.delete(id);
      }
      // An open conversation had failed to load: the hub answers again, try it now.
      for (const sid of open) if (sid && loadFailedRef.current[sid] && !fetched.current.has(sid)) reload(sid);
    };
    connect();
    // A hidden tab keeps no stream open (the hub only polls, and runs `claude agents`, while a stream is
    // open), unless browser notifications are on: they are what a hidden tab is for. When the page is
    // visible again the stream reopens and resyncs (see resumeAfterPause: only what changed while hidden).
    const onVisibility = () => {
      if (closed) return;
      if (document.hidden && !paused && !notificationsEnabled()) {
        paused = true;
        heldAtPause ??= eventsRef.current; // hidden again before the stream reopened: the older snapshot stands
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
        close?.();
        close = undefined;
      } else if (!document.hidden && paused) {
        paused = false;
        unreachableSince = null;
        // A stream error before the pause still resyncs everything on open; a clean pause checks what changed.
        failures = 0;
        connect();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== undefined) clearTimeout(timer);
      close?.();
    };
  }, [refresh, onChange, loadEvents, reload]);

  const select = useCallback(
    (id: string | null) => {
      const prev = selectedRef.current;
      const nowIso = new Date().toISOString();
      let next = unreadRef.current;
      if (prev) next = markSeen(next, prev, nowIso);
      if (id) next = markSeen(next, id, nowIso);
      selectedRef.current = id;
      commit(next);
      setSelectedId(id);
      if (id && !fetched.current.has(id)) {
        fetched.current.add(id);
        void loadEvents(id);
      }
    },
    [commit, loadEvents],
  );
  selectRef.current = select;

  /** Opens `id` beside the selected conversation (null: none); the one it replaces counts as seen up to now. */
  const setBeside = useCallback(
    (id: string | null) => {
      const prev = besideRef.current;
      if (prev === id) return;
      const nowIso = new Date().toISOString();
      let next = unreadRef.current;
      if (prev && besideShown.current) next = markSeen(next, prev, nowIso);
      if (id && besideShown.current) next = markSeen(next, id, nowIso);
      besideRef.current = id;
      commit(next);
      setBesideId(id);
      if (id && !fetched.current.has(id)) {
        fetched.current.add(id);
        void loadEvents(id);
      }
    },
    [commit, loadEvents],
  );

  /** Whether the conversation beside shows (a narrow window shows only the selected one): only then is it read. */
  const setBesideShown = useCallback(
    (shown: boolean) => {
      if (besideShown.current === shown) return;
      besideShown.current = shown;
      const id = besideRef.current;
      if (id) commit(markSeen(unreadRef.current, id, new Date().toISOString()));
    },
    [commit],
  );

  /** The conversation beside becomes the selected one, and the selected one goes beside. */
  const swapBeside = useCallback(() => {
    const side = besideRef.current;
    const sel = selectedRef.current;
    if (!side) return;
    const nowIso = new Date().toISOString();
    let next = markSeen(unreadRef.current, side, nowIso);
    if (sel) next = markSeen(next, sel, nowIso);
    selectedRef.current = side;
    besideRef.current = sel;
    commit(next);
    setSelectedId(side);
    setBesideId(sel);
  }, [commit]);

  /** `now` (spec 2026-12-02-send-now): delivered into the running turn instead of at its end. */
  const send = useCallback(
    async (sid: string, text: string, opts: { now?: boolean } = {}) => {
      const { id } = await (opts.now ? api.sendMessage(sid, text, { now: true }) : api.sendMessage(sid, text));
      if (appIds(eventsRef.current[sid] ?? []).has(id)) return;
      const failed = dataRef.current.connected.find((s) => s.sessionId === sid)?.state === 'disconnected';
      // Audit R4-L1: a sessions refresh may have adopted this id (queued at the hub) before the POST answered.
      updatePending((p) =>
        p[sid]?.some((m) => m.id === id)
          ? p
          : { ...p, [sid]: [...(p[sid] ?? []), { id, text, ts: new Date().toISOString(), ...(failed ? { failed: true } : {}), ...(opts.now ? { now: true } : {}) }] },
      );
    },
    [updatePending],
  );

  /** Re-sends a not-delivered message; the old item is replaced by the new one. */
  const retry = useCallback(
    async (sid: string, id: string) => {
      const m = pendingRef.current[sid]?.find((x) => x.id === id);
      if (!m) return;
      updatePending((p) => ({ ...p, [sid]: p[sid].filter((x) => x.id !== id) }));
      try {
        await send(sid, m.text);
      } catch {
        updatePending((p) => ({ ...p, [sid]: [...(p[sid] ?? []), { ...m, failed: true, leftAt: undefined }] }));
      }
    },
    [send, updatePending],
  );

  // A queued message (spec 2026-12-01-queue-edit): the hub calls reject with a 409 when the waiter took it first.
  /** Takes queued message `id` out of delivery for an edit; resolves to its text. */
  const editQueued = useCallback(async (sid: string, id: string) => (await api.editQueued(sid, id)).text, []);
  /** Removes queued message `id`; it leaves the conversation. */
  const cancelQueued = useCallback(
    async (sid: string, id: string) => {
      await api.cancelQueued(sid, id);
      cancelGrace(sid, id);
      updatePending((p) => (p[sid]?.some((m) => m.id === id) ? { ...p, [sid]: p[sid].filter((m) => m.id !== id) } : p));
    },
    [cancelGrace, updatePending],
  );
  /** Queues message `id` again with the edited text (same place in the queue); `now`: send now. */
  const resendQueued = useCallback(
    async (sid: string, id: string, text: string, opts: { now?: boolean } = {}) => {
      await (opts.now ? api.resendQueued(sid, id, text, { now: true }) : api.resendQueued(sid, id, text));
      patchPending(sid, id, { text, ts: new Date().toISOString(), leftAt: undefined, now: opts.now === true });
    },
    [patchPending],
  );
  /** Marks queued message `id` "send now" (spec 2026-12-02-send-now): delivered into the running turn. */
  const sendQueuedNow = useCallback(
    async (sid: string, id: string) => {
      await api.sendQueuedNow(sid, id);
      patchPending(sid, id, { now: true });
    },
    [patchPending],
  );
  /** Puts message `id` back in the queue unchanged. */
  const restoreQueued = useCallback((sid: string, id: string) => api.restoreQueued(sid, id), []);

  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach(clearTimeout);
      all.clear();
    };
  }, []);

  /**
   * Removes the session from the app (hub first), drops it from the list now and selects a neighbour if it was
   * open. `how`: the hub call (default: remove from the app; `api.rmSession` also runs `claude rm`).
   */
  const remove = useCallback(
    async (sid: string, how: (sid: string) => Promise<void> = api.removeSession) => {
      // The neighbour comes from the list as it is now: a refresh landing during the hub call (the SSE
      // "sessions" change) may already lack the session, and its position with it.
      const before = dataRef.current.connected;
      await how(sid);
      const rest = dataRef.current.connected.filter((s) => s.sessionId !== sid);
      const next = { ...dataRef.current, connected: rest };
      dataRef.current = next;
      setData(next);
      fetched.current.delete(sid);
      if (besideRef.current === sid) setBeside(null);
      if (selectedRef.current === sid) {
        const side = besideRef.current;
        if (side) setBeside(null);
        select(side ?? neighbourOf(before, sid, rest));
      }
      // A refresh already in flight may have read the list before the removal: drop its answer, read again.
      seq.current++;
      void refresh();
    },
    [refresh, select, setBeside],
  );

  const loading = selectedId !== null && Boolean(loadingIds[selectedId]);

  return { data, eventsById, pending, unread, selectedId, select, besideId, setBeside, setBesideShown, swapBeside, loadingIds, send, retry, editQueued, cancelQueued, resendQueued, restoreQueued, sendQueuedNow, remove, refresh, error, loading, loadFailed, reload };
}
