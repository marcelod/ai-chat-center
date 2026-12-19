import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  DEFAULT_KEEP,
  DEFAULT_MINUTES,
  draftProblems,
  MAX_KEEP,
  MAX_MINUTES,
  MAX_NAME,
  MAX_PROMPT,
  MIN_MINUTES,
  SCHEDULE_EFFORTS,
  SCHEDULE_MODELS,
  type Frequency,
  type ScheduleDraft,
  type ScheduleMode,
  type ScheduleView,
} from '@shared/schedules';
import type { Folder } from '../api';
import { useLang, useT } from '../i18n';
import { errorFields, modelName, scheduleErrorText, weekdayNames } from '../schedules';
import { BackIcon } from './icons';
import { FolderBrowser } from './FolderBrowser';
import { ConfirmActivate } from './ScheduleDialogs';
import type { ScheduleActions } from './SchedulesPanel';

// The schedule form (spec 2026-12-12-scheduled-tasks, screen 8): what to do, where, when, with which model, effort and
// permission mode, and the options. "Save and activate" opens the confirmation (dialog A); the hub checks it all again.

type Props = {
  editing?: ScheduleView;
  /** A draft to start from (Duplicate, or the draft Claude filled in). */
  seed?: Partial<ScheduleDraft>;
  /** Straight to the confirmation once the folders are known and the draft is complete (Claude's "Review and activate"). */
  review?: boolean;
  osName: string | null;
  experimental: boolean;
  actions: ScheduleActions;
  onCancel: () => void;
  onSaved: (id: string) => Promise<void>;
  onWithClaude?: () => void;
};

const field = 'min-h-10 w-full rounded-[10px] border border-field-border bg-surface px-3 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 aria-[invalid=true]:border-danger';
const label = 'text-[13px] font-semibold';
/** A short number field (minutes, runs, day): the same look without the full width. */
const numField = field.replace('w-full', 'w-20');

/** The fields of a draft, from a schedule, a seed or the defaults. */
export function initialDraft(from?: Partial<ScheduleDraft>): ScheduleDraft {
  return {
    name: from?.name ?? '',
    prompt: from?.prompt ?? '',
    cwd: from?.cwd ?? '',
    frequency: from?.frequency ?? { kind: 'daily' },
    time: from?.time ?? '09:00',
    model: from?.model ?? '',
    effort: from?.effort ?? '',
    mode: from?.mode === 'manual' ? 'manual' : 'auto',
    maxMinutes: from?.maxMinutes ?? DEFAULT_MINUTES,
    keepRuns: from?.keepRuns ?? DEFAULT_KEEP,
    askMissed: from?.askMissed ?? true,
    notify: from?.notify ?? true,
  };
}

/** What is sent: empty model and effort left out. */
const toSend = (d: ScheduleDraft): ScheduleDraft => {
  const { model, effort, ...rest } = d;
  return { ...rest, ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
};

function Switch({ on, onChange, title, hint }: { on: boolean; onChange: (v: boolean) => void; title: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-14 w-full items-center gap-3 border-t border-line px-0.5 py-1.5 text-left">
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted">{hint}</span>
      </span>
      <span aria-hidden="true" className={`relative h-[26px] w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-field-border'}`}>
        <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[21px]' : 'left-[3px]'}`} />
      </span>
    </button>
  );
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={`h-9 rounded-full px-3.5 text-[13px] ${on ? 'bg-ink font-semibold text-surface' : 'border border-line bg-surface hover:bg-field'}`}>
      {children}
    </button>
  );
}

export function ScheduleForm({ editing, seed, review, osName, actions, onCancel, onSaved, onWithClaude }: Props) {
  const t = useT();
  const lang = useLang();
  const ids = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [d, setD] = useState<ScheduleDraft>(() => initialDraft(editing ?? seed));
  const [folders, setFolders] = useState<Folder[]>([]);
  const [browsing, setBrowsing] = useState(false);
  const [folderHint, setFolderHint] = useState<{ kind: 'checking' | 'trusted' | 'untrusted' | 'error'; text?: string } | null>(null);
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<ScheduleDraft | null>(null);
  const [loaded, setLoaded] = useState(false);
  const reviewed = useRef(false);
  const set = <K extends keyof ScheduleDraft>(k: K, v: ScheduleDraft[K]) => setD((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    let live = true;
    actions
      .loadFolders()
      .then((f) => {
        if (!live) return;
        setFolders(f);
        setD((x) => (x.cwd ? x : { ...x, cwd: f[0]?.cwd ?? '' }));
        setLoaded(true);
      })
      .catch(() => live && setLoaded(true));
    return () => {
      live = false;
    };
  }, [actions]);
  // The folder rules and the trust hint, asked again when the folder changes.
  useEffect(() => {
    if (!d.cwd) {
      setFolderHint(null);
      return;
    }
    let live = true;
    setFolderHint({ kind: 'checking' });
    const timer = setTimeout(() => {
      actions
        .checkFolder(d.cwd)
        .then((r) => live && setFolderHint({ kind: r.trusted ? 'trusted' : 'untrusted' }))
        .catch((e) => live && setFolderHint({ kind: 'error', text: scheduleErrorText(e, t) }));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [d.cwd, actions, t]);

  // Claude's "Review and activate": the confirmation opens at once when the draft is complete; otherwise the form
  // marks what is missing.
  useEffect(() => {
    if (!review || !loaded || reviewed.current) return;
    reviewed.current = true;
    const out = toSend({ ...d, name: d.name.trim() });
    const problems = draftProblems(out);
    setBad(problems);
    if (problems.length) setError(t('ui.schedules.errors.invalid'));
    else setConfirming(out);
  }, [review, loaded, d, t]);

  const freq = d.frequency;
  const setKind = (kind: Frequency['kind']) =>
    set('frequency', kind === 'daily' ? { kind } : kind === 'weekdays' ? { kind, days: freq.kind === 'weekdays' ? freq.days : [1, 2, 3, 4, 5] } : { kind, day: freq.kind === 'monthly' ? freq.day : 1 });
  const toggleDay = (n: number) => {
    if (freq.kind !== 'weekdays') return;
    set('frequency', { kind: 'weekdays', days: freq.days.includes(n) ? freq.days.filter((x) => x !== n) : [...freq.days, n].sort((a, b) => a - b) });
  };
  const names = weekdayNames(lang);
  const invalid = (k: string) => bad.includes(k) || undefined;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const out = toSend({ ...d, name: d.name.trim() });
    const problems = draftProblems(out);
    setBad(problems);
    if (problems.length) {
      setError(t('ui.schedules.errors.invalid'));
      return;
    }
    setError(null);
    setConfirming(out);
  };
  const save = async (out: ScheduleDraft) => {
    try {
      const s = (editing ? await actions.update(editing.id, out) : await actions.create(out)) as { id: string };
      setConfirming(null);
      await onSaved(s.id);
    } catch (e) {
      setConfirming(null);
      setBad(errorFields(e));
      const code = (e as { code?: unknown } | null)?.code;
      if (typeof code === 'string' && code.startsWith('folder-')) setBad(['cwd']);
      if (code === 'home-folder') setBad(['cwd']);
      setError(scheduleErrorText(e, t));
    }
  };

  const folderOptions = [...(d.cwd && !folders.some((f) => f.cwd === d.cwd) ? [d.cwd] : []), ...folders.map((f) => f.cwd)];

  return (
    <section data-testid="schedule-form" aria-labelledby={`${ids}-title`} className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      {confirming && <ConfirmActivate draft={confirming} osName={osName} editing={!!editing} onBack={() => setConfirming(null)} onConfirm={() => save(confirming)} />}
      <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[900px] flex-col gap-4 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onCancel} aria-label={t('ui.schedules.backToList')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field">
            <BackIcon width={20} height={20} />
          </button>
          <h2 id={`${ids}-title`} ref={heading} tabIndex={-1} className="font-display text-lg font-bold outline-none md:text-[22px]">
            {editing ? t('ui.schedules.form.titleEdit') : t('ui.schedules.form.titleNew')}
          </h2>
        </div>
        {onWithClaude && (
          <button type="button" onClick={onWithClaude} className="-mt-2 self-start px-1 text-[13px] text-accent hover:underline md:ml-12">
            {t('ui.schedules.form.withClaude')}
          </button>
        )}

        <div className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-4 md:p-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-name`} className={label}>
              {t('ui.schedules.form.name')}
            </label>
            <input id={`${ids}-name`} value={d.name} maxLength={MAX_NAME} onChange={(e) => set('name', e.target.value)} aria-invalid={invalid('name')} placeholder={t('ui.schedules.form.namePlaceholder')} className={field} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-prompt`} className={label}>
              {t('ui.schedules.form.prompt')}
            </label>
            <textarea
              id={`${ids}-prompt`}
              rows={5}
              value={d.prompt}
              maxLength={MAX_PROMPT}
              onChange={(e) => set('prompt', e.target.value)}
              aria-invalid={invalid('prompt')}
              aria-describedby={`${ids}-prompt-hint`}
              placeholder={t('ui.schedules.form.promptPlaceholder')}
              className={`${field} resize-y py-2.5 leading-relaxed`}
            />
            <span id={`${ids}-prompt-hint`} className="text-xs text-muted">
              {t('ui.schedules.form.promptHint')}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-cwd`} className={label}>
              {t('ui.schedules.form.folder')}
            </label>
            <div className="flex gap-2">
              <select id={`${ids}-cwd`} value={d.cwd} onChange={(e) => set('cwd', e.target.value)} aria-invalid={invalid('cwd')} aria-describedby={`${ids}-cwd-hint`} className={`${field} min-w-0 flex-1 font-mono`}>
                {folderOptions.length === 0 && <option value="">{t('ui.schedules.form.noFolder')}</option>}
                {folderOptions.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <button type="button" aria-expanded={browsing} onClick={() => setBrowsing((b) => !b)} className="h-10 shrink-0 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold hover:bg-field">
                {browsing ? t('ui.schedules.form.hide') : t('ui.schedules.form.choose')}
              </button>
            </div>
            {browsing && (
              <FolderBrowser
                browse={actions.browse}
                onUse={(p) => {
                  set('cwd', p);
                  setBrowsing(false);
                }}
              />
            )}
            <span id={`${ids}-cwd-hint`} role={folderHint?.kind === 'error' ? 'alert' : undefined} className={`text-xs ${folderHint?.kind === 'trusted' ? 'text-ok' : folderHint?.kind === 'error' ? 'text-danger' : folderHint?.kind === 'untrusted' ? 'text-waiting-text' : 'text-muted'}`}>
              {folderHint?.kind === 'checking'
                ? t('ui.schedules.form.checking')
                : folderHint?.kind === 'trusted'
                  ? t('ui.schedules.form.trusted')
                  : folderHint?.kind === 'untrusted'
                    ? t('ui.schedules.form.notTrusted')
                    : (folderHint?.text ?? '')}
            </span>
          </div>

          <div className="flex flex-wrap gap-5">
            <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
              <span id={`${ids}-repeat`} className={label}>
                {t('ui.schedules.form.repeat')}
              </span>
              <div role="radiogroup" aria-labelledby={`${ids}-repeat`} className="flex flex-wrap gap-1.5">
                <Pill on={freq.kind === 'daily'} onClick={() => setKind('daily')}>
                  {t('ui.schedules.form.daily')}
                </Pill>
                <Pill on={freq.kind === 'weekdays'} onClick={() => setKind('weekdays')}>
                  {t('ui.schedules.form.weekdays')}
                </Pill>
                <Pill on={freq.kind === 'monthly'} onClick={() => setKind('monthly')}>
                  {t('ui.schedules.form.monthly')}
                </Pill>
              </div>
              {freq.kind === 'weekdays' && (
                <div role="group" aria-label={t('ui.schedules.form.days')} className="mt-1 flex flex-wrap gap-1">
                  {names.map((n, i) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={freq.days.includes(i)}
                      onClick={() => toggleDay(i)}
                      className={`h-8 min-w-11 rounded-lg px-2 text-xs ${freq.days.includes(i) ? 'bg-accent font-semibold text-accent-contrast' : 'border border-line bg-surface hover:bg-field'}`}
                    >
                      {n}
                    </button>
                  ))}
                  {freq.days.length === 0 && <span className="w-full text-xs text-danger">{t('ui.schedules.form.pickDays')}</span>}
                </div>
              )}
              {freq.kind === 'monthly' && (
                <label className="mt-1 flex items-center gap-2 text-[13px]">
                  {t('ui.schedules.form.day')}
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={freq.day}
                    onChange={(e) => set('frequency', { kind: 'monthly', day: Number(e.target.value) })}
                    aria-invalid={invalid('frequency')}
                    className={numField}
                  />
                  <span className="text-xs text-muted">{t('ui.schedules.form.dayHint')}</span>
                </label>
              )}
            </div>
            <div className="flex w-40 flex-col gap-1.5">
              <label htmlFor={`${ids}-time`} className={label}>
                {t('ui.schedules.form.time')}
              </label>
              <input id={`${ids}-time`} type="time" value={d.time} onChange={(e) => set('time', e.target.value.slice(0, 5))} aria-invalid={invalid('time')} className={field} />
            </div>
          </div>

          <div className="flex flex-wrap gap-5">
            <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
              <label htmlFor={`${ids}-model`} className={label}>
                {t('ui.schedules.form.model')}
              </label>
              <select id={`${ids}-model`} value={d.model} onChange={(e) => set('model', e.target.value)} className={field}>
                {[...SCHEDULE_MODELS, ...(d.model && !(SCHEDULE_MODELS as readonly string[]).includes(d.model) ? [d.model] : [])].map((m) => (
                  <option key={m} value={m}>
                    {m ? modelName(m) : t('ui.schedules.form.default')}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5">
              <label htmlFor={`${ids}-effort`} className={label}>
                {t('ui.schedules.form.effort')}
              </label>
              <select id={`${ids}-effort`} value={d.effort} onChange={(e) => set('effort', e.target.value)} className={field}>
                {SCHEDULE_EFFORTS.map((m) => (
                  <option key={m} value={m}>
                    {m ? t(`ui.schedules.effort.${m}`) : t('ui.schedules.form.default')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span id={`${ids}-mode`} className={label}>
              {t('ui.schedules.form.permissions')}
            </span>
            <div role="radiogroup" aria-labelledby={`${ids}-mode`} className="flex flex-wrap gap-3">
              {(['auto', 'manual'] as ScheduleMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={d.mode === m}
                  onClick={() => set('mode', m)}
                  className={`flex flex-[1_1_240px] flex-col gap-1 rounded-xl p-3.5 text-left ${d.mode === m ? 'border-[1.5px] border-accent bg-selected' : 'border border-line bg-surface hover:bg-field'}`}
                >
                  <strong className="text-sm">{t(`ui.schedules.mode.${m}`)}</strong>
                  <span className="text-xs leading-snug text-muted">{t(`ui.schedules.mode.${m}Hint`)}</span>
                </button>
              ))}
            </div>
          </div>

          <details className="border-t border-line pt-4" open={!!editing || bad.some((b) => b === 'maxMinutes' || b === 'keepRuns')}>
            <summary className="cursor-pointer text-[13px] font-semibold">{t('ui.schedules.form.more')}</summary>
            <div className="mt-3.5 grid grid-cols-[minmax(140px,220px)_1fr] items-center gap-x-4 gap-y-3 text-[13px]">
              <label htmlFor={`${ids}-max`} className="text-muted">
                {t('ui.schedules.form.maxTime')}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input id={`${ids}-max`} type="number" min={MIN_MINUTES} max={MAX_MINUTES} value={d.maxMinutes} onChange={(e) => set('maxMinutes', Number(e.target.value))} aria-invalid={invalid('maxMinutes')} className={numField} />
                <span>{t('ui.schedules.form.maxTimeUnit', { min: MIN_MINUTES, max: MAX_MINUTES })}</span>
              </div>
              <label htmlFor={`${ids}-keep`} className="text-muted">
                {t('ui.schedules.form.keep')}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input id={`${ids}-keep`} type="number" min={1} max={MAX_KEEP} value={d.keepRuns} onChange={(e) => set('keepRuns', Number(e.target.value))} aria-invalid={invalid('keepRuns')} className={numField} />
                <span className="text-muted">{t('ui.schedules.form.keepHint', { max: MAX_KEEP })}</span>
              </div>
            </div>
            <div className="mt-3.5 flex flex-col">
              <Switch on={d.askMissed} onChange={(v) => set('askMissed', v)} title={t('ui.schedules.form.askMissed')} hint={t('ui.schedules.form.askMissedHint')} />
              <Switch on={d.notify} onChange={(v) => set('notify', v)} title={t('ui.schedules.form.notify')} hint={t('ui.schedules.form.notifyHint')} />
            </div>
          </details>
        </div>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onCancel} className="min-h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold hover:bg-field">
            {t('ui.schedules.form.cancel')}
          </button>
          <button type="submit" disabled={!d.cwd} className="min-h-10 rounded-[10px] bg-accent px-4 text-sm font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-40">
            {editing ? t('ui.schedules.form.saveEdit') : t('ui.schedules.form.save')}
          </button>
        </div>
      </form>
    </section>
  );
}
