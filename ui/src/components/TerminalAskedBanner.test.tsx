import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ChatEvent, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';

// When Claude's last reply asks for something in the terminal, a background session shows the same banner as an
// approval, with "Open in a terminal"; there is no terminal button by the message field (design board, 2026-12-05).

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

function chat(
  s: SessionView,
  events: ChatEvent[] = [],
  opts: { onOpenTerminal?: () => Promise<void>; lang?: 'en' | 'pt-BR'; terminalAvailable?: boolean } = {},
) {
  render(
    <LangProvider lang={opts.lang ?? 'en'}>
      <ChatView
        session={s}
        events={events}
        pending={[]}
        loading={false}
        onSend={async () => {}}
        onBack={() => {}}
        onOpenTerminal={opts.onOpenTerminal ?? vi.fn(async () => {})}
        terminalAvailable={opts.terminalAvailable}
      />
    </LangProvider>,
  );
}
const banner = () => screen.queryByTestId('terminal-asked-banner');
const asks = 'Please answer in the terminal: an app message does not count as approval.';

describe('banner when Claude asks for the terminal', () => {
  it('no terminal button by the message field', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Done, the tests pass.')]);
    expect(screen.queryByTestId('composer-open-terminal')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open in a terminal' })).toBeNull();
  });

  it('shows the banner with the attach command, and opens the terminal', async () => {
    const onOpenTerminal = vi.fn(async () => {});
    chat(session({ bgId: '5e1b5e9b' }), [reply(asks)], { onOpenTerminal });
    const b = banner()!;
    expect(b).toHaveTextContent('Claude asked for something in the terminal');
    expect(b).toHaveTextContent('claude attach 5e1b5e9b');
    await userEvent.setup().click(within(b).getByRole('button', { name: 'Open in a terminal' }));
    expect(onOpenTerminal).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId('terminal-outcome')).textContent).toContain('Terminal opened');
  });

  it('offers terminal mode too when it is on', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply(asks)], { terminalAvailable: true });
    expect(within(banner()!).getByRole('button', { name: 'Open in terminal mode' })).toBeInTheDocument();
  });

  it('no banner when the last reply does not ask for the terminal', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Done, the tests pass.')]);
    expect(banner()).toBeNull();
  });

  it('no banner once the user replied', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Responda no terminal.'), { kind: 'user', id: 'u2', ts, text: 'feito', origin: 'app' }]);
    expect(banner()).toBeNull();
  });

  it('no banner for a terminal (non-background) session or a disconnected one', () => {
    chat(session(), [reply('Run this in your terminal.')]);
    expect(banner()).toBeNull();
  });

  it('no second banner while an approval is waiting', () => {
    chat(session({ bgId: '5e1b5e9b', state: 'waiting', waitingKind: 'permission' }), [reply(asks)]);
    expect(banner()).toBeNull();
    expect(screen.getByTestId('waiting-banner')).toBeInTheDocument();
  });

  it('has Portuguese text', () => {
    chat(session({ bgId: '5e1b5e9b' }), [reply('Rode isto no seu terminal.')], { lang: 'pt-BR' });
    const b = banner()!;
    expect(b).toHaveTextContent('O Claude pediu algo no terminal');
    expect(within(b).getByRole('button', { name: 'Abrir no terminal' })).toBeInTheDocument();
  });
});
