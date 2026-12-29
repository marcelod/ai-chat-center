import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SkillUse } from '@shared/skills';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { INITIAL_OVERVIEW, OverviewPanel } from './OverviewPanel';
import { SessionList } from './SessionList';

const use = (name: string, o: Partial<SkillUse> = {}): SkillUse => ({ name, origin: 'plugin', firstAt: '2026-01-05T10:00:00Z', you: 1, claude: 0, ...o });
const sv = (o: Partial<SessionView> = {}): SessionView => ({ sessionId: 's1', name: 'billing-api', cwd: '/home/me/billing-api', state: 'idle', pendingAppMessageIds: [], ...o });
const skill: Partial<SessionView> = {
  role: { kind: 'skill', name: 'coordinator:coordinator', origin: 'plugin' },
  skills: [use('superpowers:brainstorming', { you: 0, claude: 2 }), use('coordinator:coordinator', { you: 3 })],
};
const agent: Partial<SessionView> = { role: { kind: 'agent', name: 'reviewer' } };
const onlyClaude: Partial<SessionView> = { skills: [use('a:one', { you: 0, claude: 1 }), use('two', { you: 0, claude: 1, origin: undefined })] };

const chat = (s: SessionView, lang: 'en' | 'pt-BR' = 'en') =>
  render(
    <LangProvider lang={lang}>
      <ChatView session={s} events={[]} pending={[]} loading={false} onSend={vi.fn(async () => {})} onBack={() => {}} />
    </LangProvider>,
  );
const list = (s: SessionView) =>
  render(
    <LangProvider lang="en">
      <SessionList connected={[s]} others={[]} unread={{ s1: 3 }} selectedId={null} onSelect={vi.fn()} />
    </LangProvider>,
  );
function Overview({ s }: { s: SessionView }) {
  const [view, setView] = useState(INITIAL_OVERVIEW);
  return (
    <LangProvider lang="en">
      <OverviewPanel connected={[s]} others={[]} unread={{}} view={view} onView={setView} onOpen={vi.fn()} onReply={vi.fn()} onClose={vi.fn()} />
    </LangProvider>
  );
}
const overview = (s: SessionView) => render(<Overview s={s} />);
const tags = () => [...document.querySelectorAll('[data-role-tag]')] as HTMLElement[];
const TIP = 'Skill loaded in this conversation: coordinator:coordinator (from a plugin)';

describe('the role tag (spec 2026-12-29-session-skill-tag)', () => {
  it('session list: the short name, the full one and its origin in the tip and for a screen reader; no +N', () => {
    list(sv(skill));
    const [tag] = tags();
    expect(within(tag).getByText('coordinator')).toBeInTheDocument();
    expect(tag).toHaveAttribute('title', TIP);
    expect(screen.getByRole('button', { name: /billing-api.*Skill loaded in this conversation: coordinator:coordinator/ })).toContainElement(tag);
    expect(screen.queryByText('+1')).toBeNull();
    // It is the one that gives way: shrinks, is cut, and is not on the line of the name and the time.
    expect(tag).toHaveClass('min-w-0', 'shrink');
    expect(within(tag).getByText('coordinator')).toHaveClass('truncate');
    expect(screen.getByText('billing-api').parentElement).not.toContainElement(tag);
  });

  it('session list, waiting for you: the tag gives its room to the warning', () => {
    list(sv({ ...skill, state: 'waiting' }));
    const warning = document.querySelector('[data-waiting-icon]')!.nextElementSibling!;
    expect(warning).toHaveClass('shrink-0');
    expect(tags()[0].parentElement).toContainElement(warning as HTMLElement);
  });

  it('overview: the tag in the row, and its text in the name of the row', () => {
    overview(sv({ ...agent, state: 'busy' }));
    expect(tags().length).toBeGreaterThan(0);
    expect(tags()[0]).toHaveTextContent('reviewer');
    expect(screen.getByRole('button', { name: /billing-api.*Started with the agent reviewer/ })).toBeInTheDocument();
  });

  it('overview: a stopped session too, once its folded group is open', async () => {
    overview(sv(skill));
    expect(tags()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /1 stopped/ }));
    expect(tags().length).toBeGreaterThan(0);
    expect(tags()[0]).toHaveAttribute('title', TIP);
  });

  it('header: the tag and +N; the list by keyboard, with full names, first time, counts and who; Esc gives the focus back', async () => {
    const user = userEvent.setup();
    chat(sv(skill));
    const button = screen.getByRole('button', { name: `${TIP}, 1 more skill` });
    expect(button).toHaveTextContent('+1');
    button.focus();
    await user.keyboard('{Enter}');
    const panel = screen.getByRole('dialog', { name: 'Skills of this conversation' });
    expect(panel).toHaveFocus();
    const rows = within(panel).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/^coordinator:coordinatorfrom a plugin · first at .+ · you: 3×$/);
    expect(rows[1]).toHaveTextContent(/^superpowers:brainstormingfrom a plugin · first at .+ · Claude: 2×$/);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveFocus();
  });

  it('header, only skills Claude loaded: no main tag, just "N skills" with the list; nothing in the list of sessions', async () => {
    const { unmount } = chat(sv(onlyClaude));
    expect(tags()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: '2 skills' }));
    expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual([expect.stringContaining('a:one'), expect.stringMatching(/^twofirst at /)]);
    unmount();
    list(sv(onlyClaude));
    expect(tags()).toHaveLength(0);
  });

  it('header, an agent and the skills beside it', async () => {
    chat(sv({ ...agent, skills: [use('x')] }));
    const button = screen.getByRole('button', { name: 'Started with the agent reviewer, 1 more skill' });
    await userEvent.click(button);
    expect(screen.getByRole('dialog')).toHaveTextContent('Started with the agent reviewer');
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(screen.getByRole('heading', { level: 2 }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('nothing when there is none', () => {
    chat(sv());
    expect(screen.queryByTestId('role-info')).toBeNull();
    list(sv());
    overview(sv({ state: 'busy' }));
    expect(screen.getByTestId('overview-summary')).toHaveTextContent('1 working');
    expect(tags()).toHaveLength(0);
  });

  it('in Portuguese', () => {
    chat(sv(skill), 'pt-BR');
    expect(screen.getByRole('button', { name: 'Skill carregada nesta conversa: coordinator:coordinator (de um plugin), mais 1 skill' })).toBeInTheDocument();
  });
});
