import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ScheduleDraft } from '@shared/schedules';
import { useLang, useT } from '../i18n';
import { frequencyText, scheduleErrorText, whenText, type MissedItem } from '../schedules';
import { useBackdropClose } from './useBackdropClose';
import { useDialogKeys } from './useDialogKeys';

// The dialogs of the scheduled tasks (spec 2026-12-12-scheduled-tasks, screen 9): A, confirm on save; B, the missed
// runs when the app opens; C, the Windows notice; and the delete confirmation.

function Dialog({ title, children, onClose, closable = true, testId }: { title: ReactNode; children: ReactNode; onClose: () => void; closable?: boolean; testId?: string }) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  useDialogKeys(box, () => {
    if (closable) onClose();
  });
  const backdropDown = useBackdropClose(onClose, closable);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-4" onMouseDown={backdropDown}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box} data-testid={testId} className="flex max-h-full w-full max-w-md flex-col gap-3.5 overflow-y-auto rounded-xl border border-line bg-surface p-5 text-ink shadow-lg">
        <h3 id={titleId} className="flex items-center gap-2 text-lg font-semibold">
          {title}
        </h3>
        {children}
      </div>
    </div>
  );
}

const primary = 'min-h-10 rounded-[10px] bg-accent px-4 text-sm font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-50';
const secondary = 'min-h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold hover:bg-field disabled:opacity-50';

/** A: what will run, where, in which mode, and the system scheduler entry. */
export function ConfirmActivate({ draft, osName, editing, onBack, onConfirm }: { draft: ScheduleDraft; osName: string | null; editing: boolean; onBack: () => void; onConfirm: () => Promise<void> }) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (e) {
      setError(scheduleErrorText(e, t));
      setBusy(false);
    }
  };
  return (
    <Dialog title={t(editing ? 'ui.schedules.confirm.titleEdit' : 'ui.schedules.confirm.title', { name: draft.name })} onClose={onBack} closable={!busy} testId="schedule-confirm">
      <p className="text-[13px] leading-relaxed">
        {t('ui.schedules.confirm.body', { when: frequencyText(draft.frequency, draft.time, lang, t) })} <span className="break-all font-mono text-xs">{draft.cwd}</span>
        {t(draft.mode === 'auto' ? 'ui.schedules.confirm.auto' : 'ui.schedules.confirm.manual')}
      </p>
      <p className="rounded-[10px] bg-field px-3 py-2.5 text-xs leading-relaxed text-muted">{osName ? t('ui.schedules.confirm.os', { os: osName }) : t('ui.schedules.confirm.noOs')}</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondary} disabled={busy} onClick={onBack}>
          {t('ui.schedules.confirm.back')}
        </button>
        <button type="button" data-autofocus className={primary} disabled={busy} onClick={() => void go()}>
          {busy ? t('ui.schedules.form.saving') : t(editing ? 'ui.schedules.confirm.save' : 'ui.schedules.confirm.activate')}
        </button>
      </div>
    </Dialog>
  );
}

/** B: the missed runs found when the app opens; each one run or skipped, or all left for later (the banner stays). */
export function MissedDialog({ items, onDecide, onLater }: { items: MissedItem[]; onDecide: (item: MissedItem, action: 'run' | 'skip') => Promise<void>; onLater: () => void }) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const decide = async (item: MissedItem, action: 'run' | 'skip') => {
    setBusy(item.run.id);
    setError(null);
    try {
      await onDecide(item, action);
    } catch (e) {
      setError(scheduleErrorText(e, t));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Dialog title={t(items.length === 1 ? 'ui.schedules.missedDialog.titleOne' : 'ui.schedules.missedDialog.title', { n: items.length })} onClose={onLater} testId="missed-dialog">
      <p className="text-[13px] text-muted">{t('ui.schedules.missedDialog.body')}</p>
      <ul className="overflow-hidden rounded-xl border border-line">
        {items.map((item, i) => (
          <li key={item.run.id} className={`flex items-center gap-2.5 px-3.5 py-3 ${i ? 'border-t border-line' : ''}`}>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold">{item.schedule.name}</div>
              <div className="text-xs text-muted">
                {(item.run.missedCount ?? 1) > 1
                  ? t('ui.schedules.missedDialog.times', { n: item.run.missedCount!, when: whenText(item.run.slot ?? item.run.firedAt, lang, t) })
                  : whenText(item.run.slot ?? item.run.firedAt, lang, t)}
              </div>
            </div>
            <button type="button" disabled={busy !== null} onClick={() => void decide(item, 'skip')} className="h-8 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold hover:bg-field disabled:opacity-50">
              {t('ui.schedules.missedDialog.skip')}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void decide(item, 'run')} className="h-8 rounded-lg bg-accent px-2.5 text-xs font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-50">
              {t('ui.schedules.missedDialog.run')}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t('ui.schedules.missedDialog.collapse')}</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <button type="button" data-autofocus className={secondary} onClick={onLater}>
          {t('ui.schedules.missedDialog.later')}
        </button>
      </div>
    </Dialog>
  );
}

/** C: Windows uses Task Scheduler, not tested on a real machine yet. */
export function WindowsNotice({ onClose }: { onClose: (dontShow: boolean) => void }) {
  const t = useT();
  const [dontShow, setDontShow] = useState(true);
  return (
    <Dialog
      title={
        <>
          {t('ui.schedules.title')}
          <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-bold text-accent">{t('ui.schedules.experimental')}</span>
        </>
      }
      onClose={() => onClose(dontShow)}
      testId="windows-notice"
    >
      <p className="text-[13px] leading-relaxed">{t('ui.schedules.windows.body')}</p>
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={dontShow} onChange={(e) => setDontShow(e.target.checked)} className="h-4 w-4 accent-accent" />
        {t('ui.schedules.windows.dontShow')}
      </label>
      <div className="flex justify-end">
        <button type="button" data-autofocus className={primary} onClick={() => onClose(dontShow)}>
          {t('ui.schedules.windows.ok')}
        </button>
      </div>
    </Dialog>
  );
}

export function ConfirmDelete({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: () => Promise<void> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog title={t('ui.schedules.delete.title', { name })} onClose={onCancel} closable={!busy}>
      <p className="text-[13px] leading-relaxed">{t('ui.schedules.delete.body')}</p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" data-autofocus className={secondary} disabled={busy} onClick={onCancel}>
          {t('ui.schedules.delete.cancel')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } catch (e) {
              setError(scheduleErrorText(e, t));
              setBusy(false);
            }
          }}
          className="min-h-10 rounded-[10px] bg-danger px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {t('ui.schedules.delete.confirm')}
        </button>
      </div>
    </Dialog>
  );
}
