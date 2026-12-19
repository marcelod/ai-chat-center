import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import type { PanelApi } from './SidePanel';
import type { FolderEntries } from './FileTree';

// The file explorer in the side panel (backlog round of 2026-12-04).

const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'proj',
  cwd: '/home/me/proj',
  state: 'idle',
  pendingAppMessageIds: [],
  ...over,
});

const tree: Record<string, FolderEntries> = {
  '': {
    path: '',
    entries: [
      { name: 'docs', path: 'docs', dir: true },
      { name: 'empty', path: 'empty', dir: true },
      { name: 'Makefile', path: 'Makefile', dir: false },
      { name: 'README.md', path: 'README.md', dir: false },
    ],
    truncated: false,
  },
  docs: { path: 'docs', entries: [{ name: 'spec.md', path: 'docs/spec.md', dir: false }], truncated: true },
  empty: { path: 'empty', entries: [], truncated: false },
};

function api(over: Partial<PanelApi> = {}) {
  return {
    file: vi.fn(async () => new Blob(['# Spec body'], { type: 'text/markdown' })),
    filesExist: vi.fn(async () => []),
    listFolder: vi.fn(async (p: string) => {
      if (p in tree) return tree[p];
      throw Object.assign(new Error('403'), { status: 403 });
    }),
    ...over,
  };
}

function setup(panel: PanelApi = api(), s = session()) {
  render(
    <LangProvider lang="en">
      <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} panel={panel} />
    </LangProvider>,
  );
  return panel as ReturnType<typeof api>;
}

async function openFiles() {
  await userEvent.click(screen.getByRole('button', { name: 'Conversation actions' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Files' }));
  return screen.findByTestId('side-panel');
}

beforeEach(() => {
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x/1'), revokeObjectURL: vi.fn() });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('file explorer', () => {
  it('the ⋮ menu opens the session folder as a tree in the side panel', async () => {
    const panel = setup();
    const side = await openFiles();
    expect(within(side).getByRole('heading', { name: 'Files' })).toBeTruthy();
    expect(await within(side).findByRole('button', { name: 'docs' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(side).getByRole('button', { name: 'README.md' })).toBeTruthy();
    expect(panel.listFolder).toHaveBeenCalledTimes(1);
    expect(panel.listFolder).toHaveBeenCalledWith('');
  });

  it('folders open and close, listed only when first opened; a cut folder says so; an empty one too', async () => {
    const panel = setup();
    const side = await openFiles();
    const docs = await within(side).findByRole('button', { name: 'docs' });
    await userEvent.click(docs);
    expect(docs).toHaveAttribute('aria-expanded', 'true');
    expect(await within(side).findByRole('button', { name: 'spec.md' })).toBeTruthy();
    expect(within(side).getByText('Showing the first 1 items of this folder.')).toBeTruthy();
    expect(panel.listFolder).toHaveBeenLastCalledWith('docs');
    await userEvent.click(docs);
    expect(docs).toHaveAttribute('aria-expanded', 'false');
    expect(within(side).queryByRole('button', { name: 'spec.md' })).toBeNull();
    await userEvent.click(docs);
    expect(within(side).getByRole('button', { name: 'spec.md' })).toBeTruthy();
    expect(panel.listFolder).toHaveBeenCalledTimes(2); // not listed again
    await userEvent.click(within(side).getByRole('button', { name: 'empty' }));
    expect(await within(side).findByText('Empty folder')).toBeTruthy();
  });

  it('clicking a file opens it in the panel; Back returns to the tree as it was left', async () => {
    const panel = setup();
    const side = await openFiles();
    await userEvent.click(await within(side).findByRole('button', { name: 'docs' }));
    await userEvent.click(await within(side).findByRole('button', { name: 'spec.md' }));
    expect(await within(side).findByRole('heading', { name: 'spec.md' })).toBeTruthy();
    expect(await within(side).findByText('Spec body')).toBeTruthy();
    expect(panel.file).toHaveBeenCalledWith('docs/spec.md');
    await userEvent.click(within(side).getByRole('button', { name: 'Back' }));
    expect(within(side).getByRole('button', { name: 'docs' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(side).getByRole('button', { name: 'spec.md' })).toBeTruthy();
    expect(panel.listFolder).toHaveBeenCalledTimes(2);
  });

  it('a file the panel cannot show is listed but not clickable', async () => {
    setup();
    const side = await openFiles();
    await within(side).findByRole('button', { name: 'docs' });
    expect(within(side).queryByRole('button', { name: 'Makefile' })).toBeNull();
    expect(within(side).getByText('Makefile')).toBeTruthy();
  });

  it('a folder that fails to load says so', async () => {
    setup(api({ listFolder: vi.fn(async () => Promise.reject(Object.assign(new Error('403'), { status: 403 }))) }));
    const side = await openFiles();
    expect(await within(side).findByText("This folder can't be shown here.")).toBeTruthy();
  });

  it('a session folder that no longer exists, a session gone and a folder not found each say so (backlog 2026-12-13)', async () => {
    const fail = (o: object) => api({ listFolder: vi.fn(async () => Promise.reject(Object.assign(new Error('404'), { status: 404, ...o }))) });
    const cases: [object, string][] = [
      [{ code: 'folder-gone', folder: '/home/me/proj/.claude/worktrees/x' }, 'The session was in /home/me/proj/.claude/worktrees/x, which no longer exists.'],
      [{ code: 'no-session' }, 'This session no longer exists.'],
      [{ code: 'file-not-found' }, 'Folder not found.'],
    ];
    for (const [o, text] of cases) {
      const r = render(
        <LangProvider lang="en">
          <ChatView session={session()} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} panel={fail(o)} />
        </LangProvider>,
      );
      const side = await openFiles();
      expect((await within(side).findByRole('alert')).textContent).toBe(text);
      r.unmount();
    }
  });

  it('a late answer for a folder after the session changed is dropped', async () => {
    const releases: ((l: FolderEntries) => void)[] = [];
    const listFolder = vi.fn(() => new Promise<FolderEntries>((r) => releases.push(r)));
    const panel = api({ listFolder });
    const view = (s: SessionView) => (
      <LangProvider lang="en">
        <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} panel={panel} />
      </LangProvider>
    );
    const r = render(view(session()));
    await openFiles();
    r.rerender(view(session({ sessionId: 's2' })));
    expect(screen.queryByTestId('side-panel')).toBeNull();
    // The tree of the new session is open, its own listing still on the way, when the old answer comes back.
    const side = await openFiles();
    await act(async () => releases[0](tree['']));
    expect(within(side).queryByRole('button', { name: 'docs' })).toBeNull();
    const other: FolderEntries = { path: '', entries: [{ name: 'other.md', path: 'other.md', dir: false }], truncated: false };
    await act(async () => releases.slice(1).forEach((r) => r(other)));
    expect(within(side).getByRole('button', { name: 'other.md' })).toBeTruthy();
    expect(within(side).queryByRole('button', { name: 'docs' })).toBeNull();
  });

  it('no Files item without a folder lister', async () => {
    render(
      <LangProvider lang="en">
        <ChatView session={session()} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onRename={async () => {}} panel={api({ listFolder: undefined })} />
      </LangProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Conversation actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Files' })).toBeNull();
  });
});
