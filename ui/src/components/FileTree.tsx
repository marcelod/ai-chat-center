// The file explorer of the side panel (backlog round of 2026-12-04): a tree of the session folder. A folder is
// listed by the hub the first time it is opened; a file the panel can show opens in it. The tree's state lives
// with the conversation (see ChatView), so Back from a file finds the tree as it was left.
import { useEffect, useRef } from 'react';
import type { FolderEntries } from '@shared/fileTypes';
import { useT } from '../i18n';
import { fileKind } from '../filePaths';
import { ChevronIcon, FileIcon } from './icons';
import { goneMessage, type Message } from './SidePanel';

export type { FolderEntries, FolderEntry } from '@shared/fileTypes';

type FolderState = { status: 'loading' } | ({ status: 'error' } & Message) | { status: 'ok'; listing: FolderEntries };
/** The open folders and what was loaded, by relative path ('' is the session folder). */
export type TreeState = { open: Record<string, true>; folders: Record<string, FolderState> };
export const EMPTY_TREE: TreeState = { open: {}, folders: {} };

/** The reason a folder failed to load: the session folder or the session is gone, else by status. */
function folderError(e: unknown): Message {
  const gone = goneMessage(e);
  if (gone) return gone;
  const s = (e as { status?: unknown } | null)?.status;
  if (s === 404) return { key: 'ui.files.notFound' };
  if (s === 403 || s === 400) return { key: 'ui.files.notAllowed' };
  return { key: 'ui.panel.loadFailed' };
}

type Props = {
  /** The session folder, shown above the tree. */
  root: string;
  tree: TreeState;
  /** Changes the tree's state; an update for a session no longer open is dropped by the owner. */
  update: (f: (t: TreeState) => TreeState) => void;
  load: (path: string) => Promise<FolderEntries>;
  onOpen: (path: string) => void;
};

const rowCls = 'flex min-h-11 w-full items-center gap-1.5 rounded-lg pr-2 text-left text-sm';
const indent = (depth: number) => ({ paddingLeft: `${0.5 + depth * 1}rem` });

export function FileTree({ root, tree, update, load, onOpen }: Props) {
  const t = useT();
  // The loader changes identity on every render of the app.
  const loadRef = useRef(load);
  loadRef.current = load;
  const updateRef = useRef(update);
  updateRef.current = update;

  const fetchFolder = (p: string) => {
    const set = updateRef.current;
    set((s) => ({ ...s, folders: { ...s.folders, [p]: { status: 'loading' } } }));
    loadRef.current(p).then(
      (listing) => set((s) => ({ ...s, folders: { ...s.folders, [p]: { status: 'ok', listing } } })),
      (e: unknown) => set((s) => ({ ...s, folders: { ...s.folders, [p]: { status: 'error', ...folderError(e) } } })),
    );
  };
  const fetchRef = useRef(fetchFolder);
  fetchRef.current = fetchFolder;
  const rootMissing = !tree.folders[''];
  useEffect(() => {
    if (rootMissing) fetchRef.current('');
  }, [rootMissing]);

  const toggle = (p: string) => {
    if (tree.open[p]) {
      update((s) => {
        const open = { ...s.open };
        delete open[p];
        return { ...s, open };
      });
      return;
    }
    update((s) => ({ ...s, open: { ...s.open, [p]: true } }));
    const f = tree.folders[p];
    if (!f || f.status === 'error') fetchFolder(p);
  };

  const folder = (p: string, depth: number) => {
    const f = tree.folders[p];
    if (!f || f.status === 'loading') {
      return (
        <li role="status" className="py-1.5 text-sm text-muted" style={indent(depth)}>
          {t('ui.panel.loading')}
        </li>
      );
    }
    if (f.status === 'error') {
      return (
        <li role="alert" className="py-1.5 text-sm text-danger" style={indent(depth)}>
          {t(f.key, f.vars)}
        </li>
      );
    }
    const { entries, truncated } = f.listing;
    return (
      <>
        {entries.length === 0 && (
          <li className="py-1.5 text-sm text-muted" style={indent(depth)}>
            {t('ui.files.empty')}
          </li>
        )}
        {entries.map((e) => {
          if (e.dir) {
            const open = !!tree.open[e.path];
            return (
              <li key={e.path}>
                <button type="button" aria-expanded={open} onClick={() => toggle(e.path)} className={`${rowCls} hover:bg-field`} style={indent(depth)}>
                  <ChevronIcon aria-hidden="true" className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
                  <span className="min-w-0 flex-1 truncate font-medium">{e.name}</span>
                </button>
                {open && <ul>{folder(e.path, depth + 1)}</ul>}
              </li>
            );
          }
          const icon = <FileIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />;
          return (
            <li key={e.path}>
              {fileKind(e.name) ? (
                <button type="button" onClick={() => onOpen(e.path)} title={e.path} className={`${rowCls} hover:bg-field`} style={indent(depth + 1)}>
                  {icon}
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                </button>
              ) : (
                <span title={t('ui.files.cannotOpen')} className={`${rowCls} text-muted opacity-70`} style={indent(depth + 1)}>
                  {icon}
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                </span>
              )}
            </li>
          );
        })}
        {truncated && (
          <li className="py-1.5 text-xs text-muted" style={indent(depth + 1)}>
            {t('ui.files.truncated', { count: entries.length })}
          </li>
        )}
      </>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="truncate border-b border-line px-4 py-1.5 font-mono text-xs text-muted" title={root}>
        {root}
      </p>
      <div className="relative min-h-0 flex-1 overflow-auto px-2 py-2">
        <ul aria-label={t('ui.files.tree')}>{folder('', 0)}</ul>
      </div>
    </div>
  );
}
