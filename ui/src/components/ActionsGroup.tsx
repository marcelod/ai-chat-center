import { useId, useState } from 'react';
import type { DiffLine, ToolAction, ToolDiff } from '@shared/types';
import { redactAppSecrets } from '@shared/redact';
import { redactToken } from '../api';
import { useT } from '../i18n';
import { useShowDiffs } from '../prefs';
import { useFileLinksContext } from '../fileLinks';
import { CheckIcon, ChevronDownIcon, WrenchIcon } from './icons';

function Status({ item }: { item: ToolAction }) {
  const t = useT();
  if (item.result === undefined) return <span className="text-xs font-medium text-busy-text">{t('ui.chat.running')}</span>;
  if (item.isError) return <span className="text-xs font-semibold text-danger">{t('ui.chat.error')}</span>;
  return (
    <span role="img" aria-label={t('ui.chat.done')} className="text-ok">
      <CheckIcon width={16} height={16} />
    </span>
  );
}

const DIFF_PAGE = 200;

const ROW: Record<DiffLine['op'], string> = {
  '+': 'bg-[color-mix(in_srgb,var(--c-ok)_18%,transparent)] text-ink',
  '-': 'bg-[color-mix(in_srgb,var(--c-danger)_18%,transparent)] text-ink',
  ' ': 'text-muted',
  '~': 'text-muted',
};

/** The lines of a diff, colored (`max`: how many are shown). */
export function DiffLines({ diff, max = diff.lines.length }: { diff: ToolDiff; max?: number }) {
  return (
    <>
      {diff.lines.slice(0, max).map((l, k) => (
        <div key={k} data-diff-line={l.op} className={`flex whitespace-pre px-2 ${ROW[l.op]}`}>
          <span aria-hidden="true" className="w-4 shrink-0 select-none">
            {l.op === '~' ? '⋯' : l.op}
          </span>
          <span>{l.text}</span>
        </div>
      ))}
    </>
  );
}

/**
 * Colored line diff of an edit, folded by default, the first 200 lines then "show more". With the side panel,
 * "Open in the panel" shows it there, whole and wider (`title`: the edited file).
 */
export function DiffView({ diff, title }: { diff: ToolDiff; title?: string }) {
  const t = useT();
  const links = useFileLinksContext();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(DIFF_PAGE);
  const rest = diff.lines.length - shown;
  const openDiff = links?.openDiff;
  return (
    <div data-diff className="mt-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="text-xs font-semibold text-accent underline"
        >
          {open ? t('ui.chat.diffHide') : t('ui.chat.diffShow', { added: diff.added, removed: diff.removed })}
        </button>
        {openDiff && (
          <button type="button" onClick={() => openDiff(title ?? '', diff)} className="text-xs font-semibold text-accent underline">
            {t('ui.chat.diffOpenPanel')}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-1 max-h-96 overflow-auto rounded-lg border border-line bg-field font-mono text-xs">
          <DiffLines diff={diff} max={shown} />
          {rest > 0 && (
            <button type="button" className="w-full px-2 py-1 text-left font-semibold text-accent underline" onClick={() => setShown((n) => n + DIFF_PAGE)}>
              {t('ui.chat.diffMore', { n: rest })}
            </button>
          )}
          {diff.truncated && rest <= 0 && <p className="px-2 py-1 text-muted">{t('ui.chat.diffCut')}</p>}
        </div>
      )}
    </div>
  );
}

/** An action's output as shown: the hub already hides the app's secrets; masked again here (the token of this tab too). */
const shownOutput = (s: string) => redactToken(redactAppSecrets(s));

const OUTPUT = 'mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-field p-2 font-mono text-xs';

/** The output of an action, with a note above it when the hub kept only its last lines. */
function Output({ item, id }: { item: ToolAction; id?: string }) {
  const t = useT();
  return (
    <div id={id} data-action-output>
      {item.resultTruncated && <p className="mt-2 text-xs text-muted">{t('ui.chat.outputCut')}</p>}
      <pre className={OUTPUT}>{shownOutput(item.result ?? '')}</pre>
    </div>
  );
}

/**
 * One action. A failed one with an output opens it below (backlog idea 33: was the error serious or a stumble?),
 * closed by default; the `!` shell output always shows, as before. Others show their name, summary and state.
 */
function ActionRow({ item: i, showDiffs }: { item: ToolAction; showDiffs: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const outputId = useId();
  const shell = i.name === 'Shell';
  const opens = !shell && i.isError === true && !!i.result;
  const head = (
    <>
      <span className="text-[13px] font-semibold">{i.name}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={i.summary}>
        {i.summary}
      </span>
      <Status item={i} />
    </>
  );
  return (
    // A row that opens is a button as wide and tall as the row (the padding moves into it): an easy target on a phone.
    <li className={opens ? '' : 'px-3 py-2.5'}>
      {opens ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? outputId : undefined}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
        >
          {head}
          <span className="sr-only">{t('ui.chat.output')}</span>
          <ChevronDownIcon aria-hidden="true" width={14} height={14} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <div className="flex items-center gap-3">{head}</div>
      )}
      {showDiffs && i.diff ? (
        <div className={opens ? 'px-3 pb-2.5' : undefined}>
          <DiffView diff={i.diff} title={i.summary} />
        </div>
      ) : null}
      {/* `!` shell mode: the output is the point, so show it (other tools keep only their status). */}
      {shell && i.result ? <Output item={i} /> : null}
      {opens && open ? (
        <div className="px-3 pb-2.5">
          <Output item={i} id={outputId} />
        </div>
      ) : null}
    </li>
  );
}

export function ActionsGroup({ items }: { items: ToolAction[] }) {
  const t = useT();
  const showDiffs = useShowDiffs();
  const [open, setOpen] = useState(false);
  const names = [...new Set(items.map((i) => i.name))].join(' · ');
  const count = t(items.length === 1 ? 'ui.chat.actionsOne' : 'ui.chat.actionsMany', { n: items.length });

  return (
    // Capped by the box it is in, not only by 600 px: the open list is 600 px wide at most and would otherwise
    // stay so in a narrower side panel, which then scrolls sideways; the rows cut their summary instead.
    <div data-actions className="max-w-[min(600px,100%)] self-start">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-line bg-surface px-4 text-[13px] text-muted"
      >
        <WrenchIcon width={16} height={16} className="shrink-0" />
        <b className="font-bold text-ink">{count}</b>
        <span className="truncate">{names}</span>
        <ChevronDownIcon width={16} height={16} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="mt-2 w-[600px] max-w-full divide-y divide-line rounded-xl border border-line bg-surface">
          {items.map((i) => (
            <ActionRow key={i.toolUseId} item={i} showDiffs={showDiffs} />
          ))}
        </ul>
      )}
    </div>
  );
}
