import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionView, Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { fiveHourPct } from './ColdCacheDialog';
import { saveAskColdResume } from '../prefs';

// Cold prompt cache warning (backlog idea 26): before Resume of an ended conversation, a line in the panel or (with
// Settings → Sessions → "Ask before resuming with a cold cache" on) a question; a line above the message box of an
// idle one.

afterEach(() => {
  saveAskColdResume(false);
  localStorage.clear();
});

const NOW = Date.parse('2026-12-09T10:00:00Z');
const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'billing-api',
  cwd: '/home/me/billing-api',
  state: 'disconnected',
  pendingAppMessageIds: [],
  ...over,
});
const usage = (o: Partial<Usage> = {}): Usage => ({
  fiveHour: { usedPercentage: 42.4, resetsAt: new Date(NOW + 2 * 3_600_000).toISOString() },
  updatedAt: new Date(NOW).toISOString(),
  ...o,
});
const err = (status: number) => Object.assign(new Error(String(status)), { status });

function chat(s: SessionView, props: { onResume?: () => Promise<void>; onSend?: (t: string) => Promise<void>; usage?: Usage } = {}) {
  const onSend = props.onSend ?? vi.fn(async () => {});
  render(
    <LangProvider lang="en">
      <ChatView session={s} usage={props.usage} events={[]} pending={[]} loading={false} onSend={onSend} onBack={() => {}} onResume={props.onResume} now={() => NOW} />
    </LangProvider>,
  );
  return { onSend };
}

const panelButton = () => screen.getByRole('button', { name: 'Resume in the background' });

// Backlog 2026-12-17: whoever presses Resume wants to resume, so by default it does not ask.
describe('Resume with a cold cache, not asking first (the default)', () => {
  it('resumes at once, with no question, and the panel shows the cost as a line', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume, usage: usage() });
    const line = screen.getByTestId('resume-cold-notice');
    expect(line).toHaveTextContent('Cold cache · resuming reloads ~250k tokens');
    expect(line).toHaveAttribute('role', 'note');
    expect(line.getAttribute('title')).toContain('Settings → Sessions → Ask before resuming with a cold cache');
    expect(screen.getByTestId('resume-panel')).toContainElement(line);
    await userEvent.setup().click(panelButton());
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('the Resume item of the conversation menu resumes at once too', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 1_250_000 } }), { onResume });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Resume in the background' }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('no line without a cold cache', () => {
    chat(session(), { onResume: async () => {} });
    expect(screen.getByTestId('resume-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('resume-cold-notice')).toBeNull();
  });

  it('a refusal is shown as before', async () => {
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume: async () => Promise.reject(err(409)) });
    await userEvent.setup().click(panelButton());
    expect((await screen.findByRole('alert')).textContent).toContain('still open in a terminal');
  });

  it('turning the setting on brings back the question, and the line gives way to it', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume });
    expect(screen.getByTestId('resume-cold-notice')).toBeInTheDocument();
    act(() => saveAskColdResume(true));
    expect(screen.queryByTestId('resume-cold-notice')).toBeNull();
    await userEvent.setup().click(panelButton());
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(onResume).not.toHaveBeenCalled();
  });
});

describe('Resume of an ended conversation with a cold cache, asking first', () => {
  beforeEach(() => saveAskColdResume(true));

  it('no line in the panel: the question tells it', () => {
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume: async () => {} });
    expect(screen.queryByTestId('resume-cold-notice')).toBeNull();
  });

  it('asks first, with the tokens and the 5-hour usage; Resume anyway resumes', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume, usage: usage() });
    const user = userEvent.setup();
    await user.click(panelButton());
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveAccessibleName('Cold cache · resuming reloads ~250k tokens of context');
    expect(dialog.textContent).toContain('5-hour usage now: 42%');
    expect(onResume).not.toHaveBeenCalled();
    expect(panelButton()).toBeDisabled(); // not "Resuming…" while it asks
    await user.click(screen.getByRole('button', { name: 'Resume anyway' }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('Cancel (or Escape) does not resume, and Resume can be pressed again', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume });
    const user = userEvent.setup();
    await user.click(panelButton());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(panelButton()).toBeEnabled();
    await user.click(panelButton());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onResume).not.toHaveBeenCalled();
  });

  it('the Resume item of the conversation menu asks too', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 1_250_000 } }), { onResume });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Resume in the background' }));
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Cold cache · resuming reloads ~1.3M tokens of context');
    expect(onResume).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Resume anyway' }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('a refusal after Resume anyway is shown as before', async () => {
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume: async () => Promise.reject(err(409)) });
    const user = userEvent.setup();
    await user.click(panelButton());
    await user.click(screen.getByRole('button', { name: 'Resume anyway' }));
    expect((await screen.findByRole('alert')).textContent).toContain('still open in a terminal');
  });

  it('warm or small (no coldCache from the hub): resumes directly', async () => {
    const onResume = vi.fn(async () => {});
    chat(session(), { onResume });
    await userEvent.setup().click(panelButton());
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('no usage line when the app has no current 5-hour usage', async () => {
    chat(session({ coldCache: { tokens: 250_000 } }), { onResume: async () => {} });
    await userEvent.setup().click(panelButton());
    expect(screen.getByRole('alertdialog').textContent).not.toContain('5-hour usage');
  });
});

// Backlog (2026-12-11, 0.9.15): Resume did nothing. The question opened and closed at once: the second press of a
// double click (or a repeated click on an app that answered slowly) landed on the backdrop, which cancelled it.
describe('the cold-cache question stays open', () => {
  beforeEach(() => saveAskColdResume(true));
  const backdrop = () => screen.getByTestId('cold-cache-dialog').parentElement!;

  it('a double click on Resume, or a second click a moment later, leaves the question open', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 176_348 } }), { onResume });
    const user = userEvent.setup();
    await user.click(panelButton());
    fireEvent.mouseDown(backdrop(), { detail: 2 });
    fireEvent.mouseDown(backdrop(), { detail: 1 });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(onResume).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Resume anyway' }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('the backdrop never answers it: only Resume anyway, Cancel or Escape do', async () => {
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(1_000);
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 176_348 } }), { onResume });
    const user = userEvent.setup();
    await user.click(panelButton());
    now.mockReturnValue(60_000);
    fireEvent.mouseDown(backdrop());
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onResume).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it('stays open through updates of the session list, then Resume anyway resumes once', async () => {
    const onResume = vi.fn(async () => {});
    const s = session({ coldCache: { tokens: 176_348 }, background: { kind: 'scene', value: 'city' } });
    const ui = (v: SessionView) => (
      <LangProvider lang="en">
        <ChatView session={v} usage={usage()} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={onResume} now={() => NOW} />
      </LangProvider>
    );
    const { rerender } = render(ui(s));
    const user = userEvent.setup();
    await user.click(panelButton());
    // Each refresh brings new objects for the same session (another session working keeps updating the list).
    for (let i = 0; i < 10; i++) rerender(ui({ ...s, pendingAppMessageIds: [] }));
    // A refresh that briefly lacks the cold cache leaves the open question alone.
    rerender(ui({ ...s, coldCache: undefined }));
    rerender(ui({ ...s }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resume anyway' }));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('the menu item: a double click leaves the question open, and Resume anyway resumes', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 176_348 } }), { onResume });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Resume in the background' }));
    fireEvent.mouseDown(backdrop(), { detail: 2 });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resume anyway' }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('a repeated Enter from the Resume button does not answer it; a later Enter does', async () => {
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(1_000);
    const onResume = vi.fn(async () => {});
    chat(session({ coldCache: { tokens: 176_348 } }), { onResume });
    const user = userEvent.setup();
    panelButton().focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Resume anyway' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onResume).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    now.mockReturnValue(3_000);
    await user.keyboard('{Enter}');
    expect(onResume).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });
});

describe('fiveHourPct', () => {
  it('the rounded percentage while the window runs; null once it reset, when detached or unknown', () => {
    expect(fiveHourPct(usage(), NOW)).toBe(42);
    expect(fiveHourPct(usage(), NOW + 3 * 3_600_000)).toBeNull();
    expect(fiveHourPct(usage({ detached: true }), NOW)).toBeNull();
    expect(fiveHourPct({ updatedAt: new Date(NOW).toISOString() }, NOW)).toBeNull();
    expect(fiveHourPct(undefined, NOW)).toBeNull();
  });
});

describe('reply to an idle session with a cold cache', () => {
  it('a line above the message box, and sending works as usual', async () => {
    const { onSend } = chat(session({ state: 'idle', coldCache: { tokens: 250_000 } }));
    expect(screen.getByTestId('composer-notice').textContent).toBe('Cold cache · the next message reloads ~250k tokens');
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), 'go on');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).toHaveBeenCalledWith('go on');
  });

  it('no line while it works, nor without a cold cache', () => {
    chat(session({ state: 'busy', coldCache: { tokens: 250_000 } }));
    expect(screen.queryByTestId('composer-notice')).toBeNull();
  });

  it('no line for a warm session', () => {
    chat(session({ state: 'idle' }));
    expect(screen.queryByTestId('composer-notice')).toBeNull();
  });
});
