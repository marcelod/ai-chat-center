import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PluginOptions } from '@shared/types';
import { LangProvider } from '../i18n';
import type { ConfigPatch, UiConfig } from '../api';
import { SettingsPage } from './SettingsMenu';
import type { PluginSource } from './PluginSettings';

// Settings → Plugin (backlog item of 2026-12-15, author's decision): window and updates are switches; answers,
// terminal and usage show their state and the command to type in a session.

afterEach(() => {
  vi.unstubAllGlobals();
});

const OPTS: PluginOptions = { answers: false, window: true, terminal: true, usage: 'unknown', updates: true, updatesLocked: false };
const cfg = (plugin: Partial<PluginOptions> = {}, platform = 'linux'): UiConfig => ({ language: 'en', answersFromApp: false, platform, plugin: { ...OPTS, ...plugin } });

function fakeSource(first: UiConfig = cfg()) {
  let current = first;
  const source = {
    load: vi.fn(async () => current),
    save: vi.fn(async (p: ConfigPatch) => {
      current = { ...current, plugin: { ...current.plugin!, ...('openWindow' in p ? { window: p.openWindow! } : {}), ...('checkUpdates' in p ? { updates: p.checkUpdates! } : {}) } };
      return current;
    }),
    set: (c: UiConfig) => {
      current = c;
    },
  };
  return source;
}

function setup(source: PluginSource, lang: 'en' | 'pt-BR' = 'en') {
  render(
    <LangProvider lang={lang}>
      <SettingsPage onLanguage={() => {}} onClose={() => {}} plugin={source} />
    </LangProvider>,
  );
  return screen.getByRole('region', { name: lang === 'en' ? 'Plugin' : 'Plugin' });
}
const row = (name: 'answers' | 'terminal' | 'usage') => screen.getByTestId(`plugin-${name}`);

describe('Settings → Plugin', () => {
  it('shows the five options: switches for window and updates, a state and a command for the others', async () => {
    const src = fakeSource();
    const sec = setup(src);
    const win = await within(sec).findByRole('switch', { name: 'Open the app in its own window' });
    expect(win).toHaveAttribute('aria-checked', 'true');
    expect(win).toHaveAccessibleDescription('On every /cc. A change counts from the next /cc.');
    expect(within(sec).getByRole('switch', { name: 'Look for a new version' })).toHaveAttribute('aria-checked', 'true');
    expect(within(sec).getAllByRole('switch')).toHaveLength(2);

    expect(within(row('answers')).getByText('Off')).toBeInTheDocument();
    expect(within(row('answers')).getByTestId('plugin-answers-command')).toHaveTextContent('/ai-chat-center:cc answers on');
    expect(row('answers')).toHaveTextContent("The app can answer Claude's multiple-choice questions, confirmations included.");
    expect(within(row('terminal')).getByText('On')).toBeInTheDocument();
    expect(within(row('terminal')).getByTestId('plugin-terminal-command')).toHaveTextContent('/ai-chat-center:cc terminal off');
    expect(within(row('usage')).getByText('Unknown')).toBeInTheDocument();
    expect(row('usage')).toHaveTextContent("The app can't tell whether the status line goes through AI Chat Center.");
    expect(within(row('usage')).getByTestId('plugin-usage-command')).toHaveTextContent('/ai-chat-center:cc usage on');
    expect(sec).toHaveTextContent('only a command typed in a Claude Code session changes them');
    // The view only rows have nothing to click but the copy button.
    for (const n of ['answers', 'terminal', 'usage'] as const) {
      expect(within(row(n)).queryByRole('switch')).toBeNull();
      expect(within(row(n)).getAllByRole('button')).toHaveLength(1);
    }
  });

  it('usage on shows the command to turn it off; usage off the one to turn it on, with no unknown note', async () => {
    const src = fakeSource(cfg({ usage: 'on', answers: true, terminal: false }));
    setup(src);
    await waitFor(() => expect(within(row('usage')).getByText('On')).toBeInTheDocument());
    expect(within(row('usage')).getByTestId('plugin-usage-command')).toHaveTextContent('/ai-chat-center:cc usage off');
    expect(within(row('answers')).getByTestId('plugin-answers-command')).toHaveTextContent('/ai-chat-center:cc answers off');
    expect(within(row('terminal')).getByTestId('plugin-terminal-command')).toHaveTextContent('/ai-chat-center:cc terminal on');
    expect(row('usage')).not.toHaveTextContent("can't tell");
  });

  it('turns the app window and the update check off and on through the hub', async () => {
    const user = userEvent.setup();
    const src = fakeSource();
    const sec = setup(src);
    const win = await within(sec).findByRole('switch', { name: 'Open the app in its own window' });
    await user.click(win);
    expect(src.save).toHaveBeenLastCalledWith({ openWindow: false });
    await waitFor(() => expect(win).toHaveAttribute('aria-checked', 'false'));
    const upd = within(sec).getByRole('switch', { name: 'Look for a new version' });
    await waitFor(() => expect(upd).toBeEnabled());
    await user.click(upd);
    expect(src.save).toHaveBeenLastCalledWith({ checkUpdates: false });
    await waitFor(() => expect(upd).toHaveAttribute('aria-checked', 'false'));
    await waitFor(() => expect(win).toBeEnabled());
    await user.click(win);
    expect(src.save).toHaveBeenLastCalledWith({ openWindow: true });
    await waitFor(() => expect(win).toHaveAttribute('aria-checked', 'true'));
    expect(src.save).toHaveBeenCalledTimes(3);
  });

  it('one save at a time: a second switch flipped in the same tick is not sent', async () => {
    const src = fakeSource();
    const sec = setup(src);
    const win = await within(sec).findByRole('switch', { name: 'Open the app in its own window' });
    const upd = within(sec).getByRole('switch', { name: 'Look for a new version' });
    act(() => {
      win.click();
      upd.click();
    });
    await waitFor(() => expect(win).toHaveAttribute('aria-checked', 'false'));
    expect(src.save).toHaveBeenCalledTimes(1);
    expect(src.save).toHaveBeenCalledWith({ openWindow: false });
    expect(upd).toHaveAttribute('aria-checked', 'true');
  });

  it('a failed save puts the switch back and says so', async () => {
    const user = userEvent.setup();
    const src = fakeSource();
    src.save.mockRejectedValueOnce(new Error('500'));
    const sec = setup(src);
    const win = await within(sec).findByRole('switch', { name: 'Open the app in its own window' });
    await user.click(win);
    expect(await within(sec).findByRole('alert')).toHaveTextContent("Couldn't save. Try again.");
    expect(win).toHaveAttribute('aria-checked', 'true');
  });

  it('with AI_CHAT_CENTER_NO_UPDATE_CHECK set, updates is off and locked, with the reason', async () => {
    const user = userEvent.setup();
    const src = fakeSource(cfg({ updates: false, updatesLocked: true }));
    const sec = setup(src);
    const upd = await within(sec).findByRole('switch', { name: 'Look for a new version' });
    expect(upd).toHaveAttribute('aria-checked', 'false');
    expect(upd).toBeDisabled();
    expect(upd).toHaveAccessibleDescription(/AI_CHAT_CENTER_NO_UPDATE_CHECK is set/);
    await user.click(upd);
    expect(src.save).not.toHaveBeenCalled();
    expect(within(sec).getByRole('switch', { name: 'Open the app in its own window' })).toBeEnabled();
  });

  it('reads the options again when the window comes back to the front (/cc typed in a terminal)', async () => {
    const src = fakeSource();
    setup(src);
    await waitFor(() => expect(within(row('answers')).getByText('Off')).toBeInTheDocument());
    src.set(cfg({ answers: true, usage: 'on' }));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(within(row('answers')).getByText('On')).toBeInTheDocument());
    expect(within(row('usage')).getByText('On')).toBeInTheDocument();
    expect(src.load).toHaveBeenCalledTimes(2);
  });

  it('copies the command', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    const src = fakeSource();
    setup(src);
    await waitFor(() => expect(row('answers')).toBeInTheDocument());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(within(row('answers')).getByRole('button', { name: 'Copy /ai-chat-center:cc answers on' }));
    expect(writeText).toHaveBeenCalledWith('/ai-chat-center:cc answers on');
    expect(await within(row('answers')).findByText('Copied')).toBeInTheDocument();
  });

  it('says when terminal mode is not available on Windows', async () => {
    setup(fakeSource(cfg({}, 'win32')));
    await waitFor(() => expect(row('terminal')).toHaveTextContent('Not available on Windows yet.'));
  });

  it('says so when the options cannot be read', async () => {
    const src = fakeSource();
    src.load.mockRejectedValue(new Error('503'));
    const sec = setup(src);
    expect(await within(sec).findByText("Couldn't read the plugin options.")).toBeInTheDocument();
    expect(within(sec).queryByRole('switch')).toBeNull();
  });

  it('has the Portuguese names', async () => {
    const sec = setup(fakeSource(cfg({ answers: true })), 'pt-BR');
    expect(await within(sec).findByRole('switch', { name: 'Abrir o app numa janela própria' })).toBeInTheDocument();
    expect(within(sec).getByRole('switch', { name: 'Procurar versão nova' })).toBeInTheDocument();
    expect(within(row('answers')).getByText('Ligado')).toBeInTheDocument();
    expect(within(row('usage')).getByText('Desconhecido')).toBeInTheDocument();
  });

  it('no Plugin section without a source', () => {
    render(
      <LangProvider lang="en">
        <SettingsPage onLanguage={() => {}} onClose={() => {}} />
      </LangProvider>,
    );
    expect(screen.queryByRole('region', { name: 'Plugin' })).toBeNull();
  });
});
