import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChatEvent, RejectedCommand, SessionView } from '@shared/types';

// Says when a command typed from the app has finished (spec 2026-11-25-app-batch). `claude attach` gives
// no answer, so the end is read from what the app already sees:
// - /compact: the compact summary lands in the transcript (a `compacted` notice newer than the command);
// - any command that made the session busy: the session is idle again;
// - otherwise (/rename, /model, /effort run at once): QUICK_MS after the hub typed it.
// A command Claude Code rejected as unknown (`session.rejectedCommand`) never counts as finished.

/** A command that never made the session busy counts as done this long after it was typed. */
export const QUICK_MS = 4000;
/** A /compact with no summary after this long is not followed anymore (nothing is claimed). */
export const GIVE_UP_MS = 10 * 60_000;

export type CommandRun = {
  cmd: string;
  at: number;
  /** When the hub started typing it, on the hub's clock (`at` is the browser's, taken after the typing). */
  typedAt?: string;
  sawBusy: boolean;
  doneAt?: number;
};

/** The rejection of this very run: same command, and not older than it. */
function rejectionOf(run: CommandRun | null, rejected: RejectedCommand | undefined): RejectedCommand | undefined {
  if (!run?.typedAt || !rejected || rejected.cmd !== run.cmd) return undefined;
  return Date.parse(rejected.at) >= Date.parse(run.typedAt) ? rejected : undefined;
}

export function useCommandProgress(session: Pick<SessionView, 'state' | 'rejectedCommand'>, events: ChatEvent[], now: () => number = Date.now) {
  const [run, setRun] = useState<CommandRun | null>(null);
  const started = useCallback((line: string, typedAt?: string) => setRun({ cmd: line.split(' ')[0], at: now(), typedAt, sawBusy: false }), [now]);

  const { state } = session;
  useEffect(() => {
    setRun((r) => {
      if (!r || r.doneAt) return r;
      if (r.cmd === '/compact') {
        const summary = events.some((e) => e.kind === 'notice' && e.code === 'compacted' && Date.parse(e.ts) >= r.at - 2000);
        return summary ? { ...r, doneAt: now() } : r;
      }
      if (state === 'busy' || state === 'waiting') return r.sawBusy ? r : { ...r, sawBusy: true };
      if (r.sawBusy && state === 'idle') return { ...r, doneAt: now() };
      return r;
    });
  }, [events, state, now]);

  // The time-based ends: a quick command, or a /compact given up on.
  useEffect(() => {
    if (!run || run.doneAt) return;
    const compact = run.cmd === '/compact';
    if (!compact && run.sawBusy) return;
    const wait = Math.max(0, run.at + (compact ? GIVE_UP_MS : QUICK_MS) - now());
    const timer = setTimeout(() => setRun((r) => (r !== run ? r : compact ? null : { ...r, doneAt: now() })), wait);
    return () => clearTimeout(timer);
  }, [run, now]);

  const clear = useCallback(() => setRun(null), []);
  // Worked out from both, not kept: the rejection is usually there before `started` runs, or may come after the 4 s.
  const rejected = useMemo(() => rejectionOf(run, session.rejectedCommand), [run, session.rejectedCommand]);
  return { run, rejected, started, clear };
}
