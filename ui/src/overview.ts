import type { OtherSession, SessionView } from '@shared/types';
import { eventPreview } from './format';
import { folderKey, placeLabel, projectPath } from './groups';
import type { T } from './i18n';

// The overview panel's model (spec 2026-12-02-overview-panel): every session in one state, counted, sorted and
// grouped by project as the list is (spec 2026-12-09-group-by-git-project). Pure, so the panel and the footer badge share one count.

export type OverviewState = 'waiting' | 'working' | 'stopped';
export type OverviewFilter = 'all' | OverviewState;

/** `root`: the project the row is grouped in; `place`: its worktree or subfolder in it (see groups.placeLabel). */
export type OverviewRow =
  | { type: 'session'; key: string; s: SessionView; state: OverviewState; cwd: string; root: string; place: string | null; ts?: string }
  | { type: 'other'; key: string; o: OtherSession; state: OverviewState; cwd: string; root: string; place: string | null; ts?: undefined };

export type OverviewGroup = { key: string; path: string; rows: OverviewRow[] };

/**
 * Waiting: Claude Code's own signal (also for an ended session it keeps stopped at "Needs input") or a prompt the
 * app knows; working: a turn, Claude Code's busy (a shell still runs) or subagents; the rest stopped.
 */
export function sessionState(s: SessionView): OverviewState {
  if (s.state === 'waiting' || (s.needsInput && (s.state === 'idle' || s.state === 'disconnected'))) return 'waiting';
  if (s.state === 'busy') return 'working';
  if (s.state === 'idle' && (s.liveBusy || (s.agentsWorking ?? 0) > 0)) return 'working';
  return 'stopped';
}

/**
 * A session not connected: its `claude agents` status, and `blocked` for a background one (busy wins). One stopped
 * at "Needs input" (no process) has status idle and state blocked: waiting, as the app can resume it; without a
 * short id it cannot, so it is only stopped (waiting is for what the app can act on).
 */
export function otherState(o: OtherSession): OverviewState {
  if ('stopped' in o && !o.bgId) return 'stopped';
  if (o.status === 'waiting' || (o.status === 'idle' && o.state === 'blocked')) return 'waiting';
  if (o.status === 'busy') return 'working';
  return 'stopped';
}

export function overviewRows(connected: SessionView[], others: OtherSession[]): OverviewRow[] {
  const known = new Set(connected.map((s) => s.sessionId));
  return [
    ...connected.map((s): OverviewRow => ({
      type: 'session',
      key: s.sessionId,
      s,
      state: sessionState(s),
      cwd: s.cwd,
      root: projectPath(s),
      place: placeLabel(s),
      ...(s.lastEvent ? { ts: s.lastEvent.ts } : {}),
    })),
    ...others
      .filter((o) => !known.has(o.sessionId))
      .map((o): OverviewRow => ({ type: 'other', key: `other:${o.sessionId}`, o, state: otherState(o), cwd: o.cwd, root: projectPath(o), place: placeLabel(o) })),
  ];
}

export type OverviewCounts = Record<OverviewState, number> & { all: number };

export function countRows(rows: OverviewRow[]): OverviewCounts {
  const c: OverviewCounts = { all: rows.length, waiting: 0, working: 0, stopped: 0 };
  for (const r of rows) c[r.state]++;
  return c;
}

/** The footer badge: the same number as the "Waiting for you" filter. */
export const waitingCount = (connected: SessionView[], others: OtherSession[]): number => countRows(overviewRows(connected, others)).waiting;

const STATE_ORDER: Record<OverviewState, number> = { waiting: 0, working: 1, stopped: 2 };
const time = (r: OverviewRow) => {
  const t = r.ts ? Date.parse(r.ts) : NaN;
  return Number.isNaN(t) ? -Infinity : t;
};
/** Inside one state: an idle session before an ended one, connected before not connected. */
const rank = (r: OverviewRow) => (r.type === 'other' ? 2 : r.s.state === 'disconnected' ? 1 : 0);

/** Waiting, working, stopped; inside each the most recent first. Stable for equal keys (the hub's order). */
export function sortRows(rows: OverviewRow[]): OverviewRow[] {
  return [...rows].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || rank(a) - rank(b) || time(b) - time(a));
}

/**
 * Groups by project, as the list (pinned ones stay in their project), ordered by their best state, then their most
 * recent row.
 */
export function overviewGroups(rows: OverviewRow[]): OverviewGroup[] {
  const groups = new Map<string, OverviewGroup>();
  for (const r of sortRows(rows)) {
    const key = folderKey(r.root);
    let g = groups.get(key);
    if (!g) {
      g = { key, path: r.root, rows: [] };
      groups.set(key, g);
    }
    g.rows.push(r);
  }
  const best = (g: OverviewGroup) => Math.min(...g.rows.map((r) => STATE_ORDER[r.state]));
  const newest = (g: OverviewGroup) => Math.max(...g.rows.map(time));
  return [...groups.values()].sort((a, b) => best(a) - best(b) || newest(b) - newest(a));
}

/** A group whose rows are all stopped starts closed. */
export const startsClosed = (g: OverviewGroup): boolean => g.rows.every((r) => r.state === 'stopped');

/** The home folder shortened to `~` (`/home/u`, `/Users/u`, `C:\Users\u`), as `claude agents` shows folders. */
export function shortPath(cwd: string): string {
  const m = /^(\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:[\\/]Users[\\/][^\\/]+)(?=$|[\\/])/.exec(cwd);
  return m ? `~${cwd.slice(m[0].length)}` : cwd;
}

/** The row's one line: the question asked, the prompt waiting, or the last message. */
export function rowSummary(s: SessionView, t: T): string {
  if (s.state === 'waiting') {
    const q = s.pendingQuestion?.questions[0]?.question;
    if (q) return q.replace(/\s+/g, ' ').trim();
    if (s.waitingKind !== 'question' && s.waitingKind !== 'input') return t('ui.waiting');
  }
  return eventPreview(s.lastEvent, t).replace(/\s+/g, ' ').trim();
}
