import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { ModeMenu } from './ModeMenu';

// Spec 2026-12-15-permission-mode: the permission mode chip opens a menu to switch the mode.

const session = (over: Partial<SessionView> = {}): SessionView => ({ sessionId: 'pm1', name: 'n', cwd: '/p', state: 'idle', pendingAppMessageIds: [], ...over });
const chat = (s: SessionView, props: Partial<Parameters<typeof ChatView>[0]> = {}) =>
  render(
    <LangProvider lang="en">
      <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onCommand={async () => {}} {...props} />
    </LangProvider>,
  );
const menu = (props: Parameters<typeof ModeMenu>[0]) =>
  render(
    <LangProvider lang="en">
      <ModeMenu {...props} />
    </LangProvider>,
  );
const row = (name: RegExp) => screen.getByRole('menuitemradio', { name });
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};

describe('permission mode menu', () => {
  it('the footer chip opens the menu: five modes, each with its line, the current one checked', async () => {
    chat(session({ bgId: '5e1b5e9b', mode: 'auto' }), { onSwitchMode: vi.fn(async () => 'plan') });
    const user = userEvent.setup();
    const chip = screen.getByRole('button', { name: 'Switch the permission mode: Automatic' });
    expect(chip.closest('footer')).not.toBeNull();
    await user.click(chip);
    const m = screen.getByRole('menu', { name: 'Permission mode' });
    expect(within(m).getAllByRole('menuitemradio')).toHaveLength(5);
    expect(row(/^Automatic/)).toHaveAttribute('aria-checked', 'true');
    expect(row(/^Manual/)).toHaveAttribute('aria-checked', 'false');
    expect(row(/^Plan/)).toHaveTextContent('Reads and plans; changes nothing until you approve the plan.');
    expect(row(/^Accept edits/)).toHaveTextContent('Edits files without asking');
  });

  it('choosing a mode shows "Switching…" until the hub answers, then the mode it read', async () => {
    const d = deferred<string>();
    const onSwitchMode = vi.fn(() => d.promise);
    chat(session({ bgId: '5e1b5e9b', mode: 'default' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    await user.click(row(/^Plan/));
    expect(onSwitchMode).toHaveBeenCalledWith('plan');
    const chip = screen.getByRole('button', { name: /^Switch the permission mode/ });
    expect(chip).toHaveTextContent('Switching…');
    expect(chip).toBeDisabled();
    await act(async () => d.resolve('plan'));
    expect(screen.getByRole('button', { name: 'Switch the permission mode: Plan' })).toBeEnabled();
  });

  it('a failure shows an error and the chip goes back to the mode the session is in', async () => {
    const onSwitchMode = vi.fn(async () => {
      throw Object.assign(new Error('409'), { status: 409, code: 'not-at-prompt' });
    });
    chat(session({ bgId: '5e1b5e9b', mode: 'default' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    await user.click(row(/^Automatic/));
    expect(await screen.findByRole('alert')).toHaveTextContent('The session is showing a question or a menu');
    expect(screen.getByRole('button', { name: 'Switch the permission mode: Manual' })).toBeInTheDocument();
  });

  it('a mode the session does not have is disabled after the hub says so', async () => {
    const onSwitchMode = vi.fn(async () => {
      throw Object.assign(new Error('409'), { status: 409, code: 'mode-unavailable' });
    });
    chat(session({ bgId: '5e1b5e9b', mode: 'default' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    await user.click(row(/^Automatic/));
    expect(await screen.findByRole('alert')).toHaveTextContent('That mode is not available in this session.');
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    expect(row(/^Automatic/)).toHaveAttribute('aria-disabled', 'true');
    expect(row(/^Automatic/)).toHaveTextContent('Not available in this session');
    await user.click(row(/^Automatic/));
    expect(onSwitchMode).toHaveBeenCalledTimes(1);
  });

  it('chat mode: Bypass permissions is disabled, "Only in terminal mode"', async () => {
    const onSwitchMode = vi.fn(async () => 'bypassPermissions');
    chat(session({ bgId: '5e1b5e9b', mode: 'default' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    expect(row(/^Bypass permissions/)).toHaveAttribute('aria-disabled', 'true');
    expect(row(/^Bypass permissions/)).toHaveTextContent('Only in terminal mode');
    await user.click(row(/^Bypass permissions/));
    expect(onSwitchMode).not.toHaveBeenCalled();
  });

  it('a busy session: every row disabled until the turn ends', async () => {
    const onSwitchMode = vi.fn(async () => 'plan');
    chat(session({ bgId: '5e1b5e9b', mode: 'default', state: 'busy' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    for (const r of screen.getAllByRole('menuitemradio')) expect(r).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('mode-menu-reason')).toHaveTextContent('Available when the session finishes the turn');
    await user.click(row(/^Plan/));
    expect(onSwitchMode).not.toHaveBeenCalled();
  });

  it('a window session: the menu opens with the explanations, every row disabled, "change it there (Shift+Tab)"', async () => {
    const onSwitchMode = vi.fn(async () => 'plan');
    chat(session({ mode: 'auto' }), { onSwitchMode });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    expect(row(/^Plan/)).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('mode-menu-reason')).toHaveTextContent('This session runs in a terminal window: change it there (Shift+Tab)');
    expect(row(/^Manual/)).toHaveTextContent('Asks before editing files or running commands.');
    await user.click(row(/^Manual/));
    expect(onSwitchMode).not.toHaveBeenCalled();
  });

  it('a message sent while the mode is switching waits for the switch to end', async () => {
    const d = deferred<string>();
    const onSend = vi.fn(async () => {});
    chat(session({ bgId: '5e1b5e9b', mode: 'default' }), { onSwitchMode: () => d.promise, onSend });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    await user.click(row(/^Plan/));
    await user.type(screen.getByRole('textbox', { name: /Message/i }), 'go{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    await act(async () => d.resolve('plan'));
    await vi.waitFor(() => expect(onSend).toHaveBeenCalledWith('go'));
  });

  it('terminal mode: Bypass permissions asks once in its row, then switches', async () => {
    const onSwitch = vi.fn(async () => 'bypassPermissions');
    menu({ mode: 'plan', where: 'terminal', onSwitch, placement: 'down' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    await user.click(row(/^Bypass permissions/));
    expect(onSwitch).not.toHaveBeenCalled();
    expect(screen.getByText('Runs everything without asking. Switch?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    expect(onSwitch).toHaveBeenCalledWith('bypassPermissions');
    expect(await screen.findByRole('button', { name: 'Switch the permission mode: Bypass permissions' })).toBeInTheDocument();
  });

  it('no confirmation for Accept edits or Automatic; the number keys pick a row', async () => {
    const onSwitch = vi.fn(async (m: string) => m);
    menu({ mode: 'plan', where: 'terminal', onSwitch });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^Switch the permission mode/ }));
    await user.click(row(/^Accept edits/));
    expect(onSwitch).toHaveBeenLastCalledWith('acceptEdits');
    await user.click(await screen.findByRole('button', { name: 'Switch the permission mode: Accept edits' }));
    await user.keyboard('1');
    expect(onSwitch).toHaveBeenLastCalledWith('auto');
  });

  it('Don\'t ask: shown as the current mode; the others are disabled (leaving it is one way)', async () => {
    const onSwitch = vi.fn(async (m: string) => m);
    menu({ mode: 'dontAsk', where: 'terminal', onSwitch });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: "Switch the permission mode: Don't ask" }));
    expect(row(/^Don't ask/)).toHaveAttribute('aria-checked', 'true');
    expect(row(/^Manual/)).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByTestId('mode-menu-reason')).toHaveTextContent("Started in Don't ask: change it in the terminal");
    await user.click(row(/^Manual/));
    expect(onSwitch).not.toHaveBeenCalled();
  });

  it('the menu fits the room left in the window and scrolls inside; under the header chip it stays inside the window', async () => {
    const at = (r: Partial<DOMRect>) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...r } as DOMRect);
    const spy = at({ top: 500, bottom: 530, left: 900, right: 1000 });
    const user = userEvent.setup();
    const up = menu({ mode: 'plan', where: 'chat', onSwitch: vi.fn(async (m: string) => m), placement: 'up' });
    await user.click(screen.getByRole('button', { name: 'Switch the permission mode: Plan' }));
    const m = screen.getByRole('menu', { name: 'Permission mode' });
    expect(m.style.maxHeight).toBe('488px');
    expect(m).toHaveClass('overflow-y-auto');
    up.unmount();
    spy.mockRestore();
    // A narrow window (jsdom: 1024 wide, 768 high) with the chip at its left: the menu is moved right to stay inside.
    at({ top: 10, bottom: 40, left: 20, right: 120 });
    menu({ mode: 'plan', where: 'terminal', onSwitch: vi.fn(async (m: string) => m), placement: 'down', compact: true });
    await user.click(screen.getByRole('button', { name: 'Switch the permission mode: Plan' }));
    const d = screen.getByRole('menu', { name: 'Permission mode' });
    expect(d.style.maxHeight).toBe('716px');
    expect(d.style.left).toBe('-12px'); // 8px from the window's edge, against the chip's box at 20px
    expect(d.style.width).toBe('304px');
    vi.restoreAllMocks();
  });

  it('without a way to switch (a disconnected session) the chip only shows the mode', () => {
    menu({ mode: 'acceptEdits', where: 'chat' });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTitle('Permission mode')).toHaveTextContent(/^Accept edits$/);
  });
});
