import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChatEvent, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';

// "Open in a terminal" next to the message field of a background session, highlighted when Claude's last reply
// asks for something in the terminal (backlog 2026-12-03, round of 2026-12-04).

const ts = '2026-12-04T10:00:00.000Z';
const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'billing-api',
  cwd: '/home/me/billing-api',
  state: 'idle',
  pendingAppMessageIds: [],
  ...over,
});
const reply = (text: string): ChatEvent => ({ kind: 'assistant', id: 'a1', ts, text });

function chat(s: SessionView, events: ChatEvent[] = [], onOpenTerminal: () => Promise<void> = vi.fn(async () => {}), lang: 'en' | 'pt-BR' = 'en') {
  render(
    <LangProvider lang={lang}>
      <ChatView session={s} events={events} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onOpenTerminal={onOpenTerminal} />
    </LangProvider>,
  );
}
const button = () => screen.queryByTestId('composer-open-terminal');

describe('Open in a terminal by the message field', () => {
  it('is there for a connected background session and opens the terminal', async () => {
    const onOpenTerminal = vi.fn(async () => {});
    chat(session({ bgId: '5e1b5e9b' }), [], onOpenTerminal);
    const b = button()!;
    expect(b).toHaveAccessibleName('Open in a terminal');
    expect(b).toHaveAttribute('data-highlight', 'false');
    await userEvent.setup().click(b);
    expect(onOpenTerminal).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId('terminal-outcome')).textContent).toContain('Terminal opened');
  });

  it('is not there for a terminal (non-background) session, even when Claude asks for the terminal', () => {
    chat(session(), [reply('Run this in your terminal.')]);
    expect(button()).toBeNull();
  });

  it('is not there for a disconnected background session', () => {
    chat(session({ bgId: '5e1b5e9b', state: 'disconnected' }));
    expect(button()).toBeNull();
  });

  it('is not there when the app cannot open terminals', () => {
    render(
      <LangProvider lang="en">
        <ChatView session={session({ bgId: '5e1b5e9b' })} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} />
      </LangProvider>,
    );
    expect(button()).toBeNull();
  });

  it('is highlighted when the last reply asks for the terminal, and says why', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Please answer in the terminal: an app message does not count as approval.')]);
    const b = button()!;
    expect(b).toHaveAttribute('data-highlight', 'true');
    expect(b).toHaveAccessibleDescription('Claude asked for something in the terminal');
  });

  it('is not highlighted once the user replied', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Responda no terminal.'), { kind: 'user', id: 'u2', ts, text: 'feito', origin: 'app' }]);
    expect(button()).toHaveAttribute('data-highlight', 'false');
  });

  it('has Portuguese labels', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Rode isto no seu terminal.')], vi.fn(async () => {}), 'pt-BR');
    const b = button()!;
    expect(b).toHaveAccessibleName('Abrir no terminal');
    expect(b).toHaveAccessibleDescription('O Claude pediu algo no terminal');
  });
});
