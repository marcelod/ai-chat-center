import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { NewVersion, PluginUpdateResponse } from '@shared/types';
import { LangProvider } from '../i18n';
import { useNewVersionNotice } from './PluginUpdate';
import { SettingsPage } from './SettingsMenu';
import { WhatsNewCard } from './WhatsNew';
import { DISMISSED_UPDATE_KEY } from '../newVersion';

/** The ⚙ button and the Settings page it opens, as App wires them (design round 0.12.0). */
function OpenSettings(props: Omit<Parameters<typeof SettingsPage>[0], 'onClose' | 'onLanguage'> & { onLanguage?: Parameters<typeof SettingsPage>[0]['onLanguage'] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)}>
        Settings
      </button>
      {open && <SettingsPage onLanguage={() => {}} {...props} onClose={() => setOpen(false)} />}
    </>
  );
}


// The new version notice (spec 2026-12-10-new-version-notice): the footer card and the ⚙ line.

/** The list footer slot and the ⚙ menu, wired as App wires them. */
function Notice({ newVersion, onUpdate, whatsNew }: { newVersion?: NewVersion; onUpdate: () => Promise<PluginUpdateResponse>; whatsNew?: ReactNode }) {
  const n = useNewVersionNotice(newVersion, onUpdate);
  return (
    <LangProvider lang="en">
      <div data-testid="footer">{n.footer(whatsNew ?? null)}</div>
      <OpenSettings version="1.0.0" update={n.menu} />
    </LangProvider>
  );
}

const NV: NewVersion = { version: '1.1.0', kind: 'folder' };
const ok = (over: Partial<PluginUpdateResponse> = {}) => vi.fn(async () => ({ outcome: 'updated', from: '1.0.0', to: '1.1.0', reloaded: [], manual: [], ...over }) as PluginUpdateResponse);

afterEach(() => localStorage.clear());

describe('new version card in the list footer', () => {
  it('no card without newVersion', () => {
    render(<Notice onUpdate={ok()} />);
    expect(screen.queryByTestId('new-version-card')).toBeNull();
    expect(screen.getByTestId('footer').textContent).toBe('');
  });

  it('says the version, with Update', () => {
    render(<Notice newVersion={NV} onUpdate={ok()} />);
    const card = screen.getByTestId('new-version-card');
    expect(card.textContent).toContain('Version 1.1.0 available');
    expect(within(card).getByRole('button', { name: 'Update' })).toBeInTheDocument();
  });

  it('× hides it for that version (kept in the browser); a newer version shows it again', async () => {
    const { rerender } = render(<Notice newVersion={NV} onUpdate={ok()} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Hide until the next version' }));
    expect(screen.queryByTestId('new-version-card')).toBeNull();
    expect(localStorage.getItem(DISMISSED_UPDATE_KEY)).toBe('1.1.0');
    rerender(<Notice newVersion={{ ...NV }} onUpdate={ok()} />);
    expect(screen.queryByTestId('new-version-card')).toBeNull();
    rerender(<Notice newVersion={{ version: '1.2.0', kind: 'folder' }} onUpdate={ok()} />);
    expect(screen.getByTestId('new-version-card').textContent).toContain('Version 1.2.0 available');
  });

  it('stays hidden after a reload for the dismissed version', () => {
    localStorage.setItem(DISMISSED_UPDATE_KEY, '1.1.0');
    render(<Notice newVersion={NV} onUpdate={ok()} />);
    expect(screen.queryByTestId('new-version-card')).toBeNull();
  });

  it('"Updated to X" wins the slot', () => {
    render(<Notice newVersion={NV} onUpdate={ok()} whatsNew={<WhatsNewCard version="1.0.0" onOpen={() => {}} onDismiss={() => {}} />} />);
    expect(screen.getByTestId('whats-new-card')).toBeInTheDocument();
    expect(screen.queryByTestId('new-version-card')).toBeNull();
  });

  it('Update: running, then the result in the panel above the footer, with the hub swap and the reloads', async () => {
    let release!: (r: PluginUpdateResponse) => void;
    const onUpdate = vi.fn(() => new Promise<PluginUpdateResponse>((r) => (release = r)));
    render(<Notice newVersion={NV} onUpdate={onUpdate} />);
    const user = userEvent.setup();
    await user.click(within(screen.getByTestId('new-version-card')).getByRole('button', { name: 'Update' }));
    expect(screen.getByTestId('new-version-status').textContent).toContain('Updating AI Chat Center…');
    expect(screen.getByTestId('new-version-update')).toBeDisabled();
    await user.click(screen.getByTestId('new-version-update'));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    release({ outcome: 'updated', from: '1.0.0', to: '1.1.0', reloaded: ['a', 'b'], manual: ['c'], hubSwap: true });
    const status = await screen.findByText((_, el) => el?.getAttribute('data-testid') === 'new-version-status' && !el.textContent?.includes('Updating'));
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toContain('AI Chat Center updated to 1.1.0.');
    expect(status.textContent).toContain("The hub restarts on the new version in a few seconds. If the app doesn't open again on its own, run /cc.");
    expect(status.textContent).toContain('Plugin reloaded in background sessions: 2.');
    expect(status.textContent).toContain('Sessions where /reload-plugins must be typed in the terminal: 1.');
    await user.click(within(status).getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('new-version-status')).toBeNull();
  });

  it.each([
    ['detached', 'The plugin folder is not on a branch. Update it in a terminal.'],
    ['no-upstream', "The plugin folder's branch does not track a remote branch. Update it in a terminal."],
    ['in-progress', 'A merge, rebase or other git operation is in progress in the plugin folder. Finish it first.'],
    ['dirty', 'The plugin folder has uncommitted changes. Commit or discard them, then try again.'],
    ['diverged', 'Your branch has commits that are not on the remote. Update it in a terminal.'],
    ['fetch-failed', "Couldn't reach the plugin's remote repository."],
    ['refused', 'git refused the update (a local file is in the way, or git is busy). Nothing was changed.'],
    ['git-missing', "git was not found on this computer, so the plugin folder can't be updated from the app. Nothing was changed."],
    ['not-a-repo', 'The plugin folder is not in a git repository. Update it in a terminal.'],
    ['timeout', 'git took too long to answer in the plugin folder. Nothing was changed. Try again later.'],
    ['no-version', "The plugin version in the plugin folder can't be read. Nothing was changed. Update it in a terminal."],
    ['git-failed', 'A git command failed in the plugin folder. Nothing was changed. Update it in a terminal.'],
    ['merge-timeout', 'The update took too long and was stopped. Run git status in the plugin folder to see where it stands.'],
  ] as const)('blocked %s: its fixed text, as an alert', async (reason, text) => {
    render(<Notice newVersion={NV} onUpdate={vi.fn(async () => ({ outcome: 'blocked', reason, reloaded: [], manual: [] }) as PluginUpdateResponse)} />);
    await userEvent.setup().click(screen.getByTestId('new-version-update'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(text);
  });

  it('a merge stopped at its time limit never says nothing was changed', async () => {
    render(<Notice newVersion={NV} onUpdate={vi.fn(async () => ({ outcome: 'blocked', reason: 'merge-timeout', reloaded: [], manual: [] }) as PluginUpdateResponse)} />);
    await userEvent.setup().click(screen.getByTestId('new-version-update'));
    expect((await screen.findByRole('alert')).textContent).not.toContain('Nothing was changed');
  });

  it('up to date, failed, another update running, no install', async () => {
    const cases: [() => Promise<PluginUpdateResponse>, string][] = [
      [async () => ({ outcome: 'up-to-date', version: '1.1.0', reloaded: [], manual: [] }), 'AI Chat Center is up to date (1.1.0).'],
      [async () => ({ outcome: 'failed', error: 'network down', reloaded: [], manual: [] }), "The update didn't work: network down"],
      [() => Promise.reject(Object.assign(new Error('409'), { code: 'update-running' })), 'An update is already running.'],
      [() => Promise.reject(Object.assign(new Error('409'), { code: 'no-install' })), "This AI Chat Center doesn't run from an installed plugin, so it can't update itself."],
    ];
    for (const [onUpdate, text] of cases) {
      const { unmount } = render(<Notice newVersion={NV} onUpdate={onUpdate} />);
      await userEvent.setup().click(screen.getByTestId('new-version-update'));
      expect(await screen.findByText((_, el) => el?.getAttribute('data-testid') === 'new-version-status' && !!el.textContent?.includes(text))).toBeInTheDocument();
      unmount();
    }
  });

  it('in Portuguese', () => {
    render(
      <LangProvider lang="pt-BR">
        <PtNotice />
      </LangProvider>,
    );
    expect(screen.getByTestId('new-version-card').textContent).toContain('Versão 1.1.0 disponível');
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ocultar até a próxima versão' })).toBeInTheDocument();
  });
});

function PtNotice() {
  const n = useNewVersionNotice(NV, ok());
  return <>{n.footer(null)}</>;
}

describe('new version line in the ⚙ menu', () => {
  it('shows next to the version, even after the card was hidden, and runs the same update', async () => {
    localStorage.setItem(DISMISSED_UPDATE_KEY, '1.1.0');
    const onUpdate = ok({ outcome: 'blocked', reason: 'diverged' } as Partial<PluginUpdateResponse>);
    render(<Notice newVersion={NV} onUpdate={onUpdate} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const line = screen.getByTestId('menu-new-version');
    expect(line.textContent).toContain('1.1.0 available');
    expect(screen.getByTestId('app-version').textContent).toBe('AI Chat Center 1.0.0');
    await user.click(screen.getByTestId('menu-new-version-update'));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId('menu-update-status')).textContent).toContain('Your branch has commits that are not on the remote.');
    // The same result above the footer.
    expect(screen.getByTestId('new-version-status').textContent).toContain('Your branch has commits');
  });

  it('no line without newVersion', async () => {
    render(<Notice onUpdate={ok()} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.queryByTestId('menu-new-version')).toBeNull();
  });
});
