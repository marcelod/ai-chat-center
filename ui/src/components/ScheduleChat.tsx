import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ScheduleDraft } from '@shared/schedules';
import { useLang, useT } from '../i18n';
import { frequencyText, modelText } from '../schedules';
import { BackIcon, SendIcon } from './icons';

// "Configure with Claude" (spec 2026-12-12-scheduled-tasks, screen 10): the person describes the task, Claude asks
// what is missing and fills the draft beside it. Claude never activates anything: the draft opens in the form, whose
// confirmation activates it.

export type DraftTurn = { role: 'user' | 'assistant'; text: string };
export type AskDraft = (messages: DraftTurn[], draft: Partial<ScheduleDraft>) => Promise<{ reply: string; draft: Partial<ScheduleDraft> }>;

type Props = {
  ask: AskDraft;
  onBack: () => void;
  /** Opens the form with the draft; `review`: straight to the confirmation when it is complete. */
  onUse: (draft: Partial<ScheduleDraft>, review: boolean) => void;
};

const MAX_TURNS = 20;

export function ScheduleChat({ ask, onBack, onUse }: Props) {
  const t = useT();
  const lang = useLang();
  const heading = useRef<HTMLHeadingElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [turns, setTurns] = useState<DraftTurn[]>([]);
  const [draft, setDraft] = useState<Partial<ScheduleDraft>>({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  // Braces, not an expression body: Chrome's scrollIntoView returns a promise, and an effect must return a cleanup
  // function or nothing (React calls whatever it gets on the next run, which blanked the page).
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [turns, busy]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg || busy) return;
    const next: DraftTurn[] = [...turns, { role: 'user' as const, text: msg.slice(0, 4000) }].slice(-MAX_TURNS);
    setTurns(next);
    setText('');
    setBusy(true);
    setError(null);
    try {
      const r = await ask(next, draft);
      setTurns((cur) => [...cur, { role: 'assistant' as const, text: r.reply }].slice(-MAX_TURNS));
      setDraft(r.draft);
    } catch (err) {
      const code = (err as { code?: unknown } | null)?.code;
      setError(
        t(
          code === 'claude-missing'
            ? 'ui.claudeMissing'
            : typeof code === 'string' && ['draft-busy', 'draft-failed', 'draft-unreadable', 'draft-invalid'].includes(code)
              ? `ui.schedules.chat.errors.${code}`
              : 'ui.schedules.chat.errors.draft-failed',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const rows: [string, string | undefined][] = [
    [t('ui.schedules.form.name'), draft.name],
    [t('ui.schedules.form.prompt'), draft.prompt],
    [t('ui.schedules.form.folder'), draft.cwd],
    [t('ui.schedules.detail.when'), draft.frequency && draft.time ? frequencyText(draft.frequency, draft.time, lang, t) : draft.time],
    [t('ui.schedules.form.model'), draft.model || draft.effort ? modelText(draft, t) : undefined],
    [t('ui.schedules.form.permissions'), draft.mode ? t(`ui.schedules.mode.${draft.mode}`) : undefined],
  ];
  const filled = rows.some(([, v]) => v);

  return (
    <section data-testid="schedule-chat" aria-labelledby="schedule-chat-title" className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-page">
      <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 px-3 pb-10 pt-3 md:px-8 md:pt-6">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onBack} aria-label={t('ui.schedules.chat.back')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-field">
            <BackIcon width={20} height={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 id="schedule-chat-title" ref={heading} tabIndex={-1} className="font-display text-lg font-bold outline-none md:text-[22px]">
              {t('ui.schedules.chat.title')}
            </h2>
            <p className="mt-0.5 text-xs text-muted md:text-[13px]">{t('ui.schedules.chat.subtitle')}</p>
          </div>
          <button type="button" onClick={() => onUse(draft, false)} className="px-1 text-[13px] text-accent hover:underline">
            {t('ui.schedules.chat.fillMyself')}
          </button>
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-h-[360px] min-w-0 flex-[1_1_380px] flex-col rounded-xl border border-line bg-surface">
            <div className="flex flex-1 flex-col gap-3 p-4" aria-live="polite">
              {turns.length === 0 && <p className="text-sm text-muted">{t('ui.schedules.chat.intro')}</p>}
              {turns.map((m, i) => (
                <div
                  key={i}
                  className={`max-w-[85%] whitespace-pre-wrap break-words px-3.5 py-2.5 text-sm leading-snug ${
                    m.role === 'user' ? 'self-end rounded-[14px_14px_4px_14px] bg-accent text-accent-contrast' : 'self-start rounded-[14px_14px_14px_4px] bg-field'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {busy && <div className="self-start rounded-[14px_14px_14px_4px] bg-field px-3.5 py-2.5 text-sm text-muted">{t('ui.schedules.chat.thinking')}</div>}
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <div ref={end} />
            </div>
            <form onSubmit={(e) => void send(e)} className="flex gap-2 border-t border-line p-3">
              <label htmlFor="schedule-chat-msg" className="sr-only">
                {t('ui.schedules.chat.label')}
              </label>
              <input
                id="schedule-chat-msg"
                value={text}
                maxLength={4000}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('ui.schedules.chat.placeholder')}
                className="min-h-11 min-w-0 flex-1 rounded-[10px] border border-field-border bg-surface px-3 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
              />
              <button type="submit" disabled={busy || !text.trim() || turns.length >= MAX_TURNS} aria-label={t('ui.schedules.chat.send')} className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-accent text-accent-contrast disabled:opacity-40">
                <SendIcon width={18} height={18} />
              </button>
            </form>
          </div>

          <div data-testid="schedule-draft" className="flex min-w-0 flex-[1_1_340px] flex-col gap-3 rounded-xl border-[1.5px] border-accent bg-surface p-4">
            <div className="flex items-center gap-2">
              <strong className="text-[15px]">{t('ui.schedules.chat.draftTitle')}</strong>
              {filled && <span className="ml-auto rounded-full bg-selected px-2 py-0.5 text-[11px] font-semibold text-accent">{t('ui.schedules.chat.byClaude')}</span>}
            </div>
            {filled ? (
              <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-[13px]">
                {rows.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className={`min-w-0 whitespace-pre-wrap break-words ${k === t('ui.schedules.form.folder') && v ? 'font-mono text-xs' : ''}`}>{v ?? '—'}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-[13px] text-muted">{t('ui.schedules.chat.empty')}</p>
            )}
            <p className="rounded-[10px] bg-field px-3 py-2.5 text-xs leading-relaxed text-muted">{t('ui.schedules.chat.note')}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => onUse(draft, false)} className="h-10 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] font-semibold hover:bg-field">
                {t('ui.schedules.chat.openForm')}
              </button>
              <button type="button" disabled={!filled} onClick={() => onUse(draft, true)} className="h-10 rounded-[10px] bg-accent px-4 text-[13px] font-semibold text-accent-contrast hover:opacity-90 disabled:opacity-40">
                {t('ui.schedules.chat.review')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
