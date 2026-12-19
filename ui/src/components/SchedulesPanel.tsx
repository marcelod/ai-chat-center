import { useEffect, useRef, useState } from 'react';
import type { ScheduleDraft, ScheduleView, SchedulesResponse } from '@shared/schedules';
import type { Folder, FolderListing } from '../api';
import { useLang, useT } from '../i18n';
import { shortPath } from '../overview';
import { formatDuration } from '../format';
import { cardState, frequencyText, isActiveRun, isNotMissed, lastRun, missedRuns, modelText, runDetail, runDuration, scheduleErrorText, whenText, type CardState } from '../schedules';
import { BackIcon, CloseIcon } from './icons';
import { ScheduleDetail } from './ScheduleDetail';
import { ScheduleForm } from './ScheduleForm';
import { ScheduleChat, type AskDraft } from './ScheduleChat';

// The Schedules page (spec 2026-12-12-scheduled-tasks, screen 6): one card per schedule, the missed-run banner, and
// the schedule, form and "configure with Claude" views in the same place (full screen on a phone, like the overview).

export type SchedulesView = { kind: 'list' } | { kind: 'detail'; id: string } | { kind: 'form'; id?: string; seed?: Partial<ScheduleDraft>; review?: boolean } | { kind: 'chat' };
export const INITIAL_SCHEDULES_VIEW: SchedulesView = { kind: 'list' };

export type ScheduleActions = {
  create: (d: ScheduleDraft) => Promise<unknown>;
  update: (id: string, d: ScheduleDraft) => Promise<unknown>;
  remove: (id: string) => Promise<void>;
  pause: (id: string, paused: boolean) => Promise<unknown>;
  run: (id: string) => Promise<unknown>;
  decide: (id: string, runId: string, action: 'run' | 'skip') => Promise<void>;
  checkFolder: (cwd: string) => Promise<{ cwd: string; trusted: boolean }>;
  loadFolders: () => Promise<Folder[]>;
  browse: (path?: string, hidden?: boolean) => Promise<FolderListing>;
};

type Props = {
  data: SchedulesResponse | null;
  failed?: boolean;
  view: SchedulesView;
  onView: (v: SchedulesView) => void;
  onClose: () => void;
  /** Opens a run's conversation. */
  onOpenRun: (sessionId: string) => void;
  actions: ScheduleActions;
  /** Reloads the list after a change. */
  refresh: () => Promise<void>;
  /** "Configure with Claude" (screen 10): one conversation turn; absent, no link. */
  askDraft?: AskDraft;
  now?: () => number;
};

const PILL: Record<CardState, string> = {
  active: 'bg-ok/15 text-ok',
  running: 'bg-busy-bg text-busy-text',
  waiting: 'bg-waiting/15 text-waiting-text',
  failed: 'bg-danger/15 text-danger',
  paused: 'bg-field text-muted',
  invalid: 'bg-danger/15 text-danger',
};

export function StatePill({ s, now }: { s: ScheduleView; now: number }) {
  const t = useT();
  const state = cardState(s);
  const active = s.runs.find(isActiveRun);
  const d = active ? runDuration(active, now) : null;
  const text = state === 'running' && d !== null ? t('ui.schedules.state.runningFor', { d: formatDuration(d, t) }) : t(`ui.schedules.state.${state}`);
  return <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${PILL[state]}`}>{text}</span>;
}

export const chip = 'rounded-md bg-field px-2 py-0.5 text-[11px] text-muted';

function Card({ s, now, onOpen, onOpenRun }: { s: ScheduleView; now: number; onOpen: () => void; onOpenRun: (sid: string) => void }) {
  const t = useT();
  const lang = useLang();
  const state = cardState(s);
  const active = s.runs.find(isActiveRun);
  const last = lastRun(s);
  const previous = s.runs.find((r) => r !== active && r.status !== 'missed' && r.status !== 'skipped');
  const frame =
    state === 'failed' || state === 'invalid'
      ? 'border-danger/40 bg-danger/5'
      : state === 'paused'
        ? 'border-dashed border-line bg-surface opacity-85'
        : 'border-line bg-surface';
  const result = (r: NonNullable<typeof last>) => {
    const d = runDuration(r, now);
    const mark = r.status === 'done' ? '✓' : r.status === 'failed' || r.status === 'timed-out' ? '✕' : '–';
    return `${mark} ${whenText(r.slot ?? r.firedAt, lang, t)}${d !== null && r.status !== 'missed' ? ` · ${formatDuration(d, t)}` : ''} · ${runDetail(r, t, lang)}`;
  };
  return (
    <li className={`relative flex flex-col gap-2.5 rounded-xl border p-4 hover:border-accent ${frame}`} data-schedule={s.id}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onOpen} className="min-w-0 truncate text-left text-[15px] font-semibold after:absolute after:inset-0 after:content-['']">
          {s.name}
        </button>
        <StatePill s={s} now={now} />
      </div>
      <p className="line-clamp-2 text-[13px] leading-snug text-muted">{s.prompt}</p>
      <p className="truncate font-mono text-xs text-muted" title={s.cwd}>
        {shortPath(s.cwd)}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <span className={chip}>{frequencyText(s.frequency, s.time, lang, t)}</span>
        <span className={chip}>{modelText(s, t)}</span>
        <span className={chip}>{t(`ui.schedules.mode.${s.mode}`)}</span>
      </div>
      <div className="flex flex-col gap-1 border-t border-line pt-2.5 text-xs">
        {s.invalid ? (
          <span className="text-danger">{t('ui.schedules.card.invalid')}</span>
        ) : active ? (
          <>
            <span>
              <span className={active.status === 'waiting' ? 'text-waiting-text' : 'text-busy-text'}>●</span> {t('ui.schedules.card.now')}{' '}
              {active.sessionId ? (
                <button type="button" onClick={() => onOpenRun(active.sessionId!)} className="relative z-10 text-accent underline-offset-2 hover:underline">
                  {t('ui.schedules.card.openChat')}
                </button>
              ) : (
                <span className="text-muted">{t('ui.schedules.run.status.starting')}</span>
              )}
            </span>
            {previous && <span className="truncate text-muted">{t('ui.schedules.card.before', { result: result(previous) })}</span>}
          </>
        ) : s.paused ? (
          <span className="text-muted">{t('ui.schedules.card.paused')}</span>
        ) : (
          <>
            {last && <span className="truncate">{t('ui.schedules.card.last', { result: result(last) })}</span>}
            {s.nextRunAt && <span className="text-muted">{t('ui.schedules.card.next', { when: whenText(s.nextRunAt, lang, t) })}</span>}
          </>
        )}
      </div>
    </li>
  );
}

/** "3 active · 1 paused · 1 missed run · next: tomorrow 08:07". */
function summary(d: SchedulesResponse, t: ReturnType<typeof useT>, lang: ReturnType<typeof useLang>): string {
  const valid = d.schedules.filter((s) => !s.invalid);
  const active = valid.filter((s) => !s.paused).length;
  const paused = valid.length - active;
  const missed = missedRuns(d).length;
  const next = valid.map((s) => s.nextRunAt).filter((x): x is string => !!x).sort()[0];
  const parts: string[] = [];
  if (active) parts.push(t(active === 1 ? 'ui.schedules.summary.activeOne' : 'ui.schedules.summary.active', { n: active }));
  if (paused) parts.push(t(paused === 1 ? 'ui.schedules.summary.pausedOne' : 'ui.schedules.summary.paused', { n: paused }));
  if (missed) parts.push(t(missed === 1 ? 'ui.schedules.summary.missedOne' : 'ui.schedules.summary.missed', { n: missed }));
  if (next) parts.push(t('ui.schedules.summary.next', { when: whenText(next, lang, t) }));
  return parts.length ? parts.join(' · ') : t('ui.schedules.summary.empty');
}

export function SchedulesPanel({ data, failed, view, onView, onClose, onOpenRun, actions, refresh, askDraft, now = Date.now }: Props) {
  const t = useT();
  const lang = useLang();
  const heading = useRef<HTMLHeadingElement>(null);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (view.kind === 'list') heading.current?.focus();
  }, [view.kind]);
  // Esc goes back one level, unless it belongs to a field, a menu or a dialog (as the overview panel).
  const backRef = useRef<() => void>(onClose);
  backRef.current = view.kind === 'list' ? onClose : view.kind === 'form' && view.id ? () => onView({ kind: 'detail', id: view.id! }) : () => onView({ kind: 'list' });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [role="menu"], [role="dialog"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      backRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const t0 = now();
  const osName = data?.osScheduler ? t(`ui.schedules.os.${data.osScheduler}`) : null;

  if (view.kind === 'detail') {
    const s = data?.schedules.find((x) => x.id === view.id);
    if (!s) return <Shell onBack={() => onView({ kind: 'list' })} title={t('ui.schedules.title')} text={data ? t('ui.schedules.gone') : t('ui.schedules.loading')} />;
    return (
      <ScheduleDetail
        s={s}
        data={data!}
        now={t0}
        onBack={() => onView({ kind: 'list' })}
        onEdit={() => onView({ kind: 'form', id: s.id })}
        onDuplicate={() => onView({ kind: 'form', seed: { ...s, name: t('ui.schedules.detail.copyName', { name: s.name }).slice(0, 80) } })}
        onDeleted={() => onView({ kind: 'list' })}
        onOpenRun={onOpenRun}
        actions={actions}
        refresh={refresh}
      />
    );
  }
  if (view.kind === 'form') {
    const editing = view.id ? data?.schedules.find((x) => x.id === view.id) : undefined;
    return (
      <ScheduleForm
        key={view.id ?? 'new'}
        editing={editing}
        seed={view.seed}
        review={view.review === true}
        osName={osName}
        experimental={data?.experimental === true}
        actions={actions}
        onCancel={() => onView(view.id ? { kind: 'detail', id: view.id } : { kind: 'list' })}
        onSaved={async (id) => {
          await refresh();
          onView({ kind: 'detail', id });
        }}
        onWithClaude={askDraft && !view.id ? () => onView({ kind: 'chat' }) : undefined}
      />
    );
  }
  if (view.kind === 'chat' && askDraft) {
    return <ScheduleChat ask={askDraft} onBack={() => onView({ kind: 'form' })} onUse={(seed, review) => onView({ kind: 'form', seed, review })} />;
  }

  const missed = missedRuns(data);
  const first = missed[0];
  const decide = async (action: 'run' | 'skip') => {
    if (!first) return;
    setBannerBusy(true);
    setBannerError(null);
    try {
      await actions.decide(first.schedule.id, first.run.id, action);
      await refresh();
    } catch (e) {
      // Already answered (a manual run covered it, or another tab): the next list drops it, no error.
      if (isNotMissed(e)) await refresh().catch(() => {});
      else setBannerError(scheduleErrorText(e, t));
    } finally {
      setBannerBusy(false);
    }
  };

  return (
    <section data-testid="schedules" aria-labelledby="schedules-title" className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex flex-wrap items-center gap-2 md:items-start">
          <button type="button" onClick={onClose} aria-label={t('ui.schedules.back')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:hidden">
            <BackIcon width={20} height={20} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 id="schedules-title" ref={heading} tabIndex={-1} className="font-display text-lg font-bold outline-none md:text-[22px]">
                {t('ui.schedules.title')}
              </h2>
              {data?.experimental && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-bold text-accent">{t('ui.schedules.experimental')}</span>}
            </div>
            <p data-testid="schedules-summary" className="mt-0.5 text-xs text-muted md:text-[13px]">
              {data ? summary(data, t, lang) : failed ? t('ui.schedules.loadFailed') : t('ui.schedules.loading')}
            </p>
          </div>
          <button type="button" onClick={() => onView({ kind: 'form' })} disabled={!data} className="h-10 shrink-0 rounded-[10px] bg-accent px-4 text-sm font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-40">
            {t('ui.schedules.new')}
          </button>
          <button type="button" onClick={onClose} aria-label={t('ui.schedules.close')} title={t('ui.schedules.close')} className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field md:flex">
            <CloseIcon width={20} height={20} />
          </button>
        </div>

        {first && (
          <div role="status" data-testid="missed-banner" className="flex flex-wrap items-center gap-3 rounded-xl border border-banner-border bg-banner-bg px-4 py-3">
            <span aria-hidden="true" className="font-bold text-waiting-text">
              !
            </span>
            <div className="min-w-0 flex-[1_1_260px]">
              <div className="text-sm font-semibold">
                {(first.run.missedCount ?? 1) > 1
                  ? t('ui.schedules.missedBanner.titleMany', { name: first.schedule.name, n: first.run.missedCount!, when: whenText(first.run.slot ?? first.run.firedAt, lang, t) })
                  : t('ui.schedules.missedBanner.title', { name: first.schedule.name, when: whenText(first.run.slot ?? first.run.firedAt, lang, t) })}
              </div>
              <div className="text-xs text-muted">{t('ui.schedules.missedBanner.body')}</div>
              {missed.length > 1 && <div className="text-xs text-muted">{t('ui.schedules.missedBanner.more', { n: missed.length - 1 })}</div>}
              {bannerError && (
                <div role="alert" className="text-xs text-danger">
                  {bannerError}
                </div>
              )}
            </div>
            <button type="button" disabled={bannerBusy} onClick={() => void decide('skip')} className="h-9 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold hover:bg-field disabled:opacity-50">
              {t('ui.schedules.missedBanner.skip')}
            </button>
            <button type="button" disabled={bannerBusy} onClick={() => void decide('run')} className="h-9 rounded-[10px] bg-accent px-3.5 text-[13px] font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-50">
              {t('ui.schedules.missedBanner.run')}
            </button>
          </div>
        )}

        {data && <p className="text-xs text-muted">{osName ? t('ui.schedules.note', { os: osName }) : t('ui.schedules.noteNoOs')}</p>}
        {data?.wakeFailed?.map((id) => {
          const s = data.schedules.find((x) => x.id === id);
          return s ? (
            <p key={id} role="alert" className="text-xs text-danger">
              {t('ui.schedules.wakeFailed', { name: s.name })}
            </p>
          ) : null;
        })}

        {data && data.schedules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">{t('ui.schedules.emptyHint')}</div>
        ) : (
          <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
            {(data?.schedules ?? []).map((s) => (
              <Card key={s.id} s={s} now={t0} onOpen={() => onView({ kind: 'detail', id: s.id })} onOpenRun={onOpenRun} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** A page of its own with a back button and a line of text (a schedule that is gone, still loading). */
export function Shell({ onBack, title, text }: { onBack: () => void; title: string; text: string }) {
  const t = useT();
  return (
    <section className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label={t('ui.schedules.backToList')} className="flex h-10 w-10 items-center justify-center rounded-[10px] text-muted hover:bg-field">
            <BackIcon width={20} height={20} />
          </button>
          <h2 className="font-display text-lg font-bold md:text-[22px]">{title}</h2>
        </div>
        <p className="text-sm text-muted">{text}</p>
      </div>
    </section>
  );
}
