// Side questions (Claude Code's `/btw`) in chat mode: the card above the message field and the list in the side
// panel. They are never part of the conversation.
import { useState } from 'react';
import type { SideQuestion } from '@shared/sideQuestions';
import { useLang, useT, type T } from '../i18n';
import { formatTime } from '../format';
import { btnDanger, btnSecondary, Dialog } from './Dialog';
import { CloseIcon } from './icons';
import { MarkdownText } from './Markdown';
import { PanelMessage } from './SidePanel';
import type { SideQuestions } from '../useSideQuestions';

type Shown = Pick<SideQuestion, 'question' | 'answer' | 'status' | 'reason'>;

const failureText = (q: Shown, t: T) => t(`ui.side.failed.${q.reason ?? 'no-answer'}`);

const action = 'min-h-11 rounded-lg px-2.5 text-[13px] font-semibold text-accent hover:bg-field md:min-h-9';

function CopyButton({ text }: { text: string }) {
  const t = useT();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
    setTimeout(() => setState('idle'), 1500);
  };
  return (
    <button type="button" onClick={() => void copy()} className={action}>
      <span aria-live="polite">{t(state === 'copied' ? 'ui.side.copied' : state === 'failed' ? 'ui.side.copyFailed' : 'ui.side.copy')}</span>
    </button>
  );
}

function Answer({ q }: { q: Shown }) {
  const t = useT();
  if (q.status === 'asking') return <p role="status" className="text-sm text-muted">{t('ui.side.thinking')}</p>;
  if (q.status === 'failed') return <p role="alert" className="text-sm text-danger">{failureText(q, t)}</p>;
  return (
    <div className="md break-words text-[15px] leading-relaxed">
      <MarkdownText text={q.answer ?? ''} />
    </div>
  );
}

type CardProps = {
  q: Shown;
  /** Puts the question and its answer in the message field; absent when the session has ended. */
  onTake?: (q: Shown) => void;
  onAll?: () => void;
  onClose: () => void;
};

export function SideQuestionCard({ q, onTake, onAll, onClose }: CardProps) {
  const t = useT();
  return (
    <section data-testid="side-card" aria-label={t('ui.side.title')} className="border-t border-line bg-surface px-4 pt-3 md:px-6">
      <div className="flex max-h-[min(45vh,420px)] flex-col rounded-xl border border-dashed border-field-border bg-page">
        <header className="flex items-start gap-2 border-b border-line py-1 pl-3.5 pr-1">
          <div className="min-w-0 flex-1 py-1.5">
            <p className="text-xs font-semibold text-muted">{t('ui.side.cardTitle')}</p>
            <p className="line-clamp-3 break-words text-sm font-semibold text-ink" title={q.question}>
              {q.question}
            </p>
          </div>
          <button type="button" aria-label={t('ui.side.close')} title={t('ui.side.close')} onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-field">
            <CloseIcon width={18} height={18} />
          </button>
        </header>
        {/* `relative`: see SubagentTranscript. Focusable, so the arrows scroll it. */}
        <div data-testid="side-answer" tabIndex={0} className="relative min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
          <Answer q={q} />
        </div>
        <div className="flex flex-wrap gap-x-1 border-t border-line px-1 py-0.5">
          {q.status === 'answered' && <CopyButton text={q.answer ?? ''} />}
          {q.status === 'answered' && onTake && (
            <button type="button" onClick={() => onTake(q)} className={action}>
              {t('ui.side.take')}
            </button>
          )}
          {onAll && (
            <button type="button" onClick={onAll} className={action}>
              {t('ui.side.all')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** The start of an answer as plain text, for the list. */
export function answerStart(md: string): string {
  return md
    .slice(0, 600)
    .replace(/^\s*(?:```.*|[-=|: ]{3,})$/gm, ' ')
    .replace(/^\s*(?:#{1,6}|[-*+>]|\d+\.)\s+/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|[`|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

type ListProps = {
  side: SideQuestions;
  /** The question open in the panel; undefined: the list. */
  id?: string;
  onOpen: (q: SideQuestion) => void;
  /** After the open question was deleted. */
  onGone: () => void;
  onTake?: (q: Shown) => void;
};

export function SideQuestionList({ side, id, onOpen, onGone, onTake }: ListProps) {
  const t = useT();
  const lang = useLang();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { list } = side;
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await f();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const actions = (q: SideQuestion) => (
    <div className="flex flex-wrap gap-x-1">
      {q.status === 'answered' && <CopyButton text={q.answer ?? ''} />}
      {q.status === 'answered' && onTake && (
        <button type="button" onClick={() => onTake(q)} className={action}>
          {t('ui.side.take')}
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(async () => {
          await side.remove(q.id);
          if (id !== undefined) onGone();
        })}
        className={`${action} text-danger`}
      >
        {t('ui.side.delete')}
      </button>
    </div>
  );
  const error = failed && (
    <p role="alert" className="px-4 py-2 text-sm text-danger">
      {t('ui.side.deleteFailed')}
    </p>
  );
  if (!list && side.failed) return <PanelMessage alert>{t('ui.panel.loadFailed')}</PanelMessage>;

  if (id !== undefined) {
    const q = list?.find((x) => x.id === id);
    if (!q) return <PanelMessage>{t(list ? 'ui.side.gone' : 'ui.panel.loading')}</PanelMessage>;
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {error}
        <div data-testid="side-detail" className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <p className="mb-1 text-xs text-muted">{formatTime(q.at, lang, t)}</p>
          <p className="mb-4 whitespace-pre-wrap break-words text-[15px] font-semibold text-ink">{q.question}</p>
          <Answer q={q} />
        </div>
        <div className="border-t border-line px-1.5 py-1">{actions(q)}</div>
      </div>
    );
  }

  if (!list || list.length === 0) {
    return (
      <div className="flex flex-col gap-2 p-4 text-sm text-muted">
        <p>{t('ui.side.emptyWhat')}</p>
        <p>{t('ui.side.emptyHow')}</p>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line py-1 pl-4 pr-1.5">
        <p className="text-xs text-muted">{t('ui.side.kept')}</p>
        <button type="button" onClick={() => setConfirming(true)} className={`${action} shrink-0 text-danger`}>
          {t('ui.side.deleteAll')}
        </button>
      </div>
      {error}
      <ul className="relative min-h-0 flex-1 divide-y divide-line overflow-y-auto">
        {list.map((q) => (
          <li key={q.id} data-testid="side-item" className="pb-1">
            <button type="button" onClick={() => onOpen(q)} className="flex w-full flex-col gap-1 px-4 pb-1 pt-3 text-left hover:bg-field">
              <span className="flex w-full items-start gap-2">
                <span className="line-clamp-2 min-w-0 flex-1 break-words text-sm font-semibold text-ink">{q.question}</span>
                <span className="shrink-0 text-xs text-muted">{formatTime(q.at, lang, t)}</span>
              </span>
              <span className={`line-clamp-2 break-words text-[13px] ${q.status === 'failed' ? 'text-danger' : 'text-muted'}`}>
                {q.status === 'asking' ? t('ui.side.thinking') : q.status === 'failed' ? failureText(q, t) : answerStart(q.answer ?? '')}
              </span>
            </button>
            <div className="px-1.5">{actions(q)}</div>
          </li>
        ))}
      </ul>
      {confirming && (
        <Dialog
          title={t('ui.side.deleteAllTitle')}
          onClose={() => setConfirming(false)}
          closable={!busy}
          width="sm"
          footer={
            <>
              <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={btnSecondary}>
                {t('ui.composer.cancel')}
              </button>
              <button type="button" disabled={busy} onClick={() => void run(side.removeAll).then(() => setConfirming(false))} className={btnDanger}>
                {t('ui.side.deleteAll')}
              </button>
            </>
          }
        >
          <p className="text-sm text-muted">{t('ui.side.deleteAllBody')}</p>
        </Dialog>
      )}
    </div>
  );
}
