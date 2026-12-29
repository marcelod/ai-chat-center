import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { shortSkillName, type SessionRole, type SkillUse } from '@shared/skills';
import type { SessionView } from '@shared/types';
import { formatWhen } from '../format';
import { useLang, useT, type T } from '../i18n';
import { AgentIcon, SkillIcon } from './icons';

// What defines a session's role (spec 2026-12-29-session-skill-tag): the agent it was started with, or the first
// skill the person called in the conversation. Neutral on purpose, and the first thing to give up its room.

/** "Skill loaded in this conversation: coordinator:coordinator (from a plugin)", "Started with the agent reviewer". */
export function roleTip(role: SessionRole, t: T): string {
  if (role.kind === 'agent') return t('ui.role.agentTip', { name: role.name });
  return t('ui.role.skillTip', { name: role.name }) + (role.origin ? ` (${t(`ui.role.origin.${role.origin}`)})` : '');
}

const TAG = 'inline-flex h-[18px] min-w-0 items-center gap-1 rounded-md border border-line px-1.5 text-[11px] font-normal leading-none text-muted';

function Label({ role }: { role: SessionRole }) {
  const Icon = role.kind === 'agent' ? AgentIcon : SkillIcon;
  return (
    <>
      <Icon width={11} height={11} className="shrink-0" />
      <span aria-hidden="true" className="truncate leading-[16px]">
        {shortSkillName(role.name)}
      </span>
    </>
  );
}

/** The tag alone (the session list, the overview); nothing when the role is not known. */
export function RoleTag({ role, className = '' }: { role?: SessionRole; className?: string }) {
  const t = useT();
  if (!role) return null;
  const tip = roleTip(role, t);
  return (
    <span data-role-tag={role.kind} title={tip} className={`${TAG} ${className}`}>
      <Label role={role} />
      <span className="sr-only">{tip}</span>
    </span>
  );
}

function SkillRow({ use }: { use: SkillUse }) {
  const t = useT();
  const lang = useLang();
  const by = [use.you > 0 ? t('ui.role.byYou', { n: use.you }) : '', use.claude > 0 ? t('ui.role.byClaude', { n: use.claude }) : ''].filter(Boolean);
  return (
    <li className="flex flex-col gap-0.5 px-2.5 py-1.5">
      <span className="break-words text-[13px] font-semibold text-ink">{use.name}</span>
      <span>
        {[...(use.origin ? [t(`ui.role.origin.${use.origin}`)] : []), t('ui.role.first', { time: formatWhen(use.firstAt, lang) }), ...by].join(' · ')}
      </span>
    </li>
  );
}

/**
 * The tag in the conversation header, with "+N" for the other skills (or "N skills" when nothing defines the role):
 * a click opens the list of all of them.
 */
export function RoleInfo({ session }: { session: Pick<SessionView, 'role' | 'skills'> }) {
  const t = useT();
  const { role, skills = [] } = session;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>();
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!role && skills.length === 0) return null;
  const main = role?.kind === 'skill' ? skills.find((s) => s.name === role.name) : undefined;
  const list = main ? [main, ...skills.filter((s) => s !== main)] : skills;
  const others = list.length - (main ? 1 : 0);
  const count = role ? t(others === 1 ? 'ui.role.moreOne' : 'ui.role.more', { n: others }) : t(others === 1 ? 'ui.role.countOne' : 'ui.role.count', { n: others });
  const label = [role ? roleTip(role, t) : '', others > 0 ? count : ''].filter(Boolean).join(', ');

  const toggle = () => {
    const at = box.current?.getBoundingClientRect();
    if (at) {
      // Inside the window whatever the column (a phone, two conversations side by side).
      const w = Math.min(304, window.innerWidth - 16);
      const left = Math.max(8, Math.min(at.left, window.innerWidth - w - 8));
      setPos({ left: left - at.left, width: w, maxHeight: Math.max(160, Math.min(360, window.innerHeight - at.bottom - 12)) });
    }
    setOpen((o) => !o);
  };

  return (
    <span ref={box} data-testid="role-info" className="relative inline-flex min-w-0 max-w-full @md:max-w-[50%]">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={label}
        title={role ? roleTip(role, t) : undefined}
        onClick={toggle}
        // The tag is small: the area that takes the tap is taller than what is drawn.
        className="relative inline-flex min-w-0 items-center gap-1 rounded-md font-sans hover:text-ink before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']"
      >
        {role && (
          <span data-role-tag={role.kind} className={`${TAG} bg-surface hover:bg-field`}>
            <Label role={role} />
          </span>
        )}
        {others > 0 && (
          <span aria-hidden="true" data-role-more className={`${TAG} shrink-0 whitespace-nowrap bg-surface hover:bg-field`}>
            {role ? `+${others}` : count}
          </span>
        )}
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={t('ui.role.list')}
          tabIndex={-1}
          style={pos}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            e.preventDefault();
            setOpen(false);
            button.current?.focus();
          }}
          onBlur={(e) => {
            if (e.relatedTarget && !box.current?.contains(e.relatedTarget as Node)) setOpen(false);
          }}
          className="absolute top-full z-30 mt-1.5 overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1.5 text-left font-sans text-xs text-muted shadow-lg outline-none"
        >
          {role?.kind === 'agent' && <p className="break-words px-2.5 py-1.5 text-[13px] text-ink">{roleTip(role, t)}</p>}
          {list.length > 0 && (
            <>
              <p className="px-2.5 pb-1 pt-1 text-[11.5px] font-semibold uppercase tracking-wide">{t('ui.role.list')}</p>
              <ul>
                {list.map((s) => (
                  <SkillRow key={s.name} use={s} />
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </span>
  );
}
