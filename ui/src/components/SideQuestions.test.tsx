import { beforeEach, afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { SessionView } from '@shared/types';
import type { SideQuestion } from '@shared/sideQuestions';
import { ApiError } from '../api';
import { LangProvider } from '../i18n';
import { loadDraft } from '../drafts';
import { resetSideQuestions, type SideApi } from '../useSideQuestions';
import { ChatView } from './ChatView';
import { answerStart } from './SideQuestions';
import type { PanelApi } from './SidePanel';

const entry = (n: number, over: Partial<SideQuestion> = {}): SideQuestion => ({ id: `q${n}`, at: `2026-01-01T10:0${n}:00Z`, question: `question ${n}`, answer: `answer **${n}**`, status: 'answered', ...over });

/** A hub with the side questions of one session. */
function hub(initial: SideQuestion[] = []) {
  const h: { items: SideQuestion[]; refuse: string | null; asked: string[]; api: { [K in keyof SideApi]: Mock<SideApi[K]> }; summary: () => SessionView['sideQuestions'] } = {
    items: initial,
    refuse: null,
    asked: [],
    api: {
      list: vi.fn(async () => [...h.items]),
      ask: vi.fn(async (question: string) => {
        h.asked.push(question);
        if (h.refuse) throw new ApiError(409, h.refuse);
        const q = entry(9, { question, answer: undefined, status: 'asking' });
        h.items = [q, ...h.items];
        return q;
      }),
      remove: vi.fn(async (id: string) => void (h.items = h.items.filter((q) => q.id !== id))),
      removeAll: vi.fn(async () => void (h.items = [])),
    },
    summary: () => (h.items.length ? { n: h.items.length, rev: `${h.items[0].id}:${h.items[0].status}` } : undefined),
  };
  return h;
}
type Hub = ReturnType<typeof hub>;
const panel: PanelApi = { file: async () => new Blob() };
const onSend = vi.fn(async () => {});
const onCommand = vi.fn(async () => {});
const chat = (h: Hub, over: Partial<SessionView> = {}, props: Partial<Parameters<typeof ChatView>[0]> = {}) => {
  const session: SessionView = { sessionId: 's1', name: 'demo', cwd: '/x', state: 'idle', bgId: '5e1b5e9b', pendingAppMessageIds: [], ...over, ...(h.summary() ? { sideQuestions: h.summary() } : {}) } as SessionView;
  return (
    <LangProvider lang="en">
      <ChatView key={session.sessionId} session={session} events={[]} pending={[]} loading={false} onSend={onSend} onCommand={onCommand} onBack={() => {}} panel={panel} sides={h.api} {...props} />
    </LangProvider>
  );
};
const field = () => screen.getByRole('textbox', { name: /demo/ }) as HTMLTextAreaElement;
const type = (text: string) => {
  fireEvent.change(field(), { target: { value: text } });
  fireEvent.keyDown(field(), { key: 'Enter' });
};
const card = () => screen.findByTestId('side-card');

beforeEach(() => {
  resetSideQuestions();
  sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('the card', () => {
  it('shows the question, Thinking…, then the answer as Markdown; nothing is sent to the conversation', async () => {
    const h = hub();
    const view = render(chat(h, { state: 'busy' }));
    type('/btw which colour?');
    expect(within(await card()).getByText('which colour?')).toBeTruthy();
    expect(within(await card()).getByText('Thinking…')).toBeTruthy();
    expect(field().value).toBe('');
    await waitFor(() => expect(h.api.list).toHaveBeenCalled());
    h.items = [{ ...h.items[0], status: 'answered', answer: 'It is **blue**.' }];
    view.rerender(chat(h, { state: 'busy' }));
    expect((await screen.findByText('blue')).tagName).toBe('STRONG');
    expect(h.asked).toEqual(['which colour?']);
    expect(onSend).not.toHaveBeenCalled();
    expect(onCommand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close the side question' }));
    expect(screen.queryByTestId('side-card')).toBeNull();
  });
  it('is still there after another conversation was open, with the answer that came meanwhile', async () => {
    const h = hub();
    const view = render(chat(h));
    type('/btw q?');
    await waitFor(() => expect(h.api.list).toHaveBeenCalled());
    view.rerender(chat(hub(), { sessionId: 's2' }));
    expect(screen.queryByTestId('side-card')).toBeNull();
    h.items = [{ ...h.items[0], status: 'answered', answer: 'late answer' }];
    view.rerender(chat(h));
    expect(await screen.findByText('late answer')).toBeTruthy();
  });
  it('Take to the conversation adds to what is typed and sends nothing', async () => {
    const h = hub();
    const view = render(chat(h));
    type('/btw q?');
    await waitFor(() => expect(h.api.list).toHaveBeenCalled());
    h.items = [{ ...h.items[0], status: 'answered', answer: 'A **b**' }];
    view.rerender(chat(h));
    fireEvent.change(field(), { target: { value: 'half a thought' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Take to the conversation' }));
    expect(field().value).toBe('half a thought\n\nSide question: q?\n\nAnswer:\n\nA **b**');
    expect(onSend).not.toHaveBeenCalled();
    view.rerender(chat(h));
    expect(field().value.match(/Side question/g)).toHaveLength(1);
  });
  it.each([['timeout', /took too long/], ['interrupted', /interrupted/], ['not-received', /reload-plugins/]] as const)('not answered (%s): says why', async (reason, text) => {
    const h = hub();
    const view = render(chat(h));
    type('/btw q?');
    await waitFor(() => expect(h.api.list).toHaveBeenCalled());
    h.items = [{ ...h.items[0], status: 'failed', reason }];
    view.rerender(chat(h));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });
});

describe('a refusal keeps the question in the field and says why', () => {
  it.each([['waiting', /waiting for your answer/], ['not-background', /only in background sessions/], ['windows', /Windows/], ['terminal-open', /app's terminal/], ['input-not-empty', /unsent text/], ['something-new', /could not be asked/]])('%s', async (code, text) => {
    const h = hub();
    h.refuse = code;
    render(chat(h, code === 'not-background' ? { bgId: undefined } : {}));
    type('/btw why is this?');
    expect((await screen.findByTestId('side-refused')).textContent).toMatch(text);
    expect(field().value).toBe('/btw why is this?');
    expect(screen.queryByTestId('side-card')).toBeNull();
    expect(onSend).not.toHaveBeenCalled();
  });
  it('longer than a command line, or over several lines, it is still a side question', async () => {
    const h = hub();
    render(chat(h, { bgId: undefined }));
    type(`/btw ${'word '.repeat(60)}\nend`);
    await waitFor(() => expect(h.asked).toHaveLength(1));
    expect(onSend).not.toHaveBeenCalled();
  });
  it('the refusal of a question asked before leaving the conversation becomes its draft', async () => {
    const h = hub();
    let fail: (e: unknown) => void = () => {};
    h.api.ask.mockImplementationOnce(() => new Promise((_, no) => (fail = no)));
    const view = render(chat(h));
    type('/btw q?');
    view.rerender(chat(hub(), { sessionId: 's2' }));
    fail(new ApiError(409, 'waiting'));
    await waitFor(() => expect(loadDraft('s1')).toBe('/btw q?'));
  });
});

describe('the list', () => {
  it('/btw alone opens it, empty: what it is and how to ask; no header entry without questions', async () => {
    render(chat(hub()));
    expect(screen.queryByTestId('side-open')).toBeNull();
    type('/btw');
    expect(await screen.findByText(/without entering the conversation/)).toBeTruthy();
    expect(screen.getByText(/type \/btw and your question/)).toBeTruthy();
    expect(field().value).toBe('');
  });
  it('the command menu offers it', () => {
    render(chat(hub()));
    fireEvent.change(field(), { target: { value: '/bt' } });
    expect(screen.getByRole('option').textContent).toContain('Side question: does not enter the conversation');
  });
  it('header entry with the count, newest first, one opened whole, one deleted', async () => {
    const h = hub([entry(3, { answer: '# Title\n\nthe **start**' }), entry(2, { status: 'failed', answer: undefined, reason: 'timeout' }), entry(1)]);
    render(chat(h));
    const open = screen.getByRole('button', { name: 'Side questions (3)' });
    expect(open.textContent).toBe('3');
    fireEvent.click(open);
    const items = await screen.findAllByTestId('side-item');
    expect(items.map((i) => within(i).getByText(/^question/).textContent)).toEqual(['question 3', 'question 2', 'question 1']);
    expect(items[0].textContent).toContain('Title the start');
    expect(items[1].textContent).toContain('took too long');
    fireEvent.click(within(items[0]).getByText('question 3'));
    expect((await screen.findByRole('heading', { name: 'Title' })).tagName).toBe('H1');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getAllByTestId('side-item')).toHaveLength(2));
    expect(h.api.remove).toHaveBeenCalledWith('q3');
  });
  it('Delete all asks first', async () => {
    const h = hub([entry(2), entry(1)]);
    render(chat(h));
    fireEvent.click(screen.getByTestId('side-open'));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete all' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(h.api.removeAll).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete all' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete all' }));
    expect(await screen.findByText(/without entering the conversation/)).toBeTruthy();
    expect(h.items).toEqual([]);
  });
  it('a failed delete says so', async () => {
    const h = hub([entry(1)]);
    h.api.remove.mockRejectedValueOnce(new ApiError(500));
    render(chat(h));
    fireEvent.click(screen.getByTestId('side-open'));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/Couldn't delete/)).toBeTruthy();
    expect(screen.getAllByTestId('side-item')).toHaveLength(1);
  });
  it('opens on an ended session, where there is no field to take an answer to', async () => {
    render(chat(hub([entry(1)]), { state: 'disconnected', bgId: undefined }));
    fireEvent.click(screen.getByTestId('side-open'));
    expect(await screen.findByTestId('side-item')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take to the conversation' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });
  it('takes an answer to the conversation', async () => {
    render(chat(hub([entry(1)])));
    fireEvent.click(screen.getByTestId('side-open'));
    fireEvent.click(await screen.findByRole('button', { name: 'Take to the conversation' }));
    expect(field().value).toContain('Side question: question 1');
  });
});

it('answerStart is plain text', () => {
  expect(answerStart('## Hi\n\n- a [link](http://x)\n```py\ncode()\n```\n| a | b |\n|---|---|\n1. `x`')).toBe('Hi a link code() a b x');
});
