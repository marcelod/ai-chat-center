import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { StartTemplate, StartTemplatesResponse } from '@shared/types';
import type { Folder, NewSessionInput } from '../api';
import { useT } from '../i18n';
import { readLastTemplate, saveLastTemplate } from '../prefs';
import { FolderBrowser, folderErrorKey, type Browse } from './FolderBrowser';
import { useBackdropClose } from './useBackdropClose';
import { useDialogKeys } from './useDialogKeys';

// A new background session from the app (spec 2026-11-25-app-batch): a recent folder or any folder inside the
// home folder picked in the browser (spec 2026-11-25-any-folder), an optional name, model, effort and start template
// (a skill or agent of the user, backlog idea 32). The hub runs `claude --bg … "/ai-chat-center:cc"`.

/** Model aliases offered; '' keeps the default of Claude Code. */
export const MODELS = ['', 'opus', 'sonnet', 'haiku', 'fable'] as const;
export const EFFORTS = ['', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
/** The hub's rule (bgSessions.isSessionName). */
export const validName = (v: string) => v === '' || (v.length <= 60 && /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(v) && v.trim() === v);
/** The hub's rule for a worktree name (bgSessions.isWorktreeName): it names a folder and a git branch. */
export const validWorktree = (v: string) =>
  v.length <= 64 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(v) && !v.includes('..') && !v.endsWith('.') && !v.endsWith('.lock');

type Props = {
  loadFolders: () => Promise<Folder[]>;
  browse: Browse;
  onStart: (input: NewSessionInput) => Promise<void>;
  onClose: () => void;
  /** The start templates the hub offers for a folder; without it the field is not shown. */
  loadTemplates?: (cwd: string) => Promise<StartTemplatesResponse>;
};

/** A template as a select value: `<kind>:<name>` ('' is None). */
const templateKey = (t: Pick<StartTemplate, 'kind' | 'name'>) => `${t.kind}:${t.name}`;

const field = 'min-h-11 w-full rounded-lg border border-field-border bg-surface px-3 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/30';

export function NewSessionDialog({ loadFolders, browse, onStart, onClose, loadTemplates }: Props) {
  const t = useT();
  const titleId = useId();
  const [browsing, setBrowsing] = useState(false);
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [cwd, setCwd] = useState('');
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState('');
  const [isolated, setIsolated] = useState(false);
  const [worktree, setWorktree] = useState('');
  const [templates, setTemplates] = useState<StartTemplatesResponse | null>(null);
  const [templatesFailed, setTemplatesFailed] = useState(false);
  /** The chosen template ('' is None), starting from the last one chosen; kept only while the folder lists it. */
  const [template, setTemplate] = useState(readLastTemplate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLSelectElement>(null);
  const box = useRef<HTMLFormElement>(null);

  useEffect(() => {
    let live = true;
    loadFolders()
      .then((f) => {
        if (!live) return;
        setFolders(f);
        setCwd((c) => c || (f[0]?.cwd ?? ''));
        if (f.length === 0) setBrowsing(true);
      })
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, [loadFolders]);
  useEffect(() => {
    if (folders) first.current?.focus();
  }, [folders]);
  // The templates of the chosen folder (its own .claude skills and agents count): asked again when it changes. A
  // list that fails or is still loading never stops a start with None.
  useEffect(() => {
    if (!loadTemplates || !cwd) return;
    let live = true;
    setTemplates(null);
    setTemplatesFailed(false);
    loadTemplates(cwd)
      .then((r) => {
        if (!live) return;
        setTemplates(r);
        setTemplate((cur) => (r.templates.some((x) => templateKey(x) === cur) ? cur : ''));
      })
      .catch(() => {
        if (!live) return;
        setTemplatesFailed(true);
        setTemplate('');
      });
    return () => {
      live = false;
    };
  }, [loadTemplates, cwd]);

  /** A folder picked in the browser that is not a recent one: shown first in the list. */
  const picked = cwd && !(folders ?? []).some((f) => f.cwd === cwd) ? cwd : null;
  const options = [...(picked ? [picked] : []), ...(folders ?? []).map((f) => f.cwd)];
  const nameOk = validName(name.trim());
  // A recent folder known to be outside git cannot have a worktree; a picked one (unknown) is checked by the hub.
  const notGit = (folders ?? []).find((f) => f.cwd === cwd)?.git === false;
  const useWorktree = isolated && !notGit;
  const wt = worktree.trim();
  const worktreeOk = !useWorktree || validWorktree(wt);
  const chosen = templates?.templates.find((x) => templateKey(x) === template);
  const skills = templates?.templates.filter((x) => x.kind === 'skill') ?? [];
  const agents = templates?.templates.filter((x) => x.kind === 'agent') ?? [];
  const label = (x: StartTemplate) => (x.scope === 'project' ? t('ui.newSession.templateFolder', { name: x.name }) : x.name);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!cwd || busy || !validName(n) || !worktreeOk) return;
    setBusy(true);
    setError(null);
    try {
      await onStart({
        cwd,
        ...(n ? { name: n } : {}),
        ...(useWorktree ? { worktree: wt } : {}),
        ...(model ? { model } : {}),
        ...(effort ? { effort } : {}),
        ...(chosen ? { template: { kind: chosen.kind, name: chosen.name } } : {}),
      });
      // Remembered only when the list was there to choose from: a start before it loaded keeps the last choice.
      if (templates) saveLastTemplate(chosen ? templateKey(chosen) : '');
      onClose();
    } catch (err) {
      const { detail, code } = (err ?? {}) as { detail?: unknown; code?: unknown };
      if (code === 'untrusted') setError(t('ui.newSession.untrusted', { folder: cwd }));
      else if (code === 'not-git') setError(t('ui.newSession.notGit'));
      else if (code === 'unknown-template') setError(t('ui.newSession.templateGone'));
      else if (code === 'template-unavailable') setError(t('ui.newSession.templateNoSkillsWindows'));
      else if (typeof code === 'string' && code.startsWith('folder-')) setError(t(folderErrorKey(err)));
      else setError(typeof detail === 'string' && detail ? t('ui.newSession.failedWith', { error: detail }) : t('ui.newSession.failed'));
      setBusy(false);
    }
  };
  useDialogKeys(box, () => {
    if (!busy) onClose();
  });
  const backdropDown = useBackdropClose(onClose, !busy);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={backdropDown}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy || undefined}
        ref={box}
        onSubmit={(e) => void submit(e)}
        className="max-h-full w-full max-w-md overflow-y-auto rounded-xl border border-line bg-surface p-4 text-ink shadow-lg"
      >
        <h3 id={titleId} className="mb-1 text-base font-semibold">
          {t('ui.newSession.title')}
        </h3>
        <p className="mb-3 text-sm text-muted">{t('ui.newSession.body')}</p>
        {loadError && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {t('ui.newSession.foldersFailed')}
          </p>
        )}
        {folders && folders.length === 0 && <p className="mb-2 text-sm text-muted">{t('ui.newSession.noFolders')}</p>}
        <label className="mb-3 block text-xs font-semibold text-muted">
          {t('ui.newSession.folder')}
          <select ref={first} value={cwd} onChange={(e) => setCwd(e.target.value)} disabled={!options.length || busy} className={`${field} mt-1 font-mono`}>
            {picked && <option value={picked}>{picked}</option>}
            {(folders ?? []).length > 0 && (
              <optgroup label={t('ui.newSession.recent')}>
                {(folders ?? []).map((f) => (
                  <option key={f.cwd} value={f.cwd}>
                    {f.cwd}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setBrowsing((b) => !b)}
          disabled={busy}
          aria-expanded={browsing}
          className="mb-2 min-h-11 rounded-lg px-3 text-sm text-accent hover:bg-field disabled:opacity-40"
        >
          {browsing ? t('ui.newSession.browseHide') : t('ui.newSession.browse')}
        </button>
        {browsing && (
          <FolderBrowser
            browse={browse}
            disabled={busy}
            onUse={(p) => {
              setCwd(p);
              setBrowsing(false);
              first.current?.focus();
            }}
          />
        )}
        <label className="mb-3 block text-xs font-semibold text-muted">
          {t('ui.newSession.name')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            disabled={busy}
            placeholder={t('ui.newSession.namePlaceholder')}
            aria-invalid={!nameOk || undefined}
            className={`${field} mt-1`}
          />
          {!nameOk && <span className="mt-1 block font-normal text-danger">{t('ui.newSession.nameInvalid')}</span>}
        </label>
        <div className="mb-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={useWorktree}
              onChange={(e) => setIsolated(e.target.checked)}
              disabled={busy || notGit}
              aria-describedby={`${titleId}-wt`}
              className="h-4 w-4 accent-accent"
            />
            {t('ui.newSession.worktree')}
          </label>
          <p id={`${titleId}-wt`} className="text-xs text-muted">
            {notGit ? t('ui.newSession.worktreeNotGit') : t('ui.newSession.worktreeHint')}
          </p>
          {useWorktree && (
            <label className="mt-2 block text-xs font-semibold text-muted">
              {t('ui.newSession.worktreeName')}
              <input
                value={worktree}
                onChange={(e) => setWorktree(e.target.value)}
                maxLength={64}
                disabled={busy}
                placeholder={t('ui.newSession.worktreePlaceholder')}
                aria-invalid={(wt !== '' && !worktreeOk) || undefined}
                className={`${field} mt-1 font-mono`}
              />
              {wt !== '' && !worktreeOk && <span className="mt-1 block font-normal text-danger">{t('ui.newSession.worktreeInvalid')}</span>}
            </label>
          )}
        </div>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <label className="block text-xs font-semibold text-muted">
            {t('ui.newSession.model')}
            <select value={model} onChange={(e) => setModel(e.target.value)} disabled={busy} className={`${field} mt-1`}>
              {MODELS.map((m) => (
                <option key={m} value={m}>
                  {m || t('ui.newSession.default')}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-muted">
            {t('ui.newSession.effort')}
            <select value={effort} onChange={(e) => setEffort(e.target.value)} disabled={busy} className={`${field} mt-1`}>
              {EFFORTS.map((m) => (
                <option key={m} value={m}>
                  {m || t('ui.newSession.default')}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="-mt-1 mb-3 text-xs text-muted">{t('ui.newSession.chosenApply')}</p>
        {loadTemplates && (
          <div className="mb-3">
            <label className="block text-xs font-semibold text-muted">
              {t('ui.newSession.template')}
              <select
                value={chosen ? template : ''}
                onChange={(e) => setTemplate(e.target.value)}
                disabled={busy || !templates}
                aria-describedby={`${titleId}-tpl`}
                className={`${field} mt-1`}
              >
                <option value="">{t('ui.newSession.templateNone')}</option>
                {skills.length > 0 && (
                  <optgroup label={t('ui.newSession.templateSkills')}>
                    {skills.map((x) => (
                      <option key={templateKey(x)} value={templateKey(x)} title={x.description}>
                        {label(x)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {agents.length > 0 && (
                  <optgroup label={t('ui.newSession.templateAgents')}>
                    {agents.map((x) => (
                      <option key={templateKey(x)} value={templateKey(x)} title={x.description}>
                        {label(x)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <div id={`${titleId}-tpl`} className="mt-1 space-y-1 text-xs text-muted">
              {templatesFailed ? (
                <p className="text-danger">{t('ui.newSession.templatesFailed')}</p>
              ) : chosen ? (
                <>
                  {chosen.description && <p className="line-clamp-3 break-words">{chosen.description}</p>}
                  <p>{chosen.kind === 'skill' ? t('ui.newSession.templateSkillHint', { name: chosen.name }) : t('ui.newSession.templateAgentHint', { name: chosen.name })}</p>
                </>
              ) : (
                <p>{t('ui.newSession.templateHint')}</p>
              )}
              {templates?.skillsUnavailable && <p>{t('ui.newSession.templateNoSkillsWindows')}</p>}
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mb-2 break-words text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-lg px-4 text-sm hover:bg-field">
            {t('ui.newSession.cancel')}
          </button>
          <button type="submit" disabled={!cwd || busy || !nameOk || !worktreeOk}className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-contrast disabled:opacity-40">
            {busy ? t('ui.newSession.starting') : t('ui.newSession.start')}
          </button>
        </div>
      </form>
    </div>
  );
}
