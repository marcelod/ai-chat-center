import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LiveSession, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { INITIAL_OVERVIEW, OverviewPanel, type OverviewView } from './OverviewPanel';
import { saveOverviewFlat } from '../prefs';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const msg = (min: number, text = `msg ${min}`) => ({ kind: 'assistant' as const, id: `e${min}`, ts: ago(min), text });
const sv = (o: Partial<SessionView> & { sessionId: string }): SessionView => ({ name: o.sessionId, cwd: '/home/me/a', state: 'idle', pendingAppMessageIds: [], ...o });

const connected: SessionView[] = [
  sv({ sessionId: 'ask', name: 'prs 550', cwd: '/home/me/meeta', state: 'idle', needsInput: true, bgId: 'aaaaaaaa', lastEvent: msg(5, 'Shall I check it too?'), context: { used: 76_000, size: 200_000 } }),
  sv({ sessionId: 'run', name: 'gold excel', cwd: '/home/me/sky', state: 'busy', busySince: ago(12), agentsWorking: 2, lastEvent: msg(1) }),
  sv({ sessionId: 'done', name: 'tabela', cwd: '/home/me/sky', lastEvent: msg(32) }),
  sv({ sessionId: 'gone', name: 'old one', cwd: '/home/me/old', state: 'disconnected', lastEvent: msg(600) }),
];
const others: LiveSession[] = [
  { pid: 3, cwd: '/home/me/meeta', kind: 'background', bgId: 'bbbbbbbb', sessionId: 'nc-bg', name: 'free bg', status: 'idle', state: 'done' },
  { pid: 4, cwd: '/home/me/term', kind: 'interactive', sessionId: 'nc-term', name: 'term one', status: 'idle' },
];

type Over = Partial<Parameters<typeof OverviewPanel>[0]>;
function Harness(p: Over) {
  const [view, setView] = useState<OverviewView>(INITIAL_OVERVIEW);
  return (
    <LangProvider lang="en">
      <OverviewPanel
        connected={connected}
        others={others}
        unread={{ done: 2 }}
        view={view}
        onView={setView}
        onOpen={vi.fn()}
        onReply={vi.fn()}
        onClose={vi.fn()}
        now={() => NOW}
        {...p}
      />
    </LangProvider>
  );
}
const row = (key: string) => document.querySelector(`[data-row="${key}"]`) as HTMLElement;

afterEach(() => saveOverviewFlat(false));

describe('OverviewPanel (spec 2026-12-02-overview-panel)', () => {
  it('summary, filter counts and the heading focused on open', () => {
    render(<Harness />);
    expect(screen.getByTestId('overview-summary')).toHaveTextContent('1 waiting for you · 1 working · 4 stopped');
    expect(screen.getByRole('heading', { name: 'Overview' })).toHaveFocus();
    const f = (k: string) => document.querySelector(`[data-filter="${k}"]`) as HTMLElement;
    expect(f('all')).toHaveTextContent('All6');
    expect(f('waiting')).toHaveTextContent('Waiting for you1');
    expect(f('working')).toHaveTextContent('Working1');
    expect(f('stopped')).toHaveTextContent('Stopped4');
    expect(f('all')).toHaveAttribute('aria-pressed', 'true');
  });

  it('filters by state', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(document.querySelector('[data-filter="waiting"]') as HTMLElement);
    expect(document.querySelector('[data-filter="waiting"]')).toHaveAttribute('aria-pressed', 'true');
    expect([...document.querySelectorAll('[data-row]')].map((e) => e.getAttribute('data-row'))).toEqual(['ask']);
  });

  it('groups by project (the folder outside git); a group with only stopped sessions starts closed and opens on click', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const old = document.querySelector('[data-group="/home/me/old"]') as HTMLElement;
    expect(old).toHaveAttribute('aria-expanded', 'false');
    expect(old).toHaveTextContent('~/old· 1 stopped');
    expect(row('gone')).toBeNull();
    await user.click(old);
    expect(row('gone')).not.toBeNull();
    expect(document.querySelector('[data-group="/home/me/meeta"]')).toHaveAttribute('aria-expanded', 'true');
    // The group with something waiting comes first.
    expect(document.querySelector('[data-group]')).toHaveAttribute('data-group', '/home/me/meeta');
  });

  it('each folder group is its own card, apart from the next, with a tinted header; open or closed', () => {
    render(<Harness />);
    const blocks = [...document.querySelectorAll('[data-group-block]')] as HTMLElement[];
    expect(blocks.map((b) => b.getAttribute('data-group-block'))).toEqual(['/home/me/meeta', '/home/me/sky', '/home/me/old', '/home/me/term']);
    expect(blocks[0].parentElement).toHaveClass('gap-3');
    for (const b of blocks) {
      expect(b).toHaveClass('rounded-xl', 'border');
      expect(b.querySelectorAll('[data-group]')).toHaveLength(1);
      expect(b.querySelector('[data-group]')).toHaveClass('bg-field');
    }
    // A closed group's card holds only its header.
    expect(blocks[2].querySelectorAll('[data-row]')).toHaveLength(0);
    expect(within(blocks[0]).getAllByRole('listitem').length).toBeGreaterThan(1);
  });

  it('groups by git project, as the list: worktrees and subfolders join it with a chip (none in the flat list)', async () => {
    const root = '/home/me/meetaone-v4';
    const sib = '/home/me/meetaone-v4-investigacao-recebidas';
    const user = userEvent.setup();
    render(
      <Harness
        connected={[
          sv({ sessionId: 'wt', cwd: `${root}/.claude/worktrees/google-chat`, projectRoot: root, worktreeRoot: `${root}/.claude/worktrees/google-chat`, state: 'busy', lastEvent: msg(1) }),
          sv({ sessionId: 'main', cwd: root, projectRoot: root, state: 'busy', lastEvent: msg(2) }),
        ]}
        others={[{ pid: 5, cwd: sib, projectRoot: root, worktreeRoot: sib, kind: 'interactive', sessionId: 'sib', name: 'sib', status: 'busy' }]}
      />,
    );
    expect([...document.querySelectorAll('[data-group-block]')].map((b) => b.getAttribute('data-group-block'))).toEqual([root]);
    expect(document.querySelector(`[data-group="${root}"]`)).toHaveAttribute('title', root);
    expect(row('wt').querySelector('[data-place]')).toHaveTextContent('google-chat');
    expect(row('other:sib').querySelector('[data-place]')).toHaveTextContent('investigacao-recebidas');
    expect(row('main').querySelector('[data-place]')).toBeNull();
    expect(row('wt').querySelector('[data-open]')?.getAttribute('aria-label')).toMatch(/^wt, google-chat, /);
    expect(row('wt').querySelector('[data-open]')).toHaveAttribute('title', `${root}/.claude/worktrees/google-chat`);
    expect(row('main').querySelector('[data-open]')).not.toHaveAttribute('title');
    await user.click(screen.getByRole('checkbox', { name: 'Group by project' }));
    expect(document.querySelector('[data-place]')).toBeNull();
  });

  it('flat list when "Group by project" is off', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('checkbox', { name: 'Group by project' }));
    expect(document.querySelector('[data-group]')).toBeNull();
    expect([...document.querySelectorAll('[data-row]')].map((e) => e.getAttribute('data-row'))).toEqual(['ask', 'run', 'done', 'gone', 'other:nc-bg', 'other:nc-term']);
  });

  it('rows: state, summary, chips, time, unread; waiting rows are highlighted with Reply', async () => {
    const user = userEvent.setup();
    const onReply = vi.fn();
    const onOpen = vi.fn();
    render(<Harness onReply={onReply} onOpen={onOpen} />);
    const ask = row('ask');
    expect(ask).toHaveClass('bg-banner-bg');
    expect(within(ask).getByRole('button', { name: 'prs 550, Waiting for you, Shall I check it too?, 5 min' })).toBeInTheDocument();
    expect(ask.querySelector('[data-chip="kind"]')).toHaveTextContent('background');
    expect(ask.querySelector('[data-chip="ctx"]')).toHaveTextContent('38%');
    await user.click(within(ask).getByRole('button', { name: 'Reply to prs 550' }));
    expect(onReply).toHaveBeenCalledWith('ask');
    expect(onOpen).not.toHaveBeenCalled();

    const run = row('run');
    expect(run).not.toHaveClass('bg-banner-bg');
    expect(within(run).getAllByText('Working 12 min').length).toBeGreaterThan(0);
    expect(run.querySelector('[data-chip="agents"]')).toHaveTextContent('agents 2');
    expect(run.querySelector('[data-chip="kind"]')).toHaveTextContent('terminal');
    expect(within(run).queryByRole('button', { name: /Reply/ })).toBeNull();

    expect(within(row('done')).getByRole('button', { name: 'tabela, Stopped, msg 32, 32 min, 2 unread' })).toBeInTheDocument();
    await user.click(within(row('done')).getByRole('button', { name: /^tabela/ }));
    expect(onOpen).toHaveBeenCalledWith('done');
  });

  it('an ended session is "Ended" with no kind chip, and opens its conversation', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    render(<Harness onOpen={onOpen} />);
    await user.click(document.querySelector('[data-group="/home/me/old"]') as HTMLElement);
    const gone = row('gone');
    expect(within(gone).getByRole('button', { name: /^old one, Ended/ })).toBeInTheDocument();
    expect(gone.querySelector('[data-chip]')).toBeNull();
    await user.click(within(gone).getByRole('button', { name: /^old one/ }));
    expect(onOpen).toHaveBeenCalledWith('gone');
  });

  it('a terminal session not connected opens a note with the /cc hint, no Connect', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(document.querySelector('[data-group="/home/me/term"]') as HTMLElement);
    const btn = within(row('other:nc-term')).getByRole('button', { name: /^term one/ });
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await user.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    const note = screen.getByTestId('other-note');
    expect(note).toHaveTextContent("type /cc in the session's terminal");
    expect(within(note).queryByTestId('connect')).toBeNull();
  });

  it('a background session not connected: Connect types /cc, then says so; errors are shown', async () => {
    const user = userEvent.setup();
    let fail: unknown = null;
    const onConnect = vi.fn(async () => {
      if (fail) throw fail;
    });
    const { unmount } = render(<Harness onConnect={onConnect} />);
    await user.click(within(row('other:nc-bg')).getByRole('button', { name: /^free bg/ }));
    const note = screen.getByTestId('other-note');
    expect(within(note).getByTestId('attach-command')).toHaveTextContent('claude attach bbbbbbbb');
    await user.click(within(note).getByTestId('connect'));
    expect(onConnect).toHaveBeenCalledWith('bbbbbbbb');
    expect(await within(note).findByRole('status')).toHaveTextContent('/cc typed');
    expect(within(note).getByTestId('connect')).toBeDisabled();
    unmount();

    fail = Object.assign(new Error('409'), { status: 409 });
    const { unmount: unmount2 } = render(<Harness onConnect={onConnect} />);
    await user.click(within(row('other:nc-bg')).getByRole('button', { name: /^free bg/ }));
    await user.click(screen.getByTestId('connect'));
    expect(await screen.findByRole('alert')).toHaveTextContent('busy or waiting on a dialog');
    unmount2();

    fail = Object.assign(new Error('409'), { status: 409, code: 'terminal-open' });
    render(<Harness onConnect={onConnect} />);
    await user.click(within(row('other:nc-bg')).getByRole('button', { name: /^free bg/ }));
    await user.click(screen.getByTestId('connect'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This session is open in terminal mode in the app: type /cc there.');
  });

  it('a background session stopped at "Needs input" (no process): waiting, Resume restarts it, then Connect', async () => {
    const user = userEvent.setup();
    const parked = { cwd: '/home/me/meeta', kind: 'background' as const, bgId: 'cccccccc', sessionId: 'nc-parked', name: 'Teste', status: 'idle' as const, state: 'blocked' as const, stopped: true as const };
    const onResume = vi.fn(async () => {});
    const { rerender } = render(<Harness others={[parked]} onConnect={vi.fn()} onResume={onResume} />);
    expect(row('other:nc-parked')).toHaveAttribute('data-state', 'waiting');
    // On the row itself: its own summary and Resume, where Reply sits for a connected session.
    expect(within(row('other:nc-parked')).getByRole('button', { name: /^Teste, Waiting for you, Stopped in Claude Code: resume it to answer here/ })).toBeInTheDocument();
    await user.click(within(row('other:nc-parked')).getByRole('button', { name: 'Resume Teste' }));
    expect(onResume).toHaveBeenCalledWith('cccccccc');
    // Resume opens the note: what happened, then Connect there.
    const note = screen.getByTestId('other-note');
    expect(await within(note).findByRole('status')).toHaveTextContent('Resumed');
    expect(within(note).getByTestId('resume')).toBeDisabled();
    expect(within(row('other:nc-parked')).getByRole('button', { name: 'Resume Teste' })).toBeDisabled();
    expect(within(note).queryByTestId('connect')).toBeNull();
    // Claude Code lists it running again (idle, still "Needs input"): the same row offers Connect, enabled.
    const { stopped: _s, ...rest } = parked;
    rerender(<Harness others={[{ ...rest, pid: 9 }]} onConnect={vi.fn()} onResume={onResume} />);
    expect(row('other:nc-parked')).toHaveAttribute('data-state', 'waiting');
    expect(screen.getByTestId('connect')).toBeEnabled();
    expect(screen.queryByTestId('resume')).toBeNull();
    expect(within(row('other:nc-parked')).queryByRole('button', { name: 'Resume Teste' })).toBeNull();
  });

  it('Resume shows an error and can be tried again; no Resume without a short id', async () => {
    const user = userEvent.setup();
    const parked = { cwd: '/home/me/meeta', kind: 'background' as const, bgId: 'cccccccc', sessionId: 'nc-parked', name: 'Teste', status: 'idle' as const, state: 'blocked' as const, stopped: true as const };
    const onResume = vi.fn(async () => {
      throw Object.assign(new Error('502'), { status: 502 });
    });
    const { unmount } = render(<Harness others={[parked]} onResume={onResume} />);
    await user.click(within(row('other:nc-parked')).getByRole('button', { name: /^Teste/ }));
    expect(screen.getByTestId('other-note')).toHaveTextContent('no process runs');
    await user.click(screen.getByTestId('resume'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not resume');
    expect(screen.getByTestId('resume')).toBeEnabled();
    unmount();
    const { bgId: _b, ...noId } = parked;
    render(<Harness others={[noId]} onResume={onResume} />);
    expect(row('other:nc-parked')).toHaveAttribute('data-state', 'stopped');
    expect(row('other:nc-parked')).not.toHaveClass('bg-banner-bg');
    await user.click(within(row('other:nc-parked')).getByRole('button', { name: /^Teste/ }));
    expect(screen.queryByTestId('resume')).toBeNull();
    expect(screen.getByTestId('other-note')).toHaveTextContent('claude agents');
  });

  it('an ended session stopped at "Needs input" waits, with Reply; busy over blocked is Working', async () => {
    const onReply = vi.fn();
    const user = userEvent.setup();
    render(
      <Harness
        connected={[
          sv({ sessionId: 'parked', name: 'Teste', cwd: '/home/me/m', state: 'disconnected', needsInput: true, lastEvent: msg(30, 'Which one?') }),
          sv({ sessionId: 'shell', name: 'gold excel 4', cwd: '/home/me/m', state: 'idle', liveBusy: true, lastEvent: msg(2) }),
        ]}
        others={[]}
        onReply={onReply}
      />,
    );
    expect(row('parked')).toHaveAttribute('data-state', 'waiting');
    expect(within(row('parked')).getByRole('button', { name: /^Teste, Waiting for you, Which one\?/ })).toBeInTheDocument();
    await user.click(within(row('parked')).getByRole('button', { name: 'Reply to Teste' }));
    expect(onReply).toHaveBeenCalledWith('parked');
    expect(row('shell')).toHaveAttribute('data-state', 'working');
    expect(within(row('shell')).getByRole('button', { name: /^gold excel 4, Working,/ })).toBeInTheDocument();
  });

  it('no Connect while the background session is busy or on a dialog', async () => {
    const user = userEvent.setup();
    render(<Harness others={[{ ...others[0], status: 'busy' }]} onConnect={vi.fn()} />);
    await user.click(within(row('other:nc-bg')).getByRole('button', { name: /^free bg/ }));
    expect(screen.queryByTestId('connect')).toBeNull();
    expect(screen.getByTestId('other-note')).toHaveTextContent('Connect works when the session is idle');
  });

  it('Esc and the X close; Esc inside a field or with a dialog open does not', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <>
        <input aria-label="field" />
        <Harness onClose={onClose} />
      </>,
    );
    screen.getByLabelText('field').focus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement).blur();
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    document.body.append(dialog);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    dialog.remove();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Close the overview' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('redraws the times every 30 s', () => {
    vi.useFakeTimers();
    try {
      let now = NOW;
      render(<Harness now={() => now} />);
      expect(within(row('run')).getAllByText('Working 12 min').length).toBeGreaterThan(0);
      now += 60_000;
      act(() => vi.advanceTimersByTime(30_000));
      expect(within(row('run')).getAllByText('Working 13 min').length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
