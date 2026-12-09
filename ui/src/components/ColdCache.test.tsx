import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionView, Usage } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { fiveHourPct } from './ColdCacheDialog';

// Cold prompt cache warning (backlog idea 26): a question before Resume of an ended conversation, a line above
// the message box of an idle one.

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

describe('Resume of an ended conversation with a cold cache', () => {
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
