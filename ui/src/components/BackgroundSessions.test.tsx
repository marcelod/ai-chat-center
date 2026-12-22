import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';
import { Composer, isSlashCommand } from './Composer';

// Spec 2026-11-24-background-sessions: resume from the app, slash commands in background sessions.

const session = (over: Partial<SessionView> = {}): SessionView => ({
  sessionId: 's1',
  name: 'billing-api',
  cwd: '/home/me/billing-api',
  state: 'idle',
  pendingAppMessageIds: [],
  ...over,
});
const err = (status: number) => Object.assign(new Error(String(status)), { status });

function chat(s: SessionView, props: { onResume?: () => Promise<void>; onCommand?: (t: string) => Promise<string | void>; onSend?: (t: string) => Promise<void> } = {}) {
  const onSend = props.onSend ?? vi.fn(async () => {});
  render(
    <LangProvider lang="en">
      <ChatView session={s} events={[]} pending={[]} loading={false} onSend={onSend} onBack={() => {}} onResume={props.onResume} onCommand={props.onCommand} />
    </LangProvider>,
  );
  return { onSend };
}

describe('isSlashCommand', () => {
  it('matches the hub rule: a command name, one line; a path is text', () => {
    for (const ok of ['/compact', '/rename new name', '/ai-chat-center:cc off']) expect(isSlashCommand(ok)).toBe(true);
    for (const no of ['/home/me/file.ts', 'compact', '/', '/compact\nmore', `/${'a'.repeat(200)}`]) expect(isSlashCommand(no)).toBe(false);
  });
});

describe('resume panel', () => {
  it('only for an ended session, and calls onResume', async () => {
    const onResume = vi.fn(async () => {});
    chat(session({ state: 'disconnected' }), { onResume });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Resume in the background' }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('not for a connected session', () => {
    chat(session(), { onResume: vi.fn(async () => {}) });
    expect(screen.queryByTestId('resume-panel')).toBeNull();
  });

  it('shows Resuming… while the hub resumes, and the hub error after', () => {
    const { unmount } = render(
      <LangProvider lang="en">
        <ChatView session={session({ state: 'disconnected', resuming: true })} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={async () => {}} />
      </LangProvider>,
    );
    expect(screen.getByRole('button', { name: 'Resuming…' })).toBeDisabled();
    unmount();
    chat(session({ state: 'disconnected', resumeError: 'Workspace not trusted.' }), { onResume: async () => {} });
    expect(screen.getByRole('alert').textContent).toContain('Workspace not trusted.');
  });

  it('a 409 says the session still runs in a terminal', async () => {
    chat(session({ state: 'disconnected' }), { onResume: async () => Promise.reject(err(409)) });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Resume in the background' }));
    expect((await screen.findByRole('alert')).textContent).toContain('still open in a terminal');
  });
});

describe('a Resume Claude Code refused because of the home folder', () => {
  const raw = 'Workspace not trusted. The home directory is trusted one session at a time — start this from an interactive terminal there, or from a project directory.';
  const refused = (over: Partial<SessionView> = {}) => session({ cwd: '/home/me', state: 'disconnected', resumeError: raw, resumeErrorCode: 'home-folder', ...over });

  it('a session in the home folder with no refusal still offers Resume in the background (Claude Code decides)', () => {
    chat(session({ cwd: '/home/me', state: 'disconnected' }), { onResume: async () => {} });
    expect(screen.getByRole('button', { name: 'Resume in the background' })).toBeTruthy();
  });

  it('the panel explains it in place of the raw message, with claude --resume <id> to copy and no Resume button', async () => {
    const user = userEvent.setup();
    // After setup, which puts its own clipboard in place.
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    chat(refused(), { onResume: async () => {} });
    const panel = screen.getByTestId('resume-panel');
    expect(panel.textContent).not.toContain('Workspace not trusted');
    expect(panel.textContent).toContain('Claude Code refused to resume this session in the background');
    expect(within(panel).getByTestId('resume-command').textContent).toContain('claude --resume s1');
    expect(within(panel).queryByRole('button', { name: 'Resume in the background' })).toBeNull();
    await user.click(within(panel).getByRole('button', { name: 'Copy claude --resume s1' }));
    expect(writeText).toHaveBeenCalledWith('claude --resume s1');
  });

  it('in that state the conversation menu offers no Resume in the background; otherwise it does', async () => {
    const menu = (s: SessionView) =>
      render(
        <LangProvider lang="en">
          <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={vi.fn(async () => {})} onRemove={vi.fn(async () => {})} />
        </LangProvider>,
      );
    const user = userEvent.setup();
    const other = menu(session({ cwd: '/home/me', state: 'disconnected' }));
    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    expect(screen.getByRole('menuitem', { name: 'Resume in the background' })).toBeTruthy();
    other.unmount();
    menu(refused());
    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    expect(screen.getByRole('menuitem', { name: /Remove/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Resume in the background' })).toBeNull();
  });

  it('another failure still shows the message and the Resume button', () => {
    chat(session({ state: 'disconnected', resumeError: 'Workspace not trusted.' }), { onResume: async () => {} });
    expect(screen.getByRole('alert').textContent).toContain('Workspace not trusted.');
    expect(screen.getByRole('button', { name: 'Resume in the background' })).toBeTruthy();
  });
});

describe('a Resume that continued in a copy', () => {
  const COPY = '12d07505-0000-4000-8000-000000000002';
  const names: Record<string, string> = { [COPY]: 'SKY Coletor Nice', s1: 'billing-api' };
  function linked(s: SessionView, onOpenSession = vi.fn(), onResume: () => Promise<void> = async () => {}) {
    render(
      <LangProvider lang="en">
        <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onResume={onResume} onOpenSession={onOpenSession} nameOf={(sid) => names[sid]} />
      </LangProvider>,
    );
    return onOpenSession;
  }

  it('the old conversation says where it continued, instead of Session ended and Resume', async () => {
    const open = linked(session({ state: 'disconnected', continuedAs: COPY }));
    expect(screen.queryByTestId('resume-panel')).toBeNull();
    expect(screen.getByTestId('continued-panel').textContent).toContain('It goes on in “SKY Coletor Nice”');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open' }));
    expect(open).toHaveBeenCalledWith(COPY);
  });

  it('the old conversation does not say to type /cc again: its status and hint point to the copy', () => {
    linked(session({ state: 'disconnected', continuedAs: COPY }));
    const label = screen.getByText('continued in another conversation');
    // On a phone the long label is cut (whole in the title), so the header keeps room for the name.
    expect(label.className).toContain('truncate');
    expect(label.closest('[data-state]')?.getAttribute('title')).toBe('continued in another conversation');
    expect(label.closest('[data-state]')?.className).toContain('max-w-[30%]');
    expect(screen.getByText('This conversation goes on in “SKY Coletor Nice”: write there.')).toBeTruthy();
    expect(screen.queryByText(/Type \/cc in its terminal/)).toBeNull();
  });

  it('the copy points back to the earlier conversation', async () => {
    const open = linked(session({ sessionId: COPY, name: 'SKY Coletor Nice', continuedFrom: 's1' }));
    expect(screen.getByTestId('continued-from').textContent).toContain('Continues “billing-api”');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open the earlier conversation' }));
    expect(open).toHaveBeenCalledWith('s1');
  });

  it('a copy no longer listed: back to the Resume panel', () => {
    linked(session({ state: 'disconnected', continuedAs: 'aaaaaaaa-0000-4000-8000-000000000009' }));
    expect(screen.queryByTestId('continued-panel')).toBeNull();
    expect(screen.getByTestId('resume-panel')).toBeTruthy();
  });

  it('a Resume refused because a copy runs says so', async () => {
    linked(session({ state: 'disconnected' }), vi.fn(), async () => Promise.reject(Object.assign(err(409), { code: 'copy-running' })));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Resume in the background' }));
    expect((await screen.findByRole('alert')).textContent).toContain('started a copy of this conversation, and it still runs in Claude Code');
  });
});

describe('background session header', () => {
  it('shows claude attach <id> and the background permission hint', () => {
    chat(session({ bgId: '5e1b5e9b', state: 'waiting', waitingKind: 'permission' }));
    expect(screen.getByTestId('attach-command').textContent).toContain('claude attach 5e1b5e9b');
    expect(screen.getByText(/answer in a terminal with claude attach 5e1b5e9b/)).toBeTruthy();
  });

  it('nothing of it for an interactive session', () => {
    chat(session());
    expect(screen.queryByTestId('attach-command')).toBeNull();
  });
});

describe('open in a terminal (backlog 2026-11-25)', () => {
  const errCode = (status: number, code: string) => Object.assign(new Error(String(status)), { status, code });
  function chatT(s: SessionView, onOpenTerminal: () => Promise<void>, answersFromApp = false) {
    render(
      <LangProvider lang="en">
        <ChatView session={s} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onOpenTerminal={onOpenTerminal} answersFromApp={answersFromApp} />
      </LangProvider>,
    );
  }
  const openMenu = () => userEvent.setup().click(screen.getByRole('button', { name: 'Conversation actions' }));

  it('the ⋮ menu offers it for a connected background session, and says when it opened', async () => {
    const onOpenTerminal = vi.fn(async () => {});
    chatT(session({ bgId: '5e1b5e9b' }), onOpenTerminal);
    await openMenu();
    await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Open in a terminal' }));
    expect(onOpenTerminal).toHaveBeenCalledTimes(1);
    expect((await screen.findByTestId('terminal-outcome')).textContent).toContain('Terminal opened');
  });

  it('not for an interactive session nor a disconnected one', async () => {
    const { unmount } = render(
      <LangProvider lang="en">
        <ChatView session={session()} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onOpenTerminal={async () => {}} onRename={async () => {}} />
      </LangProvider>,
    );
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Open in a terminal' })).toBeNull();
    unmount();
    render(
      <LangProvider lang="en">
        <ChatView session={session({ bgId: '5e1b5e9b', state: 'disconnected' })} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onOpenTerminal={async () => {}} onRename={async () => {}} />
      </LangProvider>,
    );
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Open in a terminal' })).toBeNull();
  });

  it('shows the hub refusal: no terminal (with the command to run), not background, other failure', async () => {
    const cases: [Error, RegExp][] = [
      [errCode(502, 'no-terminal'), /No terminal program found\. Run in a terminal: claude attach 5e1b5e9b/],
      [errCode(409, 'not-background'), /no longer runs in the background/],
      [errCode(409, 'folder-missing'), /folder of this session no longer exists/],
      [errCode(503, 'claude-missing'), /can't find the claude command/],
      [errCode(502, 'spawn-failed'), /Could not open a terminal\. Run in a terminal: claude attach 5e1b5e9b/],
    ];
    for (const [e, text] of cases) {
      const { unmount } = render(
        <LangProvider lang="en">
          <ChatView session={session({ bgId: '5e1b5e9b' })} events={[]} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} onOpenTerminal={() => Promise.reject(e)} />
        </LangProvider>,
      );
      await openMenu();
      await userEvent.setup().click(screen.getByRole('menuitem', { name: 'Open in a terminal' }));
      expect((await screen.findByRole('alert')).textContent).toMatch(text);
      unmount();
    }
  });

  it('a question waiting in the terminal dialog, answers off: says so, with the button and claude attach', async () => {
    const onOpenTerminal = vi.fn(async () => {});
    chatT(session({ bgId: '5e1b5e9b', state: 'waiting', waitingKind: 'question' }), onOpenTerminal);
    const banner = screen.getByTestId('waiting-banner');
    expect(banner.textContent).toContain('Question waiting for an answer');
    expect(banner.textContent).toContain('/ai-chat-center:cc answers on');
    expect(within(banner).getByTestId('attach-command').textContent).toContain('claude attach 5e1b5e9b');
    await userEvent.setup().click(within(banner).getByRole('button', { name: 'Open in a terminal' }));
    expect(onOpenTerminal).toHaveBeenCalledTimes(1);
  });

  it('answers on but the question went to the terminal: no hint to turn them on', () => {
    chatT(session({ bgId: '5e1b5e9b', state: 'waiting', waitingKind: 'question' }), async () => {}, true);
    const banner = screen.getByTestId('waiting-banner');
    expect(banner.textContent).toContain('Question waiting for an answer');
    expect(banner.textContent).not.toContain('answers on');
  });

  it('a question routed to the app keeps its own banner, without the terminal button', () => {
    chatT(
      session({ bgId: '5e1b5e9b', state: 'waiting', waitingKind: 'question', pendingQuestion: { toolUseId: 'tu1', createdAt: '2026-11-25T00:00:00.000Z', questions: [{ question: 'Q?', options: [{ label: 'A' }] }] } }),
      async () => {},
      true,
    );
    const banner = screen.getByTestId('waiting-banner');
    expect(banner.textContent).toContain('answer below');
    expect(within(banner).queryByRole('button', { name: 'Open in a terminal' })).toBeNull();
  });

  it('an interactive session with a terminal question: answer in the terminal, no button', () => {
    chatT(session({ state: 'waiting', waitingKind: 'question' }), async () => {});
    const banner = screen.getByTestId('waiting-banner');
    expect(banner.textContent).toContain("Answer it in the session's terminal.");
    expect(within(banner).queryByRole('button', { name: 'Open in a terminal' })).toBeNull();
  });

  it('a permission wait of a background session also offers the button', () => {
    chatT(session({ bgId: '5e1b5e9b', state: 'waiting', waitingKind: 'permission' }), async () => {});
    expect(within(screen.getByTestId('waiting-banner')).getByRole('button', { name: 'Open in a terminal' })).toBeTruthy();
  });
});

describe('slash commands in the composer', () => {
  it('background session: /compact goes to onCommand, not onSend, and says it was sent', async () => {
    const onCommand = vi.fn(async () => {});
    const { onSend } = chat(session({ bgId: '5e1b5e9b' }), { onCommand });
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), '/compact{Enter}');
    expect(onCommand).toHaveBeenCalledWith('/compact');
    expect(onSend).not.toHaveBeenCalled();
    expect((await screen.findByText(/Command \/compact sent/)).textContent).toContain('/compact');
    // ...and the conversation follows it until it ends (useCommandProgress).
    expect(screen.getByTestId('command-progress').textContent).toContain('/compact is running');
  });

  describe('a command Claude Code rejects as unknown', () => {
    const typedAt = '2026-12-22T14:34:40.000Z';
    const run = async (line: string, rejectedCommand: SessionView['rejectedCommand']) => {
      chat(session({ bgId: '5e1b5e9b', rejectedCommand }), { onCommand: async () => typedAt });
      await userEvent.setup().type(screen.getByRole('textbox'), `${line}{Enter}`);
      return (await screen.findByTestId('command-progress')).textContent;
    };

    it('says it does not exist, with the suggestion, and drops the "sent" line', async () => {
      const said = await run('/effor low', { cmd: '/effor', suggestion: '/effort', at: '2026-12-22T14:34:42.822Z' });
      expect(said).toBe('The command /effor does not exist. Did you mean /effort?');
      expect(screen.queryByText(/Command \/effor low sent/)).toBeNull();
    });

    it('without a suggestion', async () => {
      expect(await run('/zzz', { cmd: '/zzz', at: '2026-12-22T14:34:42.822Z' })).toBe('The command /zzz does not exist.');
    });

    it('a valid command after an older rejection is followed as usual', async () => {
      expect(await run('/effort low', { cmd: '/effor', suggestion: '/effort', at: '2026-12-22T14:34:30.000Z' })).toContain('/effort is running');
      expect(screen.getByText(/Command \/effort low sent/)).toBeTruthy();
    });

    it('nor does an older rejection of the same command count (it exists now)', async () => {
      expect(await run('/my-skill', { cmd: '/my-skill', at: '2026-12-22T14:34:30.000Z' })).toContain('/my-skill is running');
    });
  });

  it('background session: plain text and paths still go to onSend', async () => {
    const onCommand = vi.fn(async () => {});
    const { onSend } = chat(session({ bgId: '5e1b5e9b' }), { onCommand });
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), '/home/me/a.ts{Enter}');
    expect(onSend).toHaveBeenCalledWith('/home/me/a.ts');
    expect(onCommand).not.toHaveBeenCalled();
  });

  it('busy (409) and Windows (501): the text comes back with the reason', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn(async () => Promise.reject(err(409)));
    render(
      <LangProvider lang="en">
        <Composer sessionId="b1" name="x" disabled={false} onSend={async () => {}} onCommand={onCommand} />
      </LangProvider>,
    );
    await user.type(screen.getByRole('textbox'), '/compact{Enter}');
    expect((await screen.findByRole('alert')).textContent).toContain('busy');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('/compact');
    onCommand.mockImplementation(async () => Promise.reject(err(501)));
    await user.type(screen.getByRole('textbox'), '{Enter}');
    expect((await screen.findByRole('alert')).textContent).toContain('Windows');
  });

  it('a terminal open in the app (409 terminal-open): says so instead of busy, and the text comes back', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn(async () => Promise.reject(Object.assign(err(409), { code: 'terminal-open' })));
    render(
      <LangProvider lang="en">
        <Composer sessionId="b2" name="x" disabled={false} onSend={async () => {}} onCommand={onCommand} />
      </LangProvider>,
    );
    await user.type(screen.getByRole('textbox'), '/compact{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This session is open in terminal mode: type the command there.');
    expect(alert.textContent).not.toContain('busy');
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('/compact');
  });

  it('interactive session: asks before sending a command as text', async () => {
    const { onSend } = chat(session());
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), '/compact{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('would arrive as text');
    await user.click(screen.getByRole('button', { name: 'Send as text' }));
    expect(onSend).toHaveBeenCalledWith('/compact');
  });

  it('interactive session: Cancel keeps the text and sends nothing', async () => {
    const { onSend } = chat(session());
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox'), '/compact{Enter}');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('/compact');
  });
});
