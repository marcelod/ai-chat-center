import { useState } from 'react';
import type { ChatEvent } from '@shared/types';
import { formatTime } from '../format';
import { useLang, useT } from '../i18n';
import { splitAttachments } from '@shared/attachments';
import { ClockIcon, KeyboardIcon, PhoneIcon } from './icons';
import { SentAttachments } from './Attachments';
import { MarkdownText } from './Markdown';

type User = Extract<ChatEvent, { kind: 'user' }>;

export function UserBubble({ event }: { event: User }) {
  const t = useT();
  const lang = useLang();
  const label = t(`ui.chat.origin.${event.origin}`);
  const Icon = event.origin === 'app' ? PhoneIcon : KeyboardIcon;
  return (
    <div
      data-bubble="user"
      className="max-w-[560px] self-end rounded-[14px_14px_4px_14px] bg-bubble-user px-3.5 py-2.5 text-[15px]"
    >
      {event.shell ? (
        <p className="whitespace-pre-wrap break-words font-mono text-[14px]">{`! ${event.text}`}</p>
      ) : (
        event.text && <p className="whitespace-pre-wrap break-words">{event.text}</p>
      )}
      {event.images ? (
        <span className="mt-1 inline-block rounded-md bg-field px-2 py-0.5 text-[12px] text-muted">
          {event.images === 1 ? t('ui.chat.image') : t('ui.chat.images', { n: event.images })}
        </span>
      ) : null}
      {event.attachments?.length ? <SentAttachments names={event.attachments} paths={event.attachmentPaths} /> : null}
      <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-bubble-meta">
        <span role="img" aria-label={label} title={label} className="flex">
          <Icon width={13} height={13} />
        </span>
        {t(`ui.chat.originWord.${event.origin}`)}
        {event.fromSuggestion && (
          <span data-testid="from-suggestion" title={t('ui.chat.fromSuggestion.title')}>
            {' '}· {t('ui.chat.fromSuggestion.word')}
          </span>
        )}{' '}
        · {formatTime(event.ts, lang, t)}
      </p>
    </div>
  );
}

/**
 * A message waiting in the session's queue. `editing`: taken out of delivery for an edit (spec
 * 2026-12-01-queue-edit). `onEdit` / `onCancel` add the Edit and Cancel buttons (left out while this very
 * message is in the composer).
 */
/**
 * A queued app message. `now` (spec 2026-12-02-send-now): marked "send now", it goes into the running turn at
 * Claude's next step; `onSendNow` marks it so.
 */
export function QueuedBubble({ text: raw, editing = false, now = false, onEdit, onCancel, onSendNow, actionsDisabled = false }: { text: string; editing?: boolean; now?: boolean; onEdit?: () => void; onCancel?: () => void; onSendNow?: () => void; actionsDisabled?: boolean }) {
  const t = useT();
  const { text, attachments } = splitAttachments(raw);
  return (
    <div
      data-bubble="queued"
      data-editing={editing ? 'true' : undefined}
      data-now={now && !editing ? 'true' : undefined}
      className={`max-w-[560px] self-end rounded-[14px_14px_4px_14px] border border-dashed border-queued-border bg-queued-bg px-3.5 py-2.5 text-[15px] ${editing ? 'opacity-70' : ''}`}
    >
      {text && <p className="whitespace-pre-wrap break-words">{text}</p>}
      <SentAttachments names={attachments} />
      <p className="mt-1 flex items-center justify-end gap-1 text-[11px] text-bubble-meta">
        <ClockIcon width={13} height={13} />
        {t(editing ? 'ui.chat.queue.editing' : now ? 'ui.chat.queue.now' : 'ui.chat.queued')}
      </p>
      {(onEdit || onCancel || onSendNow) && (
        <p className="flex flex-wrap items-center justify-end gap-1 text-[12px]">
          {onSendNow && (
            <button type="button" disabled={actionsDisabled} onClick={onSendNow} title={t('ui.chat.queue.sendNowTitle')} className="min-h-11 rounded-lg px-3 font-semibold underline disabled:opacity-40">
              {t('ui.chat.queue.sendNow')}
            </button>
          )}
          {onEdit && (
            <button type="button" disabled={actionsDisabled} onClick={onEdit} className="min-h-11 rounded-lg px-3 font-semibold underline disabled:opacity-40">
              {t('ui.chat.queue.edit')}
            </button>
          )}
          {onCancel && (
            <button type="button" disabled={actionsDisabled} onClick={onCancel} className="min-h-11 rounded-lg px-3 font-semibold text-danger underline disabled:opacity-40">
              {t('ui.chat.queue.cancel')}
            </button>
          )}
        </p>
      )}
    </div>
  );
}

export function FailedBubble({ text: raw, onRetry }: { text: string; onRetry: () => void }) {
  const t = useT();
  const { text, attachments } = splitAttachments(raw);
  return (
    <div
      data-bubble="failed"
      className="max-w-[560px] self-end rounded-[14px_14px_4px_14px] border border-line bg-field px-3.5 py-2.5 text-[15px] text-muted"
    >
      {text && <p className="whitespace-pre-wrap break-words">{text}</p>}
      <SentAttachments names={attachments} />
      <p className="mt-1 flex items-center justify-end gap-2 text-[11px]">
        {t('ui.chat.notDelivered')}
        <button type="button" onClick={onRetry} className="min-h-11 rounded-lg px-3 text-[12px] font-semibold underline">
          {t('ui.composer.retry')}
        </button>
      </p>
    </div>
  );
}

export function AssistantBubble({ text }: { text: string }) {
  return (
    <div
      data-bubble="assistant"
      className="md max-w-[min(100%,720px)] self-start break-words rounded-[14px_14px_14px_4px] border border-line bg-surface px-3.5 py-2.5 text-[15px] leading-relaxed"
    >
      <MarkdownText text={text} />
    </div>
  );
}

type Agent = Extract<ChatEvent, { kind: 'agent' }>;
type ToAgent = Extract<ChatEvent, { kind: 'toAgent' }>;

/** Initials and a fixed colour per agent name, so each participant of the "group" is told apart at a glance. */
export function agentIdentity(name: string): { initials: string; color: string } {
  const words = name.split(/[\s_\-./:]+/).filter(Boolean);
  const initials = (words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { initials, color: `hsl(${h % 360} 55% 42%)` };
}

function AgentAvatar({ name }: { name: string }) {
  const { initials, color } = agentIdentity(name);
  return (
    <span
      aria-hidden="true"
      data-avatar
      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
      style={{ backgroundColor: color }}
    >
      {initials}
    </span>
  );
}

/** The first line with text, without Markdown marks, for the collapsed preview of an agent message. */
export function firstLine(text: string, max = 160): string {
  const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  const plain = line
    .replace(/^(#{1,6}\s+|[-*+]\s+|>\s*|\d+\.\s+)/, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim();
  return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain;
}

/** Agent traffic is mostly for Claude: it comes collapsed to its first line, with a toggle to read it all. */
function Collapsible({ text }: { text: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const preview = firstLine(text);
  const hasMore = text.trim() !== preview;
  return (
    <>
      {open || !hasMore ? (
        <MarkdownText text={text} />
      ) : (
        <p data-testid="agent-preview" className="truncate">
          {preview}
        </p>
      )}
      {hasMore && (
        <button type="button" className="mt-1 text-xs font-semibold underline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? t('ui.chat.showLess') : t('ui.chat.showAll')}
        </button>
      )}
    </>
  );
}

/** A teammate's or subagent's message: on the Claude side, with the agent's avatar and name. */
export function AgentBubble({ event }: { event: Agent }) {
  const t = useT();
  const name = event.from || t('ui.chat.agent');
  return (
    <div data-bubble="agent" className="flex max-w-[min(100%,760px)] items-start gap-2 self-start">
      <AgentAvatar name={name} />
      <div className="md min-w-0 break-words rounded-[14px_14px_14px_4px] border border-line bg-field px-3.5 py-2.5 text-[15px] leading-relaxed">
        <p className="mb-1 text-xs font-semibold" style={{ color: agentIdentity(name).color }}>
          {event.from ? t('ui.chat.agentFrom', { name: event.from }) : t('ui.chat.agent')}
        </p>
        <Collapsible text={event.text} />
      </div>
    </div>
  );
}

/**
 * What Claude asked an agent: "Claude → name", collapsed to its first line with a toggle to read it all. A blocked
 * call (its tool result was an error) stays, so the attempt is seen, but dimmed with a "not run" tag and the reason.
 */
export function ToAgentBubble({ event }: { event: ToAgent }) {
  const t = useT();
  const name = event.to || t('ui.chat.agent');
  const blocked = event.blocked === true;
  return (
    <div
      data-bubble="toAgent"
      data-blocked={blocked ? 'true' : undefined}
      className="md min-w-0 max-w-[min(100%,720px)] self-start break-words rounded-[14px_14px_14px_4px] border border-dashed border-line bg-surface/90 px-3.5 py-2 text-sm leading-relaxed text-muted"
    >
      <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
        <span className={blocked ? 'flex items-center gap-1.5 opacity-60' : 'contents'}>
          <span>{t('ui.chat.toAgent')}</span>
          <AgentAvatarSmall name={name} />
          <span style={{ color: agentIdentity(name).color }}>{name}</span>
        </span>
        {blocked && (
          <span className="rounded border border-danger/60 px-1.5 text-[11px] font-semibold text-danger">{t('ui.chat.notRun')}</span>
        )}
      </p>
      <div className={blocked ? 'opacity-60' : undefined}>
        <Collapsible text={event.text} />
      </div>
      {blocked && event.blockedReason && <p className="mt-1 text-xs italic">{event.blockedReason}</p>}
    </div>
  );
}

/** The recap Claude Code writes when you come back after a while: a soft card, apart from the messages. */
export function RecapCard({ text }: { text: string }) {
  const t = useT();
  return (
    <div
      data-bubble="recap"
      className="md max-w-[min(100%,760px)] self-center break-words rounded-xl border border-accent/40 bg-selected px-4 py-3 text-sm leading-relaxed"
    >
      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-accent">{t('ui.chat.recap')}</p>
      <MarkdownText text={text} />
    </div>
  );
}

function AgentAvatarSmall({ name }: { name: string }) {
  const { initials, color } = agentIdentity(name);
  return (
    <span aria-hidden="true" className="flex h-4 w-4 items-center justify-center rounded-full text-[8px] font-bold text-white" style={{ backgroundColor: color }}>
      {initials}
    </span>
  );
}
