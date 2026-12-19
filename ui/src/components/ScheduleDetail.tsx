import { useEffect, useRef, useState } from 'react';
import type { Run, ScheduleView, SchedulesResponse } from '@shared/schedules';
import { useLang, useT } from '../i18n';
import { formatDuration } from '../format';
import { clockText, frequencyText, isActiveRun, modelText, pendingMissed, runDetail, runDuration, scheduleErrorText, whenText } from '../schedules';
import { BackIcon, MoreIcon } from './icons';
import { StatePill, type ScheduleActions } from './SchedulesPanel';
import { ConfirmDelete } from './ScheduleDialogs';

// One schedule (spec 2026-12-12-scheduled-tasks, screen 7): its settings and its runs, with Pause/Resume, Edit,
// Run now and ⋮ (Duplicate, Delete).

type Props = {
  s: ScheduleView;
  data: SchedulesResponse;
  now: number;
  onBack: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDeleted: () => void;
  onOpenRun: (sessionId: string) => void;
  actions: ScheduleActions;
  refresh: () => Promise<void>;
};

const MARK: Partial<Record<Run['status'], { text: string; cls: string }>> = {
  done: { text: '✓', cls: 'text-ok' },
  failed: { text: '✕', cls: 'text-danger' },
  'timed-out': { text: '✕', cls: 'text-danger' },
  missed: { text: '✕', cls: 'text-danger' },
  waiting: { text: '?', cls: 'text-waiting-text' },
  running: { text: '●', cls: 'text-busy-text' },
  starting: { text: '●', cls: 'text-busy-text' },
};

const btn = 'h-10 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold hover:bg-field disabled:opacity-50';

export function ScheduleDetail({ s, data, now, onBack, onEdit, onDuplicate, onDeleted, onOpenRun, actions, refresh }: Props) {
  const t = useT();
  const lang = useLang();
  const heading = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const menuBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!menuBox.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(scheduleErrorText(e, t));
    } finally {
      setBusy(false);
    }
  };
  const running = s.runs.some(isActiveRun);
  // Run now also answers a pending missed run (the hub marks it covered): said here, no second confirmation.
  const missed = s.invalid || running ? undefined : pendingMissed(s);
  const missedAt = missed ? clockText(missed.slot ?? missed.firedAt, lang) : '';
  const osName = data.osScheduler ? t(`ui.schedules.os.${data.osScheduler}`) : null;
  const wake = !osName
    ? t('ui.schedules.detail.wakeNone')
    : s.paused
      ? t('ui.schedules.detail.wakePaused', { os: osName })
      : data.wakeFailed?.includes(s.id)
        ? t('ui.schedules.detail.wakeFailed', { os: osName })
        : t('ui.schedules.detail.wakeOk', { os: osName });
  const stateLine = s.invalid
    ? t('ui.schedules.state.invalid')
    : s.paused
      ? t('ui.schedules.state.paused')
      : s.nextRunAt
        ? t('ui.schedules.detail.stateLine', { when: whenText(s.nextRunAt, lang, t) })
        : t('ui.schedules.state.active');
  const rows: [string, React.ReactNode][] = [
    [t('ui.schedules.detail.folder'), <span className="break-all font-mono text-xs">{s.cwd}</span>],
    [t('ui.schedules.detail.when'), `${frequencyText(s.frequency, s.time, lang, t)} (${s.timezone})`],
    [t('ui.schedules.detail.missed'), t(s.askMissed ? 'ui.schedules.detail.missedAsk' : 'ui.schedules.detail.missedRun')],
    [t('ui.schedules.detail.modelEffort'), modelText(s, t)],
    [
      t('ui.schedules.detail.permissions'),
      <span>
        {t(`ui.schedules.mode.${s.mode}`)} <span className="text-muted">({t(`ui.schedules.mode.${s.mode}Hint`)})</span>
      </span>,
    ],
    [t('ui.schedules.detail.maxTime'), t('ui.schedules.detail.maxTimeValue', { n: s.maxMinutes })],
    [t('ui.schedules.detail.wake'), wake],
    [t('ui.schedules.detail.onFinish'), t(s.notify ? 'ui.schedules.detail.notifyOn' : 'ui.schedules.detail.notifyOff', { n: s.keepRuns })],
  ];

  return (
    <section data-testid="schedule-detail" aria-labelledby="schedule-title" className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      {confirmDelete && (
        <ConfirmDelete
          name={s.name}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await actions.remove(s.id);
            await refresh();
            onDeleted();
          }}
        />
      )}
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onBack} aria-label={t('ui.schedules.backToList')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field">
            <BackIcon width={20} height={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id="schedule-title" ref={heading} tabIndex={-1} className="truncate font-display text-lg font-bold outline-none md:text-[22px]">
              {s.name}
            </h2>
            <p className="mt-0.5 text-xs text-muted md:text-[13px]">{stateLine}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!s.invalid && (
              <>
                <button type="button" className={btn} disabled={busy} onClick={() => void act(() => actions.pause(s.id, !s.paused))}>
                  {s.paused ? t('ui.schedules.detail.resume') : t('ui.schedules.detail.pause')}
                </button>
                <button type="button" className={btn} disabled={busy} onClick={onEdit}>
                  {t('ui.schedules.detail.edit')}
                </button>
                <button
                  type="button"
                  disabled={busy || running}
                  title={running ? t('ui.schedules.errors.busy') : undefined}
                  onClick={() => void act(() => actions.run(s.id))}
                  className="h-10 rounded-[10px] bg-accent px-4 text-[13px] font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-50"
                >
                  {t('ui.schedules.detail.runNow')}
                </button>
              </>
            )}
            <div ref={menuBox} className="relative">
              <button type="button" aria-label={t('ui.schedules.detail.more')} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className={`${btn} flex w-10 items-center justify-center px-0`}>
                <MoreIcon width={18} height={18} />
              </button>
              {menu && (
                <div role="menu" className="absolute right-0 z-20 mt-1 min-w-40 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
                  {!s.invalid && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(false);
                        onDuplicate();
                      }}
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-field"
                    >
                      {t('ui.schedules.detail.duplicate')}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      setConfirmDelete(true);
                    }}
                    className="block w-full px-3 py-2 text-left text-sm text-danger hover:bg-field"
                  >
                    {t('ui.schedules.detail.delete')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        {missedAt && (
          <p data-testid="run-now-covers" className="text-xs text-muted md:text-right md:text-[13px]">
            {t('ui.schedules.detail.runNowCovers', { time: missedAt })}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {s.invalid && <p className="rounded-xl border border-danger/40 bg-danger/5 p-3 text-sm text-danger">{t('ui.schedules.card.invalid')}</p>}

        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3.5 rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center gap-2">
              <strong className="text-[15px]">{t('ui.schedules.detail.whatItDoes')}</strong>
              <StatePill s={s} now={now} />
            </div>
            <div className="whitespace-pre-wrap break-words rounded-[10px] border border-line bg-field px-3.5 py-3 font-mono text-xs leading-relaxed">{s.prompt}</div>
            <dl className="grid grid-cols-[minmax(110px,140px)_1fr] gap-x-3 gap-y-2.5 text-[13px]">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="min-w-0">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="min-w-0 flex-[1_1_360px] overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center px-5 py-4">
              <strong className="text-[15px]">{t('ui.schedules.detail.runs')}</strong>
              <span className="ml-auto text-xs text-muted">{t('ui.schedules.detail.runsKept', { n: s.runs.length, max: s.keepRuns })}</span>
            </div>
            {s.runs.length === 0 ? (
              <p className="border-t border-line px-5 py-4 text-sm text-muted">{t('ui.schedules.detail.noRuns')}</p>
            ) : (
              <ul data-testid="schedule-runs">
                {s.runs.map((r) => {
                  const mark = MARK[r.status] ?? { text: '–', cls: 'text-muted' };
                  const d = runDuration(r, now);
                  const head =
                    r.status === 'waiting' && d !== null
                      ? t('ui.schedules.run.waitedFor', { when: whenText(r.slot ?? r.firedAt, lang, t), d: formatDuration(d, t) })
                      : `${whenText(r.slot ?? r.firedAt, lang, t)}${d !== null && r.status !== 'missed' && r.status !== 'skipped' ? ` · ${formatDuration(d, t)}` : ''}${r.status === 'missed' ? ` · ${t('ui.schedules.run.status.missed')}` : ''}`;
                  return (
                    <li key={r.id} data-run={r.id} className={`flex flex-wrap items-center gap-2.5 border-t border-line px-5 py-3 ${r.status === 'waiting' ? 'bg-banner-bg' : ''}`}>
                      <span aria-hidden="true" className={`font-bold ${mark.cls}`}>
                        {mark.text}
                      </span>
                      <div className="min-w-0 flex-[1_1_200px]">
                        <div className="text-[13px] font-semibold">
                          {head}
                          {r.trigger === 'manual' && <span className="ml-1.5 font-normal text-muted">({t('ui.schedules.run.manual')})</span>}
                          {(r.trigger === 'late' || r.trigger === 'missed') && <span className="ml-1.5 font-normal text-muted">({t('ui.schedules.run.late')})</span>}
                        </div>
                        <div className="truncate text-xs text-muted">{runDetail(r, t, lang)}</div>
                      </div>
                      {r.sessionId ? (
                        <button type="button" onClick={() => onOpenRun(r.sessionId!)} className="h-8 rounded-lg border border-line bg-surface px-3 text-xs font-semibold hover:bg-field">
                          {t('ui.schedules.run.open')}
                        </button>
                      ) : (
                        <span className="text-xs text-muted">{t('ui.schedules.run.noChat')}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
