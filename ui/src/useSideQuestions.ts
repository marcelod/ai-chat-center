import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { SideQuestion, SideSummary } from '@shared/sideQuestions';

/** The side questions (`/btw`) of one session, on the hub. */
export type SideApi = {
  /** Newest first. */
  list: () => Promise<SideQuestion[]>;
  /** Resolves once the question is in the session, still without an answer; rejects with ApiError and its reason. */
  ask: (question: string) => Promise<SideQuestion>;
  remove: (id: string) => Promise<void>;
  removeAll: () => Promise<void>;
};

type State = {
  /** Newest first; undefined until read. */
  list?: SideQuestion[];
  failed?: boolean;
  /** The question on its way to the session, shown in the card. */
  sending?: string;
  /** The question the card shows. */
  shown?: string;
};

// Outside the components: the card is still there when the person comes back to the conversation.
const states = new Map<string, State>();
const listeners = new Set<() => void>();
const NONE: State = {};
const get = (sid: string) => states.get(sid) ?? NONE;
function set(sid: string, p: Partial<State>): void {
  states.set(sid, { ...get(sid), ...p });
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** For tests. */
export const resetSideQuestions = () => states.clear();

/** Only the newest reading of a session's list counts. */
const reads = new Map<string, number>();
async function refresh(sid: string, api: SideApi): Promise<void> {
  const n = (reads.get(sid) ?? 0) + 1;
  reads.set(sid, n);
  try {
    const list = await api.list();
    if (reads.get(sid) === n) set(sid, { list, failed: false });
  } catch {
    if (reads.get(sid) === n) set(sid, { failed: true });
  }
}

export type SideQuestions = {
  list?: SideQuestion[];
  failed: boolean;
  /** What the card shows: the question on its way, or one of the list. */
  card: Pick<SideQuestion, 'question' | 'answer' | 'status' | 'reason'> | null;
  ask: (question: string) => Promise<void>;
  closeCard: () => void;
  remove: (id: string) => Promise<void>;
  removeAll: () => Promise<void>;
};

export function useSideQuestions(sid: string, summary: SideSummary | undefined, api: SideApi | undefined): SideQuestions {
  const state = useSyncExternalStore(subscribe, () => get(sid));
  const apiRef = useRef(api);
  apiRef.current = api;
  const mark = summary ? `${summary.n}/${summary.rev}` : '';
  const known = state.list !== undefined;
  useEffect(() => {
    // The mark changes when a question is asked, answered or deleted, here or in another window.
    if (apiRef.current && (mark || known)) void refresh(sid, apiRef.current);
    // `known` is only read: a list just read must not be read again.
  }, [sid, mark]);

  const ask = useCallback(
    async (question: string) => {
      const a = apiRef.current;
      if (!a) return;
      const before = get(sid).shown;
      set(sid, { sending: question, shown: undefined });
      try {
        const q = await a.ask(question);
        set(sid, { sending: undefined, shown: q.id, list: [q, ...(get(sid).list ?? []).filter((x) => x.id !== q.id)] });
      } catch (e) {
        set(sid, { sending: undefined, shown: before });
        throw e;
      }
      // The answer may have come before this one was in the list.
      void refresh(sid, a);
    },
    [sid],
  );
  const closeCard = useCallback(() => set(sid, { shown: undefined }), [sid]);
  const remove = useCallback(
    async (id: string) => {
      await apiRef.current?.remove(id);
      set(sid, { list: get(sid).list?.filter((q) => q.id !== id) });
    },
    [sid],
  );
  const removeAll = useCallback(async () => {
    await apiRef.current?.removeAll();
    set(sid, { list: [], shown: undefined });
  }, [sid]);

  const card = state.sending !== undefined ? { question: state.sending, status: 'asking' as const } : (state.list?.find((q) => q.id === state.shown) ?? null);
  return { list: state.list, failed: state.failed === true, card, ask, closeCard, remove, removeAll };
}

/** The key that says why a side question was not asked. */
const REFUSED = new Set(['windows', 'not-background', 'terminal-open', 'waiting', 'side-running', 'busy', 'input-not-empty', 'not-at-prompt', 'panel-open', 'not-typed', 'too-long', 'invalid-question', 'session-disconnected', 'claude-missing']);
export function sideRefusalKey(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (code === 'claude-missing') return 'ui.claudeMissing';
  return `ui.side.refused.${typeof code === 'string' && REFUSED.has(code) ? code : 'failed'}`;
}
