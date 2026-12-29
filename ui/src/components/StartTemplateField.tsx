import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { StartTemplate, StartTemplatesResponse } from '@shared/types';
import { useT, type T } from '../i18n';
import { toggleTemplateMark, useTemplateMarks, type TemplateMark, type TemplateMarks } from '../prefs';
import { EyeIcon, EyeOffIcon, StarIcon } from './icons';

// The start template of the "+" dialog (backlog ideas 32 and 34, spec 2026-12-29-start-template-plugins): a plain
// select to choose, with the favorites first and without the hidden ones, and under it a list, closed until asked
// for, to mark them.

/** A template as a select value and a mark: `<kind>:<name>` ('' is None). */
export const templateKey = (t: Pick<StartTemplate, 'kind' | 'name'>) => `${t.kind}:${t.name}`;

/** The name without the plugin's prefix. */
const ownName = (x: StartTemplate) => (x.plugin && x.name.startsWith(`${x.plugin}:`) ? x.name.slice(x.plugin.length + 1) : x.name);
/** "review", "release (this folder)", "coordinator (coordinator plugin)". */
function templateLabel(x: StartTemplate, t: T): string {
  if (x.scope === 'project') return t('ui.newSession.templateFolder', { name: x.name });
  if (x.plugin) return t('ui.newSession.templatePlugin', { name: ownName(x), plugin: x.plugin });
  return x.name;
}

type Props = {
  /** Null while loading. */
  listing: StartTemplatesResponse | null;
  failed: boolean;
  value: string;
  onChange: (key: string) => void;
  disabled: boolean;
  /** The class of the dialog's fields. */
  fieldClass: string;
};

export function StartTemplateField({ listing, failed, value, onChange, disabled, fieldClass }: Props) {
  const t = useT();
  const hintId = useId();
  const marks = useTemplateMarks();
  const [organizing, setOrganizing] = useState(false);
  const all = listing?.templates ?? [];
  const chosen = all.find((x) => templateKey(x) === value);
  const has = (mark: TemplateMark, x: StartTemplate) => marks[mark].includes(templateKey(x));
  // The chosen one stays in the select even when hidden: the choice (the last one, remembered) is never lost by it.
  const shown = all.filter((x) => !has('hidden', x) || x === chosen);
  const hiddenCount = all.filter((x) => has('hidden', x)).length;
  const groups: Array<[string, StartTemplate[]]> = [
    [t('ui.newSession.templateFavorites'), shown.filter((x) => has('favorite', x))],
    [t('ui.newSession.templateSkills'), shown.filter((x) => x.kind === 'skill' && !has('favorite', x))],
    [t('ui.newSession.templateAgents'), shown.filter((x) => x.kind === 'agent' && !has('favorite', x))],
  ];
  return (
    <div>
      <label className="block text-[13px] font-semibold text-ink">
        {t('ui.newSession.template')}
        <select value={chosen ? value : ''} onChange={(e) => onChange(e.target.value)} disabled={disabled || !listing} aria-describedby={hintId} className={`${fieldClass} mt-1`}>
          <option value="">{listing || failed ? t('ui.newSession.templateNone') : t('ui.newSession.loading')}</option>
          {groups.map(
            ([title, list]) =>
              list.length > 0 && (
                <optgroup key={title} label={title}>
                  {list.map((x) => (
                    <option key={templateKey(x)} value={templateKey(x)} title={x.description}>
                      {templateLabel(x, t)}
                    </option>
                  ))}
                </optgroup>
              ),
          )}
        </select>
      </label>
      <div id={hintId} className="mt-1 space-y-1 text-xs text-muted">
        {failed ? (
          <p className="text-danger">{t('ui.newSession.templatesFailed')}</p>
        ) : chosen ? (
          <>
            {chosen.description && <p className="line-clamp-3 break-words">{chosen.description}</p>}
            <p className="break-words">{chosen.kind === 'skill' ? t('ui.newSession.templateSkillHint', { name: chosen.name }) : t('ui.newSession.templateAgentHint', { name: chosen.name })}</p>
          </>
        ) : (
          <p>{t('ui.newSession.templateHint')}</p>
        )}
        {listing?.pluginsFailed && <p>{t('ui.newSession.templatePluginsFailed')}</p>}
        {listing?.skillsUnavailable && <p>{t('ui.newSession.templateNoSkillsWindows')}</p>}
      </div>
      {all.length > 0 && (
        <button
          type="button"
          onClick={() => setOrganizing((o) => !o)}
          disabled={disabled}
          aria-expanded={organizing}
          className="min-h-11 rounded-lg px-1 text-left text-[13px] text-accent hover:underline disabled:opacity-40"
        >
          {organizing ? t('ui.newSession.organizeHide') : hiddenCount > 0 ? t('ui.newSession.organizeHidden', { count: hiddenCount }) : t('ui.newSession.organize')}
        </button>
      )}
      {organizing && all.length > 0 && <Organizer templates={all} marks={marks} disabled={disabled} />}
    </div>
  );
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * The list where templates are marked as favorite or hidden, with a search. The ones already hidden come first, so
 * they are easy to find; a row never moves while the list is open, so a mark can be undone in place. The list is one
 * Tab stop: the arrow keys move inside it.
 */
function Organizer({ templates, marks, disabled }: { templates: StartTemplate[]; marks: TemplateMarks; disabled: boolean }) {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('');
  const box = useRef<HTMLDivElement>(null);
  // It opens at the end of the dialog, mostly below what is seen.
  // Braces, not an expression body: Chrome's scrollIntoView returns a promise, and an effect must return a cleanup
  // function or nothing.
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);
  const marksAtOpen = useRef(marks);
  marksAtOpen.current = marks;
  // Only a new listing regroups the rows (reopening mounts this again), not a mark made here.
  const groups = useMemo(() => {
    const { hidden } = marksAtOpen.current;
    const was = (x: StartTemplate) => hidden.includes(templateKey(x));
    return [
      { id: 'hidden', title: 'ui.newSession.organizeHiddenGroup', list: templates.filter(was) },
      { id: 'skill', title: 'ui.newSession.templateSkills', list: templates.filter((x) => !was(x) && x.kind === 'skill') },
      { id: 'agent', title: 'ui.newSession.templateAgents', list: templates.filter((x) => !was(x) && x.kind === 'agent') },
    ];
  }, [templates]);
  const words = norm(query).split(/\s+/).filter(Boolean);
  const match = (x: StartTemplate) => {
    const text = norm(`${x.name} ${x.description ?? ''}`);
    return words.every((w) => text.includes(w));
  };
  const visible = groups.map((g) => ({ ...g, list: g.list.filter(match) })).filter((g) => g.list.length > 0);
  const stops = visible.flatMap((g) => g.list.flatMap((x) => [`favorite ${templateKey(x)}`, `hidden ${templateKey(x)}`]));
  const stop = stops.includes(active) ? active : stops[0];

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-mark]'));
    const i = buttons.indexOf(e.target as HTMLButtonElement);
    // Two buttons per row.
    const last = buttons.length - 2 + (i % 2);
    const to = { ArrowDown: i + 2, ArrowUp: i - 2, ArrowRight: i % 2 === 0 ? i + 1 : i, ArrowLeft: i % 2 === 1 ? i - 1 : i, Home: i % 2, End: last }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    buttons[to]?.focus();
  };
  const toggle = (x: StartTemplate, mark: TemplateMark) => {
    const key = templateKey(x);
    const on = marks[mark].includes(key);
    const Icon = mark === 'favorite' ? StarIcon : on ? EyeOffIcon : EyeIcon;
    const label = t(mark === 'favorite' ? 'ui.newSession.markFavorite' : 'ui.newSession.markHidden', { name: templateLabel(x, t) });
    return (
      <button
        type="button"
        data-mark={mark}
        aria-pressed={on}
        aria-label={label}
        title={label}
        disabled={disabled}
        tabIndex={stop === `${mark} ${key}` ? 0 : -1}
        onFocus={() => setActive(`${mark} ${key}`)}
        onClick={() => toggleTemplateMark(key, mark)}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg -outline-offset-2 hover:bg-field disabled:opacity-40 ${on ? 'text-accent' : 'text-muted'}`}
      >
        <Icon width={18} height={18} {...(mark === 'favorite' && on ? { fill: 'currentColor' } : {})} />
      </button>
    );
  };

  return (
    <div ref={box} role="group" aria-label={t('ui.newSession.organizer')} className="rounded-lg border border-line p-2">
      <p className="px-1 pb-2 text-xs text-muted">
        {t('ui.newSession.organizeHelp')}
      </p>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter never submits the dialog (starting the session) from here.
          if (e.key === 'Enter') e.preventDefault();
        }}
        disabled={disabled}
        aria-label={t('ui.newSession.organizeSearch')}
        placeholder={t('ui.newSession.organizeSearch')}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        className="min-h-11 w-full min-w-0 rounded-lg border border-field-border bg-surface px-3 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
      />
      <p role="status" className={words.length > 0 && visible.length === 0 ? 'px-1 py-3 text-sm text-muted' : 'sr-only'}>
        {words.length === 0 ? '' : visible.length === 0 ? t('ui.newSession.organizeNone') : t('ui.newSession.organizeFound', { count: stops.length / 2 })}
      </p>
      <div onKeyDown={onKeyDown} className="mt-1 max-h-72 overflow-y-auto">
        {visible.map((g) => (
          <div key={g.id}>
            <p id={`${id}-${g.id}`} className="px-1 pb-1 pt-2 text-xs font-semibold text-muted">
              {t(g.title)}
            </p>
            <ul aria-labelledby={`${id}-${g.id}`}>
              {g.list.map((x) => {
                const off = marks.hidden.includes(templateKey(x));
                return (
                  <li key={templateKey(x)} className="flex min-h-11 items-center gap-0.5 rounded-lg pl-1">
                    <span className={`min-w-0 flex-1 ${off ? 'text-muted' : ''}`} title={x.description}>
                      <span className={`block truncate text-sm ${off ? 'line-through' : ''}`}>{ownName(x)}</span>
                      {x.scope !== 'user' && (
                        <span className="block truncate text-xs text-muted">{x.plugin ? t('ui.newSession.fromPlugin', { plugin: x.plugin }) : t('ui.newSession.fromFolder')}</span>
                      )}
                    </span>
                    {toggle(x, 'favorite')}
                    {toggle(x, 'hidden')}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
