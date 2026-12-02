import { useCallback, useRef, useState } from 'react';
import { attachmentDisplayName, attachmentPaths, splitAttachments, withAttachments } from '@shared/attachments';

/** The hub calls for one session's queued messages (spec 2026-12-01-queue-edit). */
export type QueueActions = {
  /** Takes the message out of delivery; resolves to its text. Rejects with a 409 `already-delivered`. */
  edit: (id: string) => Promise<string>;
  /** Removes it from the queue. Rejects with a 409 `already-delivered`. */
  cancel: (id: string) => Promise<void>;
  /** Queues it again with the new text (`now`: send now). Rejects with a 409 `not-editing` (or `session-disconnected`). */
  resend: (id: string, text: string, opts?: { now?: boolean }) => Promise<void>;
  /** Puts it back unchanged. */
  restore: (id: string) => Promise<void>;
  /**
   * Marks it "send now" (spec 2026-12-02-send-now): delivered into the running turn. Rejects with a 409
   * `already-delivered` or `editing`.
   */
  now?: (id: string) => Promise<void>;
};

/** The message in the composer: its text without the attachment lines, which are kept as they were. */
export type QueueEdit = { id: string; text: string; paths: string[] };
export type QueueNotice = 'alreadyDelivered' | 'notEditing' | 'inEdit' | 'disconnected' | 'failed';

const codeOf = (e: unknown): string | undefined => {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === 'string' ? c : undefined;
};
const noticeOf = (e: unknown): QueueNotice => {
  const c = codeOf(e);
  if (c === 'already-delivered') return 'alreadyDelivered';
  if (c === 'not-editing') return 'notEditing';
  if (c === 'editing') return 'inEdit';
  return c === 'session-disconnected' ? 'disconnected' : 'failed';
};

/** Edit and cancel of queued messages for one conversation: which one is in the composer, and what went wrong. */
export function useQueueEdit(actions: QueueActions | undefined) {
  const [editing, setEditing] = useState<QueueEdit | null>(null);
  const [notice, setNotice] = useState<QueueNotice | null>(null);
  const [busy, setBusy] = useState(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const run = useCallback(async (op: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    try {
      await op();
      return true;
    } catch (e) {
      setNotice(noticeOf(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const startEdit = useCallback(
    (id: string) =>
      void run(async () => {
        if (!actions) return;
        const raw = await actions.edit(id);
        setEditing({ id, text: splitAttachments(raw).text, paths: attachmentPaths(raw) });
      }),
    [actions, run],
  );

  const cancel = useCallback(
    (id: string) =>
      void run(async () => {
        if (!actions) return;
        await actions.cancel(id);
        if (editingRef.current?.id === id) setEditing(null);
      }),
    [actions, run],
  );

  /** Marks a queued message "send now" (spec 2026-12-02-send-now). */
  const sendNow = useCallback(
    (id: string) =>
      void run(async () => {
        if (!actions?.now) return;
        await actions.now(id);
      }),
    [actions, run],
  );

  /** Sends the edited text (`now`: send now); rejects (the composer keeps the text) when the hub refused. */
  const sendEdit = useCallback(
    async (text: string, opts: { now?: boolean } = {}) => {
      const cur = editingRef.current;
      if (!cur || !actions) return;
      setNotice(null);
      try {
        const body = withAttachments(text, cur.paths);
        await (opts.now ? actions.resend(cur.id, body, { now: true }) : actions.resend(cur.id, body));
      } catch (e) {
        setNotice(noticeOf(e));
        throw e;
      }
      setEditing(null);
    },
    [actions],
  );

  /** Leaves the edit: the message goes back to the queue as it was (already gone: nothing to put back). */
  const cancelEdit = useCallback(() => {
    const cur = editingRef.current;
    setEditing(null);
    setNotice(null);
    if (cur && actions) void actions.restore(cur.id).catch(() => {});
  }, [actions]);

  const names = editing ? editing.paths.map(attachmentDisplayName) : [];
  return { editing, names, notice, busy, startEdit, cancel, sendNow, sendEdit, cancelEdit, dismiss: () => setNotice(null) };
}
