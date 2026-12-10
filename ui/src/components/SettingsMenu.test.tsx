import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LangProvider } from '../i18n';
import { saveGroupByProject, saveShowDiffs, saveSystemNotifications } from '../prefs';
import { SettingsMenu } from './SettingsMenu';
import { SceneSettingsHost } from './SceneSettingsDialog';

afterEach(() => {
  saveShowDiffs(false);
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

function setup(lang: 'en' | 'pt-BR' = 'en') {
  render(
    <LangProvider lang={lang}>
      <SettingsMenu onLanguage={() => {}} />
    </LangProvider>,
  );
}

describe('SettingsMenu scenes', () => {
  it('Scenes closes the menu and opens the scene settings', async () => {
    const user = userEvent.setup();
    render(
      <LangProvider lang="en">
        <SceneSettingsHost />
        <SettingsMenu onLanguage={() => {}} />
      </LangProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Scenes' }));
    expect(screen.getByRole('dialog', { name: 'Scenes' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Theme, System' })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('SettingsMenu theme', () => {
  it('Theme shows the current value and opens a grid; picking one applies it and is remembered', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Theme, System' }));
    const grid = screen.getByRole('group', { name: 'Theme' });
    expect(within(grid).getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(grid).getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('acc.theme')).toBe('dark');
    expect(within(grid).getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(grid).getByRole('button', { name: 'System' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Theme, System' })).toBeInTheDocument();
  });

  it('lists every theme in the grid and applies one', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: /^Theme/ }));
    const grid = screen.getByRole('group', { name: 'Theme' });
    for (const name of ['System', 'Light', 'Dark', 'Dracula', 'Terminal', 'Solarized light', 'Nord']) {
      expect(within(grid).getByRole('button', { name })).toBeInTheDocument();
    }
    await user.click(within(grid).getByRole('button', { name: 'Nord' }));
    expect(document.documentElement.dataset.theme).toBe('nord');
    expect(localStorage.getItem('acc.theme')).toBe('nord');
  });

  it('Esc goes back from the grid first, then closes the menu', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: /^Theme/ }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Theme' })).toBeNull();
    expect(screen.getByRole('switch', { name: 'Show file changes' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('settings-menu')).toBeNull();
  });

  it('shows the stored choice and Portuguese names', async () => {
    localStorage.setItem('acc.theme', 'light');
    const user = userEvent.setup();
    setup('pt-BR');
    await user.click(screen.getByRole('button', { name: /Configura/ }));
    await user.click(screen.getByRole('button', { name: 'Tema, Claro' }));
    const grid = screen.getByRole('group', { name: 'Tema' });
    expect(within(grid).getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(grid).getByRole('button', { name: 'Escuro' })).toBeInTheDocument();
    expect(within(grid).getByRole('button', { name: 'Solarized claro' })).toBeInTheDocument();
  });
});

describe('SettingsMenu language', () => {
  it('Language opens a list and picking one calls onLanguage', async () => {
    const onLanguage = vi.fn();
    const user = userEvent.setup();
    render(
      <LangProvider lang="en">
        <SettingsMenu onLanguage={onLanguage} />
      </LangProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Language, English' }));
    const list = screen.getByRole('group', { name: 'Language' });
    expect(within(list).getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(list).getByRole('button', { name: 'Português (Brasil)' }));
    expect(onLanguage).toHaveBeenCalledWith('pt-BR');
  });
});

describe('SettingsMenu switches', () => {
  it('the options are switches', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getAllByRole('switch').map((s) => s.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false']);
  });
});

describe('SettingsMenu file changes', () => {
  it('is off by default and the choice is remembered', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const box = screen.getByRole('switch', { name: 'Show file changes' });
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(box).toBeChecked();
    expect(localStorage.getItem('acc.showDiffs')).toBe('1');
    await user.click(box);
    expect(localStorage.getItem('acc.showDiffs')).toBe('0');
  });
  it('still works when storage throws', async () => {
    const user = userEvent.setup();
    setup('pt-BR');
    await user.click(screen.getByRole('button', { name: /Configura/ }));
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    await user.click(screen.getByRole('switch', { name: 'Mostrar alterações dos arquivos' }));
    expect(screen.getByRole('switch', { name: 'Mostrar alterações dos arquivos' })).toBeChecked();
    spy.mockRestore();
  });
});

describe('SettingsMenu group by project', () => {
  afterEach(() => saveGroupByProject(false));
  it('is off by default and the choice is remembered', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const box = screen.getByRole('switch', { name: 'Group by project' });
    expect(box).not.toBeChecked();
    await user.click(box);
    expect(box).toBeChecked();
    expect(localStorage.getItem('acc.groupByProject')).toBe('1');
    await user.click(box);
    expect(localStorage.getItem('acc.groupByProject')).toBe('0');
  });

  it('has a Portuguese label', async () => {
    const user = userEvent.setup();
    setup('pt-BR');
    await user.click(screen.getByRole('button', { name: /Configura/ }));
    expect(screen.getByRole('switch', { name: 'Agrupar por projeto' })).toBeInTheDocument();
  });
});

describe('SettingsMenu system notifications', () => {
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
  const open = async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: /Settings|Configura/ }));

  it('is off by default; turning it on asks the browser and shows the result', async () => {
    const ask = stub('default', 'granted');
    const user = userEvent.setup();
    setup();
    await open(user);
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
    expect(localStorage.getItem('acc.notify')).toBe('0');
  });

  it('stays off and says so when the browser blocks it', async () => {
    stub('default', 'denied');
    const user = userEvent.setup();
    setup('pt-BR');
    await open(user);
    const box = screen.getByRole('switch', { name: 'Notificações do sistema' });
    await user.click(box);
    await waitFor(() => expect(screen.getByText(/^Bloqueadas pelo navegador/)).toBeInTheDocument());
    expect(box).not.toBeChecked();
  });

  it('is disabled, without errors, when the browser has no Notification API', async () => {
    vi.stubGlobal('Notification', undefined);
    const user = userEvent.setup();
    setup();
    await open(user);
    expect(screen.getByRole('switch', { name: 'System notifications' })).toBeDisabled();
    expect(screen.getByText('Not available in this browser')).toBeInTheDocument();
  });
});
