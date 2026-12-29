import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { OtherSession, SessionView } from '@shared/types';
import { useT, type T } from '../i18n';
import { formatAgo, formatDuration } from '../format';
import {
  countRows,
  overviewGroups,
  overviewRows,
  rowSummary,
  shortPath,
  sortRows,
  startsClosed,
  type OverviewFilter,
  type OverviewGroup,
  type OverviewRow,
  type OverviewState,
} from '../overview';
import { saveOverviewFlat, useOverviewFlat } from '../prefs';
import { BackIcon, ChevronIcon, CloseIcon, PinIcon } from './icons';
import { contextPct, LEVEL_CLS, levelOf, Pie } from './ContextMeter';
import { RoleTag, roleTip } from './RoleTag';
import { AttachCommand } from './ChatView';

// The overview panel (spec 2026-12-02-overview-panel): every session at a glance, like `claude agents`, in place of
// the conversation. It makes no request of its own: it shows the session list the app already holds.

/** What the panel remembers while it is closed (Shell state): the filter and the groups opened or closed by hand. */
export type OverviewView = { filter: OverviewFilter; groups: Record<string, boolean> };
export const INITIAL_OVERVIEW: OverviewView = { filter: 'all', groups: {} };

type Props = {
  connected: SessionView[];
  others: OtherSession[];
  unread: Record<string, number>;
  view: OverviewView;
  onView: (v: OverviewView) => void;
  onOpen: (sessionId: string) => void;
  onReply: (sessionId: string) => void;
  onClose: () => void;
  /** Types /cc into a running background session not connected; rejects with ApiError. */
  onConnect?: (bgId: string) => Promise<void>;
  /** Restarts a background session stopped at "Needs input" (`claude respawn`); rejects with ApiError. */
  onResume?: (bgId: string) => Promise<void>;
  now?: () => number;
};

/** How often the times ("4 min ago", "Working 12 min") are redrawn. */
export const OVERVIEW_TICK_MS = 30_000;

const DOT: Record<OverviewState, string> = { waiting: 'bg-waiting', working: 'bg-busy ring-4 ring-busy-bg', stopped: 'bg-idle' };
const FILTERS: OverviewFilter[] = ['all', 'waiting', 'working', 'stopped'];
const FILTER_DOT: Record<OverviewState, string> = { waiting: 'bg-waiting', working: 'bg-busy', stopped: 'bg-idle' };

function dotClass(r: OverviewRow): string {
  if (r.type === 'session' && r.s.state === 'disconnected' && r.state === 'stopped') return 'bg-disconnected';
  return DOT[r.state];
}

/** The state pill's text and colours. */
function pill(r: OverviewRow, t: T, now: number): { text: string; cls: string } {
  if (r.state === 'waiting') return { text: t('ui.overview.state.waiting'), cls: 'bg-warn-bg text-waiting-text' };
  if (r.state === 'working') {
    const busy = 'bg-busy-bg text-busy-text';
    if (r.type === 'session' && r.s.state === 'idle' && !r.s.liveBusy) return { text: t('ui.overview.state.agents'), cls: busy };
    if (r.type === 'session' && r.s.busySince) {
      return { text: t('ui.overview.state.workingFor', { d: formatDuration(now - Date.parse(r.s.busySince), t) }), cls: busy };
    }
    return { text: t('ui.overview.state.working'), cls: busy };
  }
  if (r.type === 'session' && r.s.state === 'disconnected') return { text: t('ui.overview.state.ended'), cls: 'bg-field text-muted' };
  return { text: t('ui.overview.state.idle'), cls: 'bg-field text-muted' };
}

function Chips({ r, t }: { r: OverviewRow; t: T }) {
  const chips: { key: string; node: ReactNode; cls?: string }[] = [];
  if (r.type === 'other') {
    chips.push({ key: 'nc', node: t('ui.overview.chip.notConnected') });
    chips.push({ key: 'kind', node: t(r.o.kind === 'background' ? 'ui.overview.chip.background' : 'ui.overview.chip.terminal') });
  } else {
    const s = r.s;
    const active = s.state !== 'disconnected';
    if (active && (s.agentsWorking ?? 0) > 0) chips.push({ key: 'agents', node: t('ui.overview.chip.agents', { n: s.agentsWorking! }) });
    if (active) chips.push({ key: 'kind', node: t(s.bgId ? 'ui.overview.chip.background' : 'ui.overview.chip.terminal') });
    if (active && s.context && s.context.size > 0) {
      const pct = contextPct(s.context) ?? 0;
      chips.push({
        key: 'ctx',
        node: (
          <>
            <Pie pct={pct} />
            {t('ui.overview.chip.context', { pct })}
          </>
        ),
        cls: LEVEL_CLS[levelOf(pct)],
      });
    }
  }
  return (
    <>
      {/* The only one that shrinks: the others keep their room. */}
      {r.type === 'session' && <RoleTag role={r.s.role} className="!h-[22px] max-w-[9rem] shrink" />}
      {chips.map((c) => (
        <span key={c.key} data-chip={c.key} className={`inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-field px-2 text-[11.5px] font-medium ${c.cls ?? 'text-muted'}`}>
          {c.node}
        </span>
      ))}
    </>
  );
}

function connectError(e: unknown): string {
  const { status, code } = (e ?? {}) as { status?: number; code?: string };
  if (code === 'already-connected') return 'ui.overview.connect.already';
  if (code === 'terminal-open') return 'ui.overview.connect.terminalOpen';
  if (status === 409) return 'ui.overview.connect.busy';
  if (status === 429) return 'ui.overview.connect.underWay';
  if (status === 501) return 'ui.overview.connect.windows';
  if (status === 503) return 'ui.overview.connect.noClaude';
  return 'ui.overview.connect.failed';
}

type ResumePhase = 'idle' | 'sending' | 'sent' | 'failed';

/** A session not connected that Claude Code keeps stopped at "Needs input" and the app can restart. */
const resumable = (r: OverviewRow): r is Extract<OverviewRow, { type: 'other' }> & { o: { bgId: string } } =>
  r.type === 'other' && 'stopped' in r.o && Boolean(r.o.bgId);

/**
 * The note under a session not connected: how to connect it, and "Connect" for a background one at a free prompt.
 * One stopped at "Needs input" has no process to type /cc into: "Resume" restarts it (`claude respawn`, same
 * conversation), and once Claude Code lists it running again the same note offers "Connect".
 */
function OtherNote({ o, onConnect, resume, onResume }: { o: OtherSession; onConnect?: (bgId: string) => Promise<void>; resume: ResumePhase; onResume?: () => void }) {
  const t = useT();
  const [phase, setPhase] = useState<'idle' | 'sending' | 'sent' | { error: string }>('idle');
  if ('stopped' in o) {
    return (
      <div data-testid="other-note" className="relative z-10 flex flex-col gap-2 px-4 pb-3 pl-[35px] text-[13px] text-muted">
        {onResume ? (
          <>
            <p>{t('ui.overview.resumeHint')}</p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="resume"
                disabled={resume === 'sending' || resume === 'sent'}
                onClick={onResume}
                className="min-h-9 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast disabled:opacity-60"
              >
                {resume === 'sending' ? t('ui.overview.resume.sending') : t('ui.overview.resume.button')}
              </button>
              {resume === 'sent' && <span role="status">{t('ui.overview.resume.sent')}</span>}
              {resume === 'failed' && (
                <span role="alert" className="text-danger">
                  {t('ui.overview.resume.failed')}
                </span>
              )}
            </div>
          </>
        ) : (
          <p>{t('ui.overview.stoppedHint')}</p>
        )}
      </div>
    );
  }
  const bgId = o.kind === 'background' ? o.bgId : undefined;
  const canConnect = Boolean(bgId && onConnect && o.status === 'idle');
  const connect = async () => {
    if (!bgId || !onConnect) return;
    setPhase('sending');
    try {
      await onConnect(bgId);
      setPhase('sent');
    } catch (e) {
      setPhase({ error: connectError(e) });
    }
  };
  return (
    <div data-testid="other-note" className="relative z-10 flex flex-col gap-2 px-4 pb-3 pl-[35px] text-[13px] text-muted">
      {bgId ? (
        <>
          {/* No onConnect: the hub cannot type /cc into the session (Windows), so only the manual way is given. */}
          <p>{t(onConnect ? 'ui.overview.connectHint' : 'ui.overview.connectHintManual')}</p>
          <AttachCommand id={bgId} bullet={false} />
          {canConnect && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="connect"
                disabled={phase === 'sending' || phase === 'sent'}
                onClick={() => void connect()}
                className="min-h-9 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast disabled:opacity-60"
              >
                {phase === 'sending' ? t('ui.overview.connect.sending') : t('ui.overview.connect.button')}
              </button>
              {phase === 'sent' && <span role="status">{t('ui.overview.connect.sent')}</span>}
              {typeof phase === 'object' && (
                <span role="alert" className="text-danger">
                  {t(phase.error)}
                </span>
              )}
            </div>
          )}
          {!canConnect && onConnect && o.status !== 'idle' && <p>{t('ui.overview.connect.notNow')}</p>}
        </>
      ) : (
        <p>{t('ui.othersHint')}</p>
      )}
    </div>
  );
}

function Row({ r, place, unread, now, open, onToggle, onOpen, onReply, onConnect, onResume }: {
  r: OverviewRow;
  /** The worktree or subfolder chip, inside a project group. */
  place: string | null;
  unread: number;
  now: number;
  open: boolean;
  onToggle: () => void;
  onOpen: (sid: string) => void;
  onReply: (sid: string) => void;
  onConnect?: (bgId: string) => Promise<void>;
  onResume?: (bgId: string) => Promise<void>;
}) {
  const t = useT();
  const name = r.type === 'session' ? r.s.name : r.o.name || shortPath(r.o.cwd);
  const p = pill(r, t, now);
  const canResume = resumable(r) && Boolean(onResume);
  const [resume, setResume] = useState<ResumePhase>('idle');
  const runResume = async () => {
    if (!resumable(r) || !onResume) return;
    if (!open) onToggle();
    setResume('sending');
    try {
      await onResume(r.o.bgId);
      setResume('sent');
    } catch {
      setResume('failed');
    }
  };
  const summary = r.type === 'session' ? rowSummary(r.s, t) : canResume ? t('ui.overview.parkedSummary') : t('ui.overview.notConnectedSummary');
  const ago = r.ts ? formatAgo(r.ts, t, now) : '';
  const waiting = r.state === 'waiting';
  const reply = waiting && r.type === 'session';
  const role = r.type === 'session' && r.s.role ? roleTip(r.s.role, t) : '';
  const label = [name, place, p.text, summary, role, ago, unread > 0 ? t('ui.unread', { n: unread }) : ''].filter(Boolean).join(', ');
  const cells = (
    <>
      <span aria-hidden="true" className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
        <span className={`h-[9px] w-[9px] shrink-0 rounded-full ${dotClass(r)}`} />
        <span className="truncate">{name}</span>
        {place && (
          <span data-place className="max-w-[45%] shrink truncate rounded-md border border-line px-1.5 text-[11px] font-normal leading-[18px] text-muted">
            {place}
          </span>
        )}
        {r.type === 'session' && r.s.pinned && <PinIcon width={13} height={13} className="shrink-0 text-muted" />}
      </span>
    </>
  );
  return (
    <li
      data-row={r.key}
      data-state={r.state}
      className={`relative border-t border-line ${waiting ? 'bg-banner-bg hover:bg-warn-bg' : 'hover:bg-field'}`}
    >
      <button
        type="button"
        data-open={r.key}
        aria-label={label}
        {...(place ? { title: r.cwd } : {})}
        {...(r.type === 'other' ? { 'aria-expanded': open } : {})}
        onClick={() => (r.type === 'session' ? onOpen(r.s.sessionId) : onToggle())}
        className="absolute inset-0 h-full w-full rounded-none text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      />
      <div className="pointer-events-none px-4 py-2.5 @3xl:grid @3xl:min-h-[52px] @3xl:grid-cols-[minmax(180px,240px)_128px_minmax(0,1fr)_minmax(0,auto)_52px] @3xl:items-center @3xl:gap-4 @3xl:py-1.5">
        {/* Narrow: two lines (the phone mockup). */}
        <div aria-hidden="true" className="flex flex-col gap-1 @3xl:hidden">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1">{cells}</span>
            {unread > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-contrast">{unread}</span>}
            <span className="shrink-0 text-xs text-muted">{ago}</span>
          </span>
          <span className="flex min-w-0 items-center gap-1 pl-[19px] text-[13px]">
            <span className={`shrink-0 font-semibold ${waiting ? 'text-waiting-text' : r.state === 'working' ? 'text-busy-text' : 'text-muted'}`}>{p.text} ·</span>
            <span className="truncate text-muted">{summary}</span>
            {r.type === 'session' && <RoleTag role={r.s.role} className="ml-auto max-w-[35%] shrink-0" />}
          </span>
        </div>
        {/* Wide: the desktop grid. */}
        <span aria-hidden="true" className="hidden min-w-0 @3xl:block">{cells}</span>
        <span aria-hidden="true" className={`hidden h-6 items-center justify-self-start whitespace-nowrap rounded-full px-2.5 text-xs font-semibold @3xl:inline-flex ${p.cls}`}>{p.text}</span>
        <span aria-hidden="true" className="hidden truncate text-[13px] text-muted @3xl:block">{summary}</span>
        <span className="hidden min-w-0 items-center justify-end gap-1.5 @3xl:flex">
          {canResume && (
            <button
              type="button"
              data-resume={r.key}
              aria-label={t('ui.overview.resume.aria', { name })}
              disabled={resume === 'sending' || resume === 'sent'}
              onClick={() => void runResume()}
              className="pointer-events-auto relative z-10 inline-flex h-7 shrink-0 items-center rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-60"
            >
              {resume === 'sending' ? t('ui.overview.resume.sending') : t('ui.overview.resume.button')}
            </button>
          )}
          {reply && (
            <button
              type="button"
              data-reply={r.s.sessionId}
              aria-label={t('ui.overview.replyAria', { name })}
              onClick={() => onReply(r.s.sessionId)}
              className="pointer-events-auto relative z-10 inline-flex h-7 shrink-0 items-center rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast hover:opacity-90"
            >
              {t('ui.overview.reply')}
            </button>
          )}
          <span aria-hidden="true" className="flex min-w-0 gap-1.5">
            <Chips r={r} t={t} />
          </span>
        </span>
        <span aria-hidden="true" className="hidden items-center justify-end gap-1.5 text-right text-xs tabular-nums text-muted @3xl:flex">
          {unread > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-contrast">{unread}</span>}
          {r.ts && <time dateTime={r.ts} title={new Date(r.ts).toLocaleString()}>{ago}</time>}
        </span>
      </div>
      {r.type === 'other' && open && <OtherNote o={r.o} onConnect={onConnect} resume={resume} onResume={canResume ? () => void runResume() : undefined} />}
    </li>
  );
}

function GroupHeader({ g, open, onToggle }: { g: OverviewGroup; open: boolean; onToggle: () => void }) {
  const t = useT();
  const c = countRows(g.rows);
  const allStopped = c.stopped === c.all;
  return (
    <li>
      <button
        type="button"
        data-group={g.key}
        aria-expanded={open}
        title={g.path}
        onClick={onToggle}
        className="flex min-h-10 w-full items-center gap-2 bg-field px-4 py-2.5 text-left font-mono text-[12.5px] font-medium text-muted hover:bg-line"
      >
        <ChevronIcon width={14} height={14} className={`shrink-0 ${open ? 'rotate-90' : ''}`} />
        <span className="min-w-0 truncate">{shortPath(g.path)}</span>
        <span className="shrink-0 font-sans">
          {!open && allStopped
            ? t(c.all === 1 ? 'ui.overview.groupStoppedOne' : 'ui.overview.groupStopped', { n: c.all })
            : t('ui.overview.groupCount', { n: c.all })}
        </span>
        {!open && c.waiting > 0 && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-waiting" />}
        {!open && c.working > 0 && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-busy" />}
      </button>
    </li>
  );
}

/** "3 waiting for you · 1 working · 13 stopped"; the parts at zero are left out. */
export function summaryText(c: ReturnType<typeof countRows>, t: T): string {
  const parts: string[] = [];
  if (c.waiting) parts.push(t('ui.overview.summary.waiting', { n: c.waiting }));
  if (c.working) parts.push(t('ui.overview.summary.working', { n: c.working }));
  if (c.stopped) parts.push(t(c.stopped === 1 ? 'ui.overview.summary.stoppedOne' : 'ui.overview.summary.stopped', { n: c.stopped }));
  return parts.length ? parts.join(' · ') : t('ui.overview.summary.empty');
}

export function OverviewPanel({ connected, others, unread, view, onView, onOpen, onReply, onClose, onConnect, onResume, now = Date.now }: Props) {
  const t = useT();
  const heading = useRef<HTMLHeadingElement>(null);
  const [, setTick] = useState(0);
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const flat = useOverviewFlat();

  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), OVERVIEW_TICK_MS);
    return () => clearInterval(id);
  }, []);
  // Esc goes back, before the other Esc handlers (capture), unless it belongs to a field, a menu or a dialog.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [role="menu"], [role="dialog"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const rows = useMemo(() => overviewRows(connected, others), [connected, others]);
  const counts = useMemo(() => countRows(rows), [rows]);
  const shown = useMemo(() => (view.filter === 'all' ? rows : rows.filter((r) => r.state === view.filter)), [rows, view.filter]);
  const groups = useMemo(() => (flat ? null : overviewGroups(shown)), [flat, shown]);
  const t0 = now();

  const toggleGroup = (g: OverviewGroup, open: boolean) => onView({ ...view, groups: { ...view.groups, [g.key]: !open } });
  const renderRow = (r: OverviewRow) => (
    <Row
      key={r.key}
      r={r}
      place={groups ? r.place : null}
      unread={r.type === 'session' ? (unread[r.s.sessionId] ?? 0) : 0}
      now={t0}
      open={Boolean(openNotes[r.key])}
      onToggle={() => setOpenNotes((o) => ({ ...o, [r.key]: !o[r.key] }))}
      onOpen={onOpen}
      onReply={onReply}
      onConnect={onConnect}
      onResume={onResume}
    />
  );

  return (
    <section data-testid="overview" aria-labelledby="overview-title" className="@container flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex items-center gap-2 md:items-end md:justify-between">
          <button type="button" onClick={onClose} aria-label={t('ui.overview.back')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:hidden">
            <BackIcon width={20} height={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id="overview-title" ref={heading} tabIndex={-1} className="font-display text-lg font-bold outline-none md:text-[22px]">
              {t('ui.overview.title')}
            </h2>
            <p data-testid="overview-summary" className="mt-0.5 text-xs text-muted md:text-[13px]">{summaryText(counts, t)}</p>
          </div>
          <label className="hidden items-center gap-2 text-[13px] text-muted sm:inline-flex">
            <input type="checkbox" checked={!flat} onChange={(e) => saveOverviewFlat(!e.target.checked)} className="h-4 w-4 accent-accent" />
            {t('ui.overview.group')}
          </label>
          <button type="button" onClick={onClose} aria-label={t('ui.overview.close')} title={t('ui.overview.close')} className="hidden h-11 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:flex">
            <CloseIcon width={20} height={20} />
          </button>
        </div>

        <div role="group" aria-label={t('ui.overview.filters')} className="-mx-3 flex gap-2 overflow-x-auto px-3 md:mx-0 md:flex-wrap md:px-0">
          {FILTERS.map((f) => {
            const on = view.filter === f;
            return (
              <button
                key={f}
                type="button"
                data-filter={f}
                aria-pressed={on}
                onClick={() => onView({ ...view, filter: f })}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium ${on ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink hover:bg-field'}`}
              >
                {f !== 'all' && <span aria-hidden="true" className={`h-[9px] w-[9px] rounded-full ${FILTER_DOT[f]}`} />}
                {t(`ui.overview.filter.${f}`)}
                <b className={`font-semibold ${on ? 'opacity-75' : 'text-muted'}`}>{counts[f]}</b>
              </button>
            );
          })}
        </div>

        {shown.length > 0 && groups ? (
          // One card per project, apart from the next, so where a group ends is plain (open or closed).
          <div className="flex flex-col gap-3">
            {groups.map((g) => {
              const open = view.groups[g.key] ?? !startsClosed(g);
              return (
                <div key={g.key} data-group-block={g.key} className="overflow-hidden rounded-xl border border-line bg-surface">
                  <ul>
                    <GroupHeader g={g} open={open} onToggle={() => toggleGroup(g, open)} />
                    {open && g.rows.map(renderRow)}
                  </ul>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            {shown.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">{rows.length === 0 ? t('ui.overview.summary.empty') : t('ui.overview.noMatch')}</p>
            ) : (
              <ul className="-mt-px">{sortRows(shown).map(renderRow)}</ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
