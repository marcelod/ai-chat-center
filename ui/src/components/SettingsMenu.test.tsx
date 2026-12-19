import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LangProvider } from '../i18n';
import { readAskColdResume, saveAskColdResume, saveGroupByProject, saveShowDiffs, saveSystemNotifications } from '../prefs';
import { SettingsPage } from './SettingsMenu';
import { readSceneSettings } from './sceneSettings';

// Settings as a page in the main area (design round 0.11.0, spec 2026-12-14-design-round, P6).

afterEach(() => {
  saveShowDiffs(false);
  saveAskColdResume(false);
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

function setup(lang: 'en' | 'pt-BR' = 'en', props: Partial<Parameters<typeof SettingsPage>[0]> = {}) {
  const onClose = vi.fn();
  const onLanguage = vi.fn();
  render(
    <LangProvider lang={lang}>
      <SettingsPage onLanguage={onLanguage} onClose={onClose} {...props} />
    </LangProvider>,
  );
  return { onClose, onLanguage };
}
const section = (name: string | RegExp) => screen.getByRole('region', { name });

describe('Settings page', () => {
  it('a page with its title focused and five sections; the narrow layout is one column, two from @3xl', () => {
    setup('en', { version: '0.11.0', onCleanup: () => {} });
    const page = screen.getByTestId('settings');
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toHaveFocus();
    for (const name of ['Appearance', 'Scenes', 'Conversations', 'Notifications', 'Sessions', 'About']) expect(section(name)).toBeInTheDocument();
    expect(page).toHaveClass('@container');
    expect(page.querySelector('.grid.\\@3xl\\:grid-cols-2')).not.toBeNull();
  });

  it('Escape closes it, unless it belongs to a field; Close and Back close it', async () => {
    const user = userEvent.setup();
    const { onClose } = setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    within(section('Scenes')).getAllByRole('spinbutton')[0].focus();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Close settings' }));
    await user.click(screen.getByRole('button', { name: 'Back to the list' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('has the Portuguese names', () => {
    setup('pt-BR', { version: '0.11.0' });
    expect(screen.getByRole('heading', { level: 2, name: 'Configurações' })).toBeInTheDocument();
    for (const name of ['Aparência', 'Cenas', 'Conversas', 'Avisos', 'Sobre']) expect(section(name)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fechar as configurações' })).toBeInTheDocument();
  });
});

describe('Settings page theme', () => {
  it('every theme is shown as a preview; picking one applies it and is remembered', async () => {
    const user = userEvent.setup();
    setup();
    const grid = screen.getByRole('group', { name: 'Theme' });
    for (const name of ['System', 'Light', 'Dark', 'Dracula', 'Terminal', 'Solarized light', 'Nord']) {
      expect(within(grid).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(grid).getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(grid).getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('acc.theme')).toBe('dark');
    expect(within(grid).getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(grid).getByRole('button', { name: 'System' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('shows the stored choice and Portuguese names', () => {
    localStorage.setItem('acc.theme', 'light');
    setup('pt-BR');
    const grid = screen.getByRole('group', { name: 'Tema' });
    expect(within(grid).getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(grid).getByRole('button', { name: 'Solarized claro' })).toBeInTheDocument();
  });
});

describe('Settings page language', () => {
  it('two buttons, the current one pressed; picking one calls onLanguage', async () => {
    const user = userEvent.setup();
    const { onLanguage } = setup();
    const list = screen.getByRole('group', { name: 'Language' });
    expect(within(list).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(list).getByRole('button', { name: 'Português (Brasil)' }));
    expect(onLanguage).toHaveBeenCalledWith('pt-BR');
  });
});

describe('Settings page scenes', () => {
  it('the scene settings are inline, without the stage preview (that stays in the dialog over the conversation)', async () => {
    const user = userEvent.setup();
    setup();
    const scenes = section('Scenes');
    expect(within(scenes).getByRole('switch', { name: /Use the same settings in every scene/ })).toBeInTheDocument();
    expect(within(scenes).queryByRole('button', { name: /Show stage/ })).toBeNull();
    expect(scenes).toHaveTextContent('Background → Adjust scenes');
    await user.click(within(scenes).getByRole('checkbox', { name: /Working agents/ }));
    expect(readSceneSettings().shared.drivers.agents).toBe(false);
  });
});

describe('Settings page switches', () => {
  it('conversations and notifications are switches, off by default', () => {
    setup();
    const rows = [...within(section('Conversations')).getAllByRole('switch'), ...within(section('Notifications')).getAllByRole('switch')];
    expect(rows.map((s) => s.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
  });

  it('file changes: off by default and the choice is remembered', async () => {
    const user = userEvent.setup();
    setup();
    const box = screen.getByRole('switch', { name: 'Show file changes' });
    await user.click(box);
    expect(box).toBeChecked();
    expect(localStorage.getItem('acc.showDiffs')).toBe('1');
    await user.click(box);
    expect(localStorage.getItem('acc.showDiffs')).toBe('0');
  });

  it('still works when storage throws', async () => {
    const user = userEvent.setup();
    setup('pt-BR');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    await user.click(screen.getByRole('switch', { name: 'Mostrar alterações dos arquivos' }));
    expect(screen.getByRole('switch', { name: 'Mostrar alterações dos arquivos' })).toBeChecked();
    spy.mockRestore();
  });

  it('group by project: off by default and remembered', async () => {
    const user = userEvent.setup();
    setup();
    const box = screen.getByRole('switch', { name: 'Group by project' });
    await user.click(box);
    expect(localStorage.getItem('acc.groupByProject')).toBe('1');
    await user.click(box);
    expect(localStorage.getItem('acc.groupByProject')).toBe('0');
    saveGroupByProject(false);
  });
});

describe('Settings page sessions and about', () => {
  it('clean up stopped sessions opens its dialog; About shows the version and What\'s new, no longer the usage hint', async () => {
    const user = userEvent.setup();
    const onCleanup = vi.fn();
    const onWhatsNew = vi.fn();
    setup('en', { onCleanup, version: '0.11.0', onWhatsNew });
    await user.click(screen.getByRole('button', { name: 'Clean up stopped sessions' }));
    expect(onCleanup).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('app-version')).toHaveTextContent('AI Chat Center 0.11.0');
    await user.click(within(section('About')).getByRole('button', { name: "What's new" }));
    expect(onWhatsNew).toHaveBeenCalledTimes(1);
    expect(section('About')).not.toHaveTextContent('/ai-chat-center:cc');
  });

  it('without cleanup, Sessions still has the cold cache switch but no cleanup row', () => {
    setup();
    expect(within(section('Sessions')).getByRole('switch', { name: 'Ask before resuming with a cold cache' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clean up stopped sessions' })).toBeNull();
  });

  it('ask before resuming with a cold cache: off by default, explained, and remembered', async () => {
    const user = userEvent.setup();
    setup('en', { onCleanup: () => {} });
    const box = within(section('Sessions')).getByRole('switch', { name: 'Ask before resuming with a cold cache' });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription(/Off: Resume goes straight on and the cost shows next to it\./);
    await user.click(box);
    expect(box).toBeChecked();
    expect(localStorage.getItem('acc.askColdResume')).toBe('1');
    expect(readAskColdResume()).toBe(true);
    await user.click(box);
    expect(localStorage.getItem('acc.askColdResume')).toBe('0');
  });

  it('the Portuguese name of the switch', () => {
    setup('pt-BR');
    expect(within(section('Sessões')).getByRole('switch', { name: 'Perguntar antes de retomar com cache frio' })).not.toBeChecked();
  });
});

describe('Settings page system notifications', () => {
  afterEach(() => {
    saveSystemNotifications(false);
    vi.unstubAllGlobals();
  });
  function stub(permission: NotificationPermission, answer: NotificationPermission = permission) {
    const requestPermission = vi.fn(async () => {
      N.permission = answer;
      return answer;
    });
    class N {
      static permission = permission;
      static requestPermission = requestPermission;
    }
    vi.stubGlobal('Notification', N);
    return requestPermission;
  }

  it('is off by default; turning it on asks the browser and shows the result', async () => {
    const ask = stub('default', 'granted');
    const user = userEvent.setup();
    setup();
    const box = screen.getByRole('switch', { name: 'System notifications' });
    expect(box).not.toBeChecked();
    expect(screen.getByText(/asks for permission/)).toBeInTheDocument();
    await user.click(box);
    expect(ask).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(box).toBeChecked());
    expect(screen.getByText(/^Allowed/)).toBeInTheDocument();
    expect(localStorage.getItem('acc.notify')).toBe('1');
    await user.click(box);
    await waitFor(() => expect(box).not.toBeChecked());
  });

  it('stays off and says so when the browser blocks it', async () => {
    stub('default', 'denied');
    const user = userEvent.setup();
    setup('pt-BR');
    const box = screen.getByRole('switch', { name: 'Notificações do sistema' });
    await user.click(box);
    await waitFor(() => expect(screen.getByText(/^Bloqueadas pelo navegador/)).toBeInTheDocument());
    expect(box).not.toBeChecked();
  });

  it('is disabled, without errors, when the browser has no Notification API', () => {
    vi.stubGlobal('Notification', undefined);
    setup();
    expect(screen.getByRole('switch', { name: 'System notifications' })).toBeDisabled();
    expect(screen.getByText('Not available in this browser')).toBeInTheDocument();
  });
});
