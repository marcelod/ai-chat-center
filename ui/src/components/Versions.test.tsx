import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PluginUpdateResponse, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { SettingsPage } from './SettingsMenu';
import { SessionList } from './SessionList';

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


// Versions in use: the hub's in the settings menu, the session's plugin and Claude Code in the conversation header.

const session = (over: Partial<SessionView> = {}): SessionView => ({ sessionId: 'v1', name: 'n', cwd: '/p', state: 'idle', pendingAppMessageIds: [], ...over });
const chat = (s: SessionView, hubVersion?: string, lang: 'en' | 'pt-BR' = 'en') =>
  render(
    <LangProvider lang={lang}>
      <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} hubVersion={hubVersion} />
    </LangProvider>,
  );

describe('versions in the bar under the message field', () => {
  it('the same version as the hub is not shown (design round 0.12.0); a different one is, with Claude Code in its title', () => {
    const { unmount } = chat(session({ pluginVersion: '0.6.1', claudeVersion: '2.1.332' }), '0.6.1');
    expect(screen.queryByTestId('version-info')).toBeNull();
    unmount();
    chat(session({ pluginVersion: '0.6.0', claudeVersion: '2.1.332' }), '0.6.1');
    const box = screen.getByTestId('version-info');
    expect(box.closest('[data-testid="session-bar"]')).not.toBeNull();
    expect(box.getAttribute('title')).toContain('Claude Code 2.1.332');
    expect(box.textContent).toContain('plugin 0.6.0');
  });

  it('flags a plugin older than the hub with the fix', () => {
    chat(session({ pluginVersion: '0.5.0' }), '0.6.1', 'pt-BR');
    const stale = screen.getByTestId('version-info');
    expect(stale).toHaveAttribute('data-stale', 'true');
    expect(stale).not.toHaveAttribute('data-hub-old');
    expect(stale.textContent).toContain('↻');
    expect(stale.className).toContain('text-waiting-text');
    expect(stale.getAttribute('title')).toContain('versão antiga: rode /reload-plugins nesta sessão');
  });

  it('compares as versions, not as text: 0.6.9 is older than 0.6.10', () => {
    chat(session({ pluginVersion: '0.6.9' }), '0.6.10');
    expect(screen.getByTestId('version-info')).toHaveAttribute('data-stale', 'true');
  });

  it('when the hub is the older one, the session is not called old and the hint is to run /cc', () => {
    chat(session({ pluginVersion: '0.6.18' }), '0.6.17', 'pt-BR');
    const box = screen.getByTestId('version-info');
    expect(box).not.toHaveAttribute('data-stale');
    expect(box).toHaveAttribute('data-hub-old', 'true');
    expect(box.textContent).toContain('↻');
    expect(box.className).toContain('text-muted');
    expect(box.className).not.toContain('text-waiting-text');
    const title = box.getAttribute('title') ?? '';
    expect(title).toContain('rode /ai-chat-center:cc em qualquer sessão');
    expect(title).not.toContain('versão antiga');
  });

  it('no flag when either version cannot be read', () => {
    chat(session({ pluginVersion: 'dev' }), '0.6.1');
    const box = screen.getByTestId('version-info');
    expect(box).not.toHaveAttribute('data-stale');
    expect(box).not.toHaveAttribute('data-hub-old');
  });

  it('nothing when the session has no version', () => {
    chat(session(), '0.6.1');
    expect(screen.queryByTestId('version-info')).toBeNull();
  });
});

describe('hub version in the list', () => {
  it('the settings menu shows it', async () => {
    render(
      <LangProvider lang="en">
        <OpenSettings version="0.6.1" />
      </LangProvider>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByTestId('app-version').textContent).toBe('AI Chat Center 0.6.1');
  });
});

describe('list title stays on one line', () => {
  it('has whitespace-nowrap, truncate and min-w-0', () => {
    render(
      <LangProvider lang="en">
        <SessionList connected={[]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} />
      </LangProvider>,
    );
    const h1 = screen.getByRole('heading', { level: 1 });
    for (const c of ['whitespace-nowrap', 'truncate', 'min-w-0']) expect(h1.className).toContain(c);
  });
});

describe('Update button (backlog idea 29)', () => {
  const chatWith = (s: SessionView, onUpdatePlugin?: () => Promise<PluginUpdateResponse>, hubVersion = '0.9.10') =>
    render(
      <LangProvider lang="en">
        <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} hubVersion={hubVersion} onUpdatePlugin={onUpdatePlugin} />
      </LangProvider>,
    );

  it('shows only for a session on an older plugin, and only when the app can update', () => {
    const onUpdate = vi.fn();
    const { unmount } = chatWith(session({ pluginVersion: '0.9.10' }), onUpdate);
    expect(screen.queryByTestId('plugin-update')).toBeNull();
    unmount();
    const b = chatWith(session({ pluginVersion: '0.9.11' }), onUpdate);
    expect(screen.queryByTestId('plugin-update')).toBeNull();
    b.unmount();
    const c = chatWith(session({ pluginVersion: '0.9.9' }));
    expect(screen.queryByTestId('plugin-update')).toBeNull();
    c.unmount();
    const d = chatWith(session({ pluginVersion: '0.9.9', state: 'disconnected' }), onUpdate);
    expect(screen.queryByTestId('plugin-update')).toBeNull();
    d.unmount();
    chatWith(session({ pluginVersion: '0.9.9' }), onUpdate);
    expect(screen.getByTestId('plugin-update').textContent).toBe('Update');
  });

  it('shows progress, then the new version and what was reloaded', async () => {
    let answer!: (r: PluginUpdateResponse) => void;
    const onUpdate = vi.fn(() => new Promise<PluginUpdateResponse>((r) => (answer = r)));
    chatWith(session({ pluginVersion: '0.9.9' }), onUpdate);
    await userEvent.setup().click(screen.getByTestId('plugin-update'));
    expect(screen.getByTestId('plugin-update-status').textContent).toContain('Updating AI Chat Center…');
    expect(screen.getByTestId('plugin-update')).toBeDisabled();
    await act(async () => answer({ outcome: 'updated', from: '0.9.9', to: '0.9.11', reloaded: ['v1', 'b1'], manual: ['w1', 'w2'] }));
    const status = screen.getByTestId('plugin-update-status');
    expect(status).toHaveAttribute('role', 'status');
    expect(status.textContent).toContain('AI Chat Center updated to 0.9.11.');
    expect(status.textContent).toContain('This session is reloading the plugin');
    expect(status.textContent).toContain('Plugin reloaded in other background sessions: 1.');
    expect(status.textContent).toContain('Other sessions where /reload-plugins must be typed in the terminal: 2.');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('plugin-update-status')).toBeNull();
  });

  it('up to date, a folder install, a terminal session to reload by hand', async () => {
    const cases: [PluginUpdateResponse, string[]][] = [
      [{ outcome: 'up-to-date', version: '0.9.10', reloaded: [], manual: ['v1'] }, ['AI Chat Center is up to date (0.9.10).', "Type /reload-plugins in this session's terminal."]],
      [{ outcome: 'folder', reloaded: [], manual: [] }, ['installed from a folder on this computer: update that folder']],
    ];
    for (const [r, texts] of cases) {
      const { unmount } = chatWith(session({ pluginVersion: '0.9.9' }), async () => r);
      await userEvent.setup().click(screen.getByTestId('plugin-update'));
      const status = await screen.findByText((_, el) => el?.getAttribute('data-testid') === 'plugin-update-status' && !el.textContent?.includes('Updating'));
      for (const text of texts) expect(status.textContent).toContain(text);
      unmount();
    }
  });

  it('a failure shows claude’s message as an alert; a second update while one runs says so', async () => {
    const { unmount } = chatWith(session({ pluginVersion: '0.9.9' }), async () => ({ outcome: 'failed', error: 'Failed to clone marketplace repository', reloaded: [], manual: [] }));
    await userEvent.setup().click(screen.getByTestId('plugin-update'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain("The update didn't work: Failed to clone marketplace repository");
    unmount();
    chatWith(session({ pluginVersion: '0.9.9' }), async () => {
      throw Object.assign(new Error('409'), { code: 'update-running' });
    });
    await userEvent.setup().click(screen.getByTestId('plugin-update'));
    expect((await screen.findByRole('alert')).textContent).toContain('An update is already running.');
  });
});
