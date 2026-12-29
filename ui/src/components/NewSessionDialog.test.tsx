import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StartTemplatesResponse } from '@shared/types';
import { LangProvider } from '../i18n';
import { NewSessionDialog, validName, validWorktree } from './NewSessionDialog';
import { ApiError, type FolderListing } from '../api';

// Spec 2026-11-25-app-batch: a new background session from the app.

const folders = [
  { cwd: '/home/me/billing', lastUsed: '2026-11-25T00:00:00.000Z' },
  { cwd: '/home/me/site', lastUsed: '2026-11-24T00:00:00.000Z' },
];

const tree: Record<string, FolderListing> = {
  '/home/me': { path: '/home/me', parent: null, entries: [{ name: 'new-proj', path: '/home/me/new-proj' }], truncated: false },
  '/home/me/new-proj': { path: '/home/me/new-proj', parent: '/home/me', entries: [], truncated: false },
};
const fakeBrowse = vi.fn(async (p?: string, hidden?: boolean) => {
  void hidden;
  const l = tree[p ?? '/home/me'];
  if (!l) throw Object.assign(new ApiError(403, 'folder-outside'));
  return l;
});

function open(onStart = vi.fn(async () => {}), onClose = vi.fn(), opts: { recent?: typeof folders; browse?: typeof fakeBrowse; lang?: 'en' | 'pt-BR' } = {}) {
  render(
    <LangProvider lang={opts.lang ?? 'en'}>
      <NewSessionDialog loadFolders={async () => opts.recent ?? folders} browse={opts.browse ?? fakeBrowse} onStart={onStart} onClose={onClose} />
    </LangProvider>,
  );
  return { onStart, onClose };
}

describe('NewSessionDialog keyboard', () => {
  it('Tab stays inside the dialog, and Escape still closes it after a full round', async () => {
    const onClose = vi.fn();
    render(
      <LangProvider lang="en">
        <button type="button">page behind</button>
        <NewSessionDialog loadFolders={async () => folders} browse={fakeBrowse} onStart={vi.fn(async () => {})} onClose={onClose} />
      </LangProvider>,
    );
    const user = userEvent.setup();
    const d = await screen.findByRole('dialog');
    await screen.findByRole('combobox', { name: 'Folder' });
    for (let i = 0; i < 12; i++) {
      await user.tab();
      expect(d.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 12; i++) {
      await user.tab({ shift: true });
      expect(d.contains(document.activeElement)).toBe(true);
    }
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
  it('Escape closes it even when the focus is outside the dialog', async () => {
    const { onClose } = open();
    await screen.findByRole('combobox', { name: 'Folder' });
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('NewSessionDialog', () => {
  it('starts in the chosen folder with the chosen name, model and effort, then closes', async () => {
    const { onStart, onClose } = open();
    const user = userEvent.setup();
    const folder = await screen.findByRole('combobox', { name: 'Folder' });
    expect((folder as HTMLSelectElement).value).toBe('/home/me/billing'); // most recent first
    await user.selectOptions(folder, '/home/me/site');
    await user.type(screen.getByRole('textbox', { name: 'Name (optional)' }), 'site fixes');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Model' }), 'sonnet');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Effort' }), 'high');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/site', name: 'site fixes', model: 'sonnet', effort: 'high' });
    expect(onClose).toHaveBeenCalled();
  });

  it('the initial mode (spec 2026-12-15-permission-mode): Default sends nothing; the four modes, never Bypass', async () => {
    const { onStart } = open();
    const user = userEvent.setup();
    await screen.findByRole('combobox', { name: 'Folder' });
    const mode = screen.getByRole('combobox', { name: 'Initial mode' });
    const options = [...(mode as HTMLSelectElement).options].map((o) => o.textContent);
    expect(options).toEqual(["Default (Claude Code's setting)", 'Automatic', 'Manual', 'Accept edits', 'Plan']);
    expect(screen.getByText(/Bypass permissions is not offered here/)).toBeInTheDocument();
    await user.selectOptions(mode, 'plan');
    expect(screen.getByText('Reads and plans; changes nothing until you approve the plan.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing', permissionMode: 'plan' });
  });

  it('defaults send only the folder', async () => {
    const { onStart } = open();
    await screen.findByRole('combobox', { name: 'Folder' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing' });
  });

  it('an invalid name blocks Start', async () => {
    open();
    const user = userEvent.setup();
    await screen.findByRole('combobox', { name: 'Folder' });
    await user.type(screen.getByRole('textbox', { name: 'Name (optional)' }), 'a"b');
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(validName('ação 2')).toBe(true);
    expect(validName('a&b')).toBe(false);
  });

  it('a failure shows the output of claude --bg and keeps the dialog open', async () => {
    const onStart = vi.fn(async () => Promise.reject(Object.assign(new Error('502'), { status: 502, detail: 'Workspace not trusted.' })));
    const { onClose } = open(onStart);
    await screen.findByRole('combobox', { name: 'Folder' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Workspace not trusted.');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('claude nowhere (claude-missing) says so', async () => {
    const onStart = vi.fn(async () => Promise.reject(Object.assign(new Error('503'), { status: 503, code: 'claude-missing' })));
    open(onStart);
    await screen.findByRole('combobox', { name: 'Folder' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
    expect((await screen.findByRole('alert')).textContent).toContain("can't find the claude command");
  });

  it('a folder deleted after it was listed (folder-missing) says so', async () => {
    const onStart = vi.fn(async () => Promise.reject(Object.assign(new Error('400'), { status: 400, code: 'folder-missing' })));
    open(onStart);
    await screen.findByRole('combobox', { name: 'Folder' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
    expect((await screen.findByRole('alert')).textContent).toContain("This folder doesn't exist.");
  });

  describe('any folder (spec 2026-11-25-any-folder)', () => {
    it('browses from the home folder, enters a subfolder, uses it and starts there', async () => {
      const { onStart } = open();
      const user = userEvent.setup();
      await screen.findByRole('combobox', { name: 'Folder' });
      await user.click(screen.getByRole('button', { name: 'Browse folders…' }));
      const browser = await screen.findByRole('group', { name: 'Folder browser' });
      await within(browser).findByRole('button', { name: 'new-proj' });
      expect(screen.getByRole('button', { name: 'Up one folder' })).toBeDisabled(); // the home folder: no parent
      await user.click(within(browser).getByRole('button', { name: 'new-proj' }));
      expect(await within(browser).findByText('No subfolders here.')).toBeTruthy();
      expect((screen.getByRole('textbox', { name: 'Or type or paste a full path' }) as HTMLInputElement).value).toBe('/home/me/new-proj');
      expect(screen.getByRole('button', { name: 'Up one folder' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Use this folder' }));
      expect(screen.queryByRole('group', { name: 'Folder browser' })).toBeNull();
      expect((screen.getByRole('combobox', { name: 'Folder' }) as HTMLSelectElement).value).toBe('/home/me/new-proj');
      await user.click(screen.getByRole('button', { name: 'Start' }));
      expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/new-proj' });
    });

    it('a typed path goes there with Enter (never starts the session); a path outside home shows the hub refusal', async () => {
      const { onStart } = open();
      const user = userEvent.setup();
      await screen.findByRole('combobox', { name: 'Folder' });
      await user.click(screen.getByRole('button', { name: 'Browse folders…' }));
      await within(screen.getByRole('group', { name: 'Folder browser' })).findByRole('button', { name: 'new-proj' });
      const field = screen.getByRole('textbox', { name: 'Or type or paste a full path' });
      await user.clear(field);
      await user.type(field, '/etc{Enter}');
      expect((await screen.findByRole('alert')).textContent).toBe('Only folders inside your home folder can be used.');
      expect(onStart).not.toHaveBeenCalled();
      await user.clear(field);
      await user.type(field, '/home/me/new-proj{Enter}');
      expect(await screen.findByText('No subfolders here.')).toBeTruthy();
      expect(fakeBrowse).toHaveBeenLastCalledWith('/home/me/new-proj', false);
    });

    it('"show hidden folders" asks the hub again with hidden', async () => {
      const browse = vi.fn(fakeBrowse);
      open(undefined, undefined, { browse });
      const user = userEvent.setup();
      await screen.findByRole('combobox', { name: 'Folder' });
      await user.click(screen.getByRole('button', { name: 'Browse folders…' }));
      await screen.findByRole('button', { name: 'new-proj' });
      await user.click(screen.getByRole('checkbox', { name: 'Show hidden folders' }));
      expect(browse).toHaveBeenLastCalledWith('/home/me', true);
    });

    it('with no recent folder, the browser opens at once', async () => {
      open(undefined, undefined, { recent: [] });
      expect(await screen.findByRole('group', { name: 'Folder browser' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    });

    it('says the truncation', async () => {
      const browse = vi.fn(async () => ({ path: '/home/me', parent: null, entries: [{ name: 'a', path: '/home/me/a' }], truncated: true }));
      open(undefined, undefined, { browse });
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Browse folders…' }));
      expect(await screen.findByText('Only the first 1 folders are shown.')).toBeTruthy();
    });

    it('Claude Code refusing the home folder is explained, with no advice to trust it (no raw message)', async () => {
      const raw = 'Workspace not trusted. The home directory is trusted one session at a time — start this from an interactive terminal there, or from a project directory.';
      const onStart = vi.fn(async () => Promise.reject(Object.assign(new ApiError(502, 'home-folder'), { detail: raw })));
      open(onStart);
      await screen.findByRole('combobox', { name: 'Folder' });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
      const msg = (await screen.findByRole('alert')).textContent;
      expect(msg).toContain('Claude Code refused a background session in this folder');
      expect(msg).toContain('Choose a subfolder');
      expect(msg).not.toContain('Yes, I trust this folder');
      expect(msg).not.toContain('Workspace not trusted');
    });

    it('an untrusted folder says how to trust it, in both languages', async () => {
      const onStart = vi.fn(async () => Promise.reject(Object.assign(new ApiError(502, 'untrusted'), { detail: 'Workspace not trusted' })));
      open(onStart, undefined, { lang: 'pt-BR' });
      await screen.findByRole('combobox', { name: 'Pasta' });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Iniciar' }));
      const msg = (await screen.findByRole('alert')).textContent;
      expect(msg).toContain('/home/me/billing');
      expect(msg).toContain('rode claude uma vez');
    });
  });
});

describe('isolated session in a worktree (idea 8)', () => {
  const gitFolders = [
    { cwd: '/home/me/billing', lastUsed: '2026-11-25T00:00:00.000Z', git: true },
    { cwd: '/home/me/notes', lastUsed: '2026-11-24T00:00:00.000Z', git: false },
  ];
  const box = () => screen.getByRole('checkbox', { name: 'Isolated session (worktree)' });

  it('checked, it asks for a worktree name and sends it; Start waits for a valid name', async () => {
    const { onStart } = open(undefined, undefined, { recent: gitFolders });
    const user = userEvent.setup();
    await screen.findByRole('combobox', { name: 'Folder' });
    expect(screen.queryByRole('textbox', { name: 'Worktree name' })).toBeNull();
    await user.click(box());
    const wt = screen.getByRole('textbox', { name: 'Worktree name' });
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled(); // a name is needed
    await user.type(wt, 'a b');
    expect(screen.getByText('Letters, numbers and . _ - only (no spaces), starting with a letter or number.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    await user.clear(wt);
    await user.type(wt, 'billing-fix');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing', worktree: 'billing-fix' });
  });

  it('is disabled for a folder outside git, with the reason; unchecking sends no worktree', async () => {
    const { onStart } = open(undefined, undefined, { recent: gitFolders });
    const user = userEvent.setup();
    const folder = await screen.findByRole('combobox', { name: 'Folder' });
    await user.click(box());
    await user.type(screen.getByRole('textbox', { name: 'Worktree name' }), 'x');
    await user.selectOptions(folder, '/home/me/notes');
    expect(box()).toBeDisabled();
    expect(box()).not.toBeChecked();
    expect(screen.getByText('Only for folders in a git repository.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/notes' });
  });

  it('the hub refusing a folder outside git shows a clear message', async () => {
    const onStart = vi.fn(async () => Promise.reject(new ApiError(400, 'not-git')));
    open(onStart, undefined, { recent: [{ cwd: '/home/me/billing', lastUsed: '2026-11-25T00:00:00.000Z' }] });
    const user = userEvent.setup();
    await screen.findByRole('combobox', { name: 'Folder' });
    await user.click(box()); // unknown (no git flag): allowed, the hub checks
    await user.type(screen.getByRole('textbox', { name: 'Worktree name' }), 'x');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This folder is not in a git repository, so it cannot have a worktree.');
  });

  it('pt-BR labels', async () => {
    open(undefined, undefined, { recent: gitFolders, lang: 'pt-BR' });
    expect(await screen.findByRole('checkbox', { name: 'Sessão isolada (worktree)' })).toBeTruthy();
  });

  it('validWorktree follows the hub rule', () => {
    expect(validWorktree('v1.2_x-y')).toBe(true);
    for (const bad of ['', '-x', 'a b', 'a..b', 'x.', 'x.lock', 'ação', 'a'.repeat(65)]) expect(validWorktree(bad)).toBe(false);
  });
});

describe('NewSessionDialog start template (backlog idea 32)', () => {
  const listing: StartTemplatesResponse = {
    templates: [
      { kind: 'skill', name: 'coordinator', scope: 'user', description: 'Coordinates developer agents.' },
      { kind: 'skill', name: 'release', scope: 'project' },
      { kind: 'agent', name: 'code-reviewer', scope: 'user', description: 'Reviews code' },
    ],
  };
  beforeEach(() => localStorage.clear());
  function openWith(loadTemplates: (cwd: string) => Promise<StartTemplatesResponse>, onStart = vi.fn(async () => {}), lang: 'en' | 'pt-BR' = 'en') {
    render(
      <LangProvider lang={lang}>
        <NewSessionDialog loadFolders={async () => folders} browse={fakeBrowse} onStart={onStart} onClose={vi.fn()} loadTemplates={loadTemplates} />
      </LangProvider>,
    );
    return onStart;
  }
  const field = () => screen.getByRole('combobox', { name: 'Start template' }) as HTMLSelectElement;

  it('offers None, the skills and the agents of the folder; None starts a plain session', async () => {
    const load = vi.fn(async () => listing);
    const onStart = openWith(load);
    await waitFor(() => expect(field()).not.toBeDisabled());
    expect(load).toHaveBeenCalledWith('/home/me/billing');
    expect(within(field()).getAllByRole('option').map((o) => o.textContent)).toEqual(['None', 'coordinator', 'release (this folder)', 'code-reviewer']);
    expect(field().value).toBe('');
    expect(screen.getByText('Start as one of your Claude Code skills or agents.')).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing' });
  });

  it('a skill is sent as a template, says it is typed after connecting, and is remembered for next time', async () => {
    const onStart = openWith(async () => listing);
    const user = userEvent.setup();
    await waitFor(() => expect(field()).not.toBeDisabled());
    await user.selectOptions(field(), 'skill:coordinator');
    expect(screen.getByText('Coordinates developer agents.')).toBeTruthy();
    expect(screen.getByText("Typed as /coordinator once the session has connected. If it doesn't show, type it in the chat.")).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing', template: { kind: 'skill', name: 'coordinator' } });
    cleanup();
    openWith(async () => listing);
    await waitFor(() => expect(field().value).toBe('skill:coordinator'));
  });

  it('an agent says the session runs as it', async () => {
    const onStart = openWith(async () => listing);
    const user = userEvent.setup();
    await waitFor(() => expect(field()).not.toBeDisabled());
    await user.selectOptions(field(), 'agent:code-reviewer');
    expect(screen.getByText('The session runs as the agent code-reviewer.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing', template: { kind: 'agent', name: 'code-reviewer' } });
  });

  it('another folder asks again; a choice it does not list goes back to None', async () => {
    const load = vi.fn(async (cwd: string) => (cwd === '/home/me/billing' ? listing : { templates: [listing.templates[2]] }));
    const onStart = openWith(load);
    const user = userEvent.setup();
    await waitFor(() => expect(field()).not.toBeDisabled());
    await user.selectOptions(field(), 'skill:release');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Folder' }), '/home/me/site');
    await waitFor(() => expect(load).toHaveBeenCalledWith('/home/me/site'));
    await waitFor(() => expect(within(field()).getAllByRole('option')).toHaveLength(2));
    expect(field().value).toBe('');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/site' });
  });

  it('a failed list says so and still lets the session start with None, keeping the remembered choice', async () => {
    localStorage.setItem('acc.lastTemplate', 'skill:coordinator');
    const onStart = openWith(async () => Promise.reject(new ApiError(500)));
    expect(await screen.findByText("Couldn't list the templates.")).toBeTruthy();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Start' }));
    expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing' });
    expect(localStorage.getItem('acc.lastTemplate')).toBe('skill:coordinator');
  });

  it('Windows: only agents, and a line saying skills are not available there', async () => {
    openWith(async () => ({ templates: [listing.templates[2]], skillsUnavailable: true }));
    expect(await screen.findByText("Skills can't start a session on Windows yet; agents can.")).toBeTruthy();
    expect(within(field()).getAllByRole('option').map((o) => o.textContent)).toEqual(['None', 'code-reviewer']);
  });

  it('a template the hub no longer offers shows a clear message', async () => {
    openWith(async () => listing, vi.fn(async () => Promise.reject(new ApiError(400, 'unknown-template'))));
    const user = userEvent.setup();
    await waitFor(() => expect(field()).not.toBeDisabled());
    await user.selectOptions(field(), 'agent:code-reviewer');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect((await screen.findByRole('alert')).textContent).toBe('This template is no longer offered for this folder.');
  });

  it('pt-BR labels', async () => {
    openWith(async () => listing, undefined, 'pt-BR');
    const f = await screen.findByRole('combobox', { name: 'Modelo de início' });
    await waitFor(() => expect(within(f).getAllByRole('option').map((o) => o.textContent)).toEqual(['Nenhum', 'coordinator', 'release (desta pasta)', 'code-reviewer']));
  });

  describe('plugins, favorites and hidden (backlog idea 34)', () => {
    const plugin = (name: string, kind: 'skill' | 'agent' = 'skill') => ({ kind, name, scope: 'plugin' as const, plugin: name.split(':')[0], description: `About ${name}` });
    const full: StartTemplatesResponse = { templates: [...listing.templates, plugin('coordinator:coordinator'), plugin('tools:docs'), plugin('tools:tester', 'agent')] };
    const options = () => within(field()).getAllByRole('option').map((o) => o.textContent);
    const group = (name: string) => within(within(field()).getByRole('group', { name })).getAllByRole('option').map((o) => o.textContent);
    const ready = () => waitFor(() => expect(field()).not.toBeDisabled());
    const organize = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /^Favorites and hidden/ }));
    const start = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Start' }));

    it("a plugin's item shows its plugin, apart from the user's of the same name, and is sent and remembered by its full name", async () => {
      const onStart = openWith(async () => full);
      const user = userEvent.setup();
      await ready();
      expect(options()).toEqual(['None', 'coordinator', 'release (this folder)', 'coordinator (coordinator plugin)', 'docs (tools plugin)', 'code-reviewer', 'tester (tools plugin)']);
      await user.selectOptions(field(), 'skill:coordinator:coordinator');
      expect(screen.getByText(/^Typed as \/coordinator:coordinator once/)).toBeTruthy();
      await start(user);
      expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing', template: { kind: 'skill', name: 'coordinator:coordinator' } });
      cleanup();
      openWith(async () => full);
      await waitFor(() => expect(field().value).toBe('skill:coordinator:coordinator'));
    });

    it('favorites come first and hidden ones leave the list, also the next time; showing one again puts it back', async () => {
      openWith(async () => full);
      const user = userEvent.setup();
      await ready();
      await organize(user);
      await user.click(screen.getByRole('button', { name: 'Favorite: docs (tools plugin)' }));
      await user.click(screen.getByRole('button', { name: 'Hide: release (this folder)' }));
      expect(group('Favorites')).toEqual(['docs (tools plugin)']);
      expect(group('Skills')).toEqual(['coordinator', 'coordinator (coordinator plugin)']);
      cleanup();
      openWith(async () => full);
      await ready();
      expect(options()[1]).toBe('docs (tools plugin)');
      expect(options()).not.toContain('release (this folder)');
      await user.click(screen.getByRole('button', { name: 'Favorites and hidden (1 hidden)…' }));
      const back = within(screen.getByRole('list', { name: 'Hidden' })).getByRole('button', { name: 'Hide: release (this folder)' });
      expect(back.getAttribute('aria-pressed')).toBe('true');
      await user.click(back);
      expect(options()).toContain('release (this folder)');
      // The row stays where it was, so the mark can be undone in place.
      expect(document.activeElement).toBe(back);
    });

    it('closing the list leaves the app on screen where scrollIntoView returns a promise (Chrome): by its link, Cancel and Start', async () => {
      const proto = Element.prototype as unknown as { scrollIntoView: unknown };
      const before = proto.scrollIntoView;
      const intoView = vi.fn(() => Promise.resolve());
      proto.scrollIntoView = intoView;
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
      function App() {
        const [open, setOpen] = useState(true);
        return (
          <LangProvider lang="en">
            <p>The rest of the app</p>
            <button onClick={() => setOpen(true)}>Open again</button>
            {open && <NewSessionDialog loadFolders={async () => folders} browse={fakeBrowse} onStart={async () => {}} onClose={() => setOpen(false)} loadTemplates={async () => full} />}
          </LangProvider>
        );
      }
      try {
        const user = userEvent.setup();
        render(<App />);
        const openList = async () => {
          await ready();
          await organize(user);
          expect(screen.getByRole('searchbox', { name: 'Search skills and agents' })).toBeTruthy();
        };
        await openList();
        await user.click(screen.getByRole('button', { name: 'Hide: coordinator' }));
        await user.click(screen.getByRole('button', { name: 'Close favorites and hidden' }));
        expect(screen.queryByRole('searchbox')).toBeNull();
        expect(screen.getByRole('dialog')).toBeTruthy();
        for (const name of ['Cancel', 'Start']) {
          await openList();
          await user.click(screen.getByRole('button', { name }));
          await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
          expect(screen.getByText('The rest of the app')).toBeTruthy();
          await user.click(screen.getByRole('button', { name: 'Open again' }));
        }
        expect(intoView).toHaveBeenCalledTimes(3);
        expect(errors).not.toHaveBeenCalled();
      } finally {
        proto.scrollIntoView = before;
        errors.mockRestore();
      }
    });

    it('one mark at a time: hiding a favorite takes the star off, and a star shows a hidden one again', async () => {
      openWith(async () => full);
      const user = userEvent.setup();
      await ready();
      await organize(user);
      const star = screen.getByRole('button', { name: 'Favorite: coordinator' });
      const hide = screen.getByRole('button', { name: 'Hide: coordinator' });
      await user.click(star);
      await user.click(hide);
      expect([star, hide].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
      await user.click(star);
      expect([star, hide].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    });

    it('marks of templates that no longer exist, or a damaged record, break nothing and are kept', async () => {
      const raw = JSON.stringify({ favorite: ['skill:gone:gone', 'skill:release'], hidden: ['agent:gone', 7] });
      localStorage.setItem('acc.templateMarks', raw);
      openWith(async () => full);
      const user = userEvent.setup();
      await ready();
      expect(group('Favorites')).toEqual(['release (this folder)']);
      // Nothing listed here is hidden, so the button counts none.
      await user.click(screen.getByRole('button', { name: 'Favorites and hidden…' }));
      await user.click(screen.getByRole('button', { name: 'Hide: docs (tools plugin)' }));
      expect(JSON.parse(localStorage.getItem('acc.templateMarks')!)).toEqual({ favorite: ['skill:gone:gone', 'skill:release'], hidden: ['agent:gone', 'skill:tools:docs'] });
      cleanup();
      for (const bad of ['{', 'null', '[]', '{"favorite":3}']) {
        localStorage.setItem('acc.templateMarks', bad);
        openWith(async () => full);
        await ready();
        expect(options()).toHaveLength(7);
        cleanup();
      }
    });

    it('the remembered choice stays chosen when it is hidden', async () => {
      localStorage.setItem('acc.lastTemplate', 'skill:tools:docs');
      localStorage.setItem('acc.templateMarks', JSON.stringify({ favorite: [], hidden: ['skill:tools:docs'] }));
      openWith(async () => full);
      await waitFor(() => expect(field().value).toBe('skill:tools:docs'));
    });

    it('search narrows the rows by name, plugin or description; Enter there never starts the session', async () => {
      const onStart = openWith(async () => full);
      const user = userEvent.setup();
      await ready();
      await organize(user);
      await user.type(screen.getByRole('searchbox', { name: 'Search skills and agents' }), 'TOOLS{Enter}');
      expect(onStart).not.toHaveBeenCalled();
      expect(screen.getAllByRole('button', { name: /^Favorite: / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Favorite: docs (tools plugin)', 'Favorite: tester (tools plugin)']);
      expect(screen.getByRole('status').textContent).toBe('2 found');
      await user.type(screen.getByRole('searchbox', { name: 'Search skills and agents' }), 'zzz');
      expect(screen.getByRole('status').textContent).toBe('Nothing matches.');
    });

    it('the rows are one Tab stop; arrows, Home and End move inside them', async () => {
      openWith(async () => full);
      const user = userEvent.setup();
      await ready();
      await organize(user);
      const at = () => document.activeElement?.getAttribute('aria-label');
      await user.click(screen.getByRole('searchbox', { name: 'Search skills and agents' }));
      await user.tab();
      expect(at()).toBe('Favorite: coordinator');
      await user.keyboard('{ArrowDown}');
      expect(at()).toBe('Favorite: release (this folder)');
      await user.keyboard('{ArrowRight}{ArrowRight}');
      expect(at()).toBe('Hide: release (this folder)');
      await user.keyboard('{End}');
      expect(at()).toBe('Hide: tester (tools plugin)');
      await user.keyboard('{ArrowDown}{Home}{ArrowLeft}{ArrowUp}');
      expect(at()).toBe('Favorite: coordinator');
      await user.keyboard(' ');
      expect(group('Favorites')).toEqual(['coordinator']);
      await user.tab();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBe(document.activeElement);
    });

    it('plugins that cannot be told: the rest is offered, with a line saying so, and the remembered plugin choice is kept', async () => {
      localStorage.setItem('acc.lastTemplate', 'skill:coordinator:coordinator');
      const onStart = openWith(async () => ({ ...listing, pluginsFailed: true }));
      const user = userEvent.setup();
      expect(await screen.findByText(/^Couldn't check your plugins/)).toBeTruthy();
      expect(field().value).toBe('');
      await start(user);
      expect(onStart).toHaveBeenCalledWith({ cwd: '/home/me/billing' });
      expect(localStorage.getItem('acc.lastTemplate')).toBe('skill:coordinator:coordinator');
      cleanup();
      // Choosing None by hand is a choice.
      openWith(async () => ({ ...listing, pluginsFailed: true }));
      await ready();
      await user.selectOptions(field(), 'skill:coordinator');
      await user.selectOptions(field(), '');
      await start(user);
      expect(localStorage.getItem('acc.lastTemplate')).toBe('');
    });

    it('Start waits for the list only when there is a remembered template to look for', async () => {
      const never = () => new Promise<StartTemplatesResponse>(() => {});
      openWith(never);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Start' })).not.toBeDisabled());
      expect(options()).toEqual(['Loading…']);
      cleanup();
      localStorage.setItem('acc.lastTemplate', 'skill:coordinator:coordinator');
      let answer: (r: StartTemplatesResponse) => void = () => {};
      const load = vi.fn(() => new Promise<StartTemplatesResponse>((r) => (answer = r)));
      openWith(load);
      // Not only the folder on screen: the list must have been asked for, or the answer below goes nowhere.
      await waitFor(() => expect(load).toHaveBeenCalled());
      expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
      answer(full);
      await waitFor(() => expect(screen.getByRole('button', { name: 'Start' })).not.toBeDisabled());
      expect(field().value).toBe('skill:coordinator:coordinator');
    });

    it('pt-BR labels', async () => {
      openWith(async () => full, undefined, 'pt-BR');
      expect(await screen.findByRole('option', { name: 'coordinator (plugin coordinator)' })).toBeTruthy();
      await userEvent.setup().click(screen.getByRole('button', { name: 'Favoritos e ocultos…' }));
      expect(screen.getByRole('button', { name: 'Ocultar: docs (plugin tools)' })).toBeTruthy();
    });
  });
});
