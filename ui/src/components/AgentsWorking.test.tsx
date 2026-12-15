import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { SessionList } from './SessionList';

// Spec 2026-11-26-side-panel: "agents working (N)", apart from "working" (Claude's turn) and "idle".

const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'proj',
  cwd: '/home/me/proj',
  state: 'idle',
  pendingAppMessageIds: [],
  ...over,
});

function chat(s: SessionView, subagents = vi.fn(async () => [])) {
  render(
    <LangProvider lang="en">
      <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} panel={{ file: async () => new Blob(['']), subagents }} />
    </LangProvider>,
  );
  return subagents;
}

describe('agents working', () => {
  it('an idle session with subagents working says so in the header; clicking opens the subagents', async () => {
    const subagents = chat(session({ agentsWorking: 5 }));
    const pill = screen.getByRole('button', { name: /Show subagents/ });
    expect(pill).toHaveTextContent('agents working (5)');
    // The state is in the accessible name too, first (what a voice user says), then what the button does.
    expect(pill).toHaveAccessibleName('agents working (5). Show subagents');
    expect(pill).toHaveAttribute('data-state', 'agents');
    await userEvent.click(pill);
    expect(await screen.findByTestId('side-panel')).toBeTruthy();
    expect(subagents).toHaveBeenCalled();
  });

  it('a busy session stays "working"; an idle one without agents stays idle', () => {
    chat(session({ state: 'busy', agentsWorking: 2 }));
    expect(screen.getByRole('button', { name: /Show subagents/ })).toHaveTextContent('working…');
  });

  it('idle without agents', () => {
    chat(session());
    expect(screen.getByRole('button', { name: /Show subagents/ })).toHaveTextContent('idle');
  });

  it('the session list shows a discreet sign with the count', () => {
    render(
      <LangProvider lang="en">
        <SessionList
          connected={[session({ agentsWorking: 3 }), session({ sessionId: 's2', name: 'other' })]}
          others={[]}
          unread={{}}
          selectedId={null}
          onSelect={() => {}}
          onLanguage={() => {}}
        />
      </LangProvider>,
    );
    const row = document.querySelector('[data-session="s1"]') as HTMLElement;
    expect(within(row).getByTitle('3 subagents working')).toHaveTextContent('3');
    expect(row).toHaveTextContent('Status: idle, 3 subagents working');
    const other = document.querySelector('[data-session="s2"]') as HTMLElement;
    expect(within(other).queryByTitle(/subagents working/)).toBeNull();
  });

  it('the count sits on the avatar corner in place of the state dot; unread stays alone on the right (0.12.0)', () => {
    render(
      <LangProvider lang="en">
        <SessionList
          connected={[
            session({ agentsWorking: 2, lastEvent: { kind: 'assistant', id: 'e1', ts: '2026-12-14T10:00:00Z', text: 'hi' } }),
            session({ sessionId: 's2', name: 'waiting', state: 'waiting' }),
            session({ sessionId: 's3', name: 'gone', state: 'disconnected', agentsWorking: 4 }),
          ]}
          others={[]}
          unread={{ s1: 3 }}
          selectedId={null}
          onSelect={() => {}}
          onLanguage={() => {}}
        />
      </LangProvider>,
    );
    const row = document.querySelector('[data-session="s1"]') as HTMLElement;
    const avatar = row.querySelector('[data-avatar]') as HTMLElement;
    expect(avatar.querySelector('[data-agents]')).toHaveTextContent('2');
    expect(avatar.querySelector('.rounded-full.h-3')).toBeNull();
    // The unread count is the only badge on the right, and the time turns the accent colour.
    expect(row.querySelectorAll('[data-agents]')).toHaveLength(1);
    expect(row.querySelector('time')).toHaveClass('text-accent', 'font-semibold');
    const waiting = document.querySelector('[data-session="s2"]') as HTMLElement;
    expect(waiting.querySelector('[data-waiting-icon]')).not.toBeNull();
    expect(waiting.querySelector('time')).toBeNull();
    const gone = document.querySelector('[data-session="s3"]') as HTMLElement;
    expect(gone.querySelector('[data-agents]')).toBeNull();
    expect(gone.querySelector('.bg-disconnected')).not.toBeNull();
  });

  it('one subagent is said in the singular', () => {
    render(
      <LangProvider lang="en">
        <SessionList connected={[session({ agentsWorking: 1 })]} others={[]} unread={{}} selectedId={null} onSelect={() => {}} onLanguage={() => {}} />
      </LangProvider>,
    );
    const row = document.querySelector('[data-session="s1"]') as HTMLElement;
    expect(within(row).getByTitle('1 subagent working')).toHaveTextContent('1');
  });
});
