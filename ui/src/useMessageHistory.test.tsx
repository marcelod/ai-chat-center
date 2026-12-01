import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent } from '@shared/types';
import { LangProvider } from './i18n';
import { Composer } from './components/Composer';
import { ChatView } from './components/ChatView';
import { loadDraft } from './drafts';
import { sentHistory } from './useMessageHistory';

// Spec 2026-12-01-composer-history: ↑ and ↓ in the message field walk the messages sent in the conversation.

const user = (id: string, text: string, extra: Partial<Extract<ChatEvent, { kind: 'user' }>> = {}): ChatEvent => ({
  kind: 'user', id, ts: '2026-12-01T10:00:00Z', text, origin: 'terminal', ...extra,
});

describe('sentHistory', () => {
  it('takes the user messages from the terminal and the app, then the queued ones, oldest first', () => {
    const events: ChatEvent[] = [
      user('1', 'first'),
      { kind: 'assistant', id: '2', ts: '', text: 'reply' },
      user('3', 'from the app', { origin: 'app', appMessageId: 'm1' }),
      { kind: 'agent', id: '4', ts: '', from: 'helper', text: 'agent text' },
      { kind: 'actions', id: '5', ts: '', items: [] },
    ];
    expect(sentHistory(events, [{ text: 'queued' }])).toEqual(['first', 'from the app', 'queued']);
  });

  it('leaves out shell commands and empty texts, strips attachments and counts consecutive repeats once', () => {
    const events: ChatEvent[] = [
      user('1', 'ls', { shell: true }),
      user('2', 'again'),
      user('3', 'again'),
      user('4', '', { attachments: ['a.png'] }),
      user('5', 'other'),
      user('6', 'again'),
    ];
    expect(sentHistory(events, [{ text: 'look\n[Attachment: /tmp/x/0123456789abcdef-a.png]' }, { text: '[Attachment: /tmp/b.png]' }])).toEqual([
      'again',
      'other',
      'again',
      'look',
    ]);
  });
});

let n = 0;
const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;
function mount(history: string[], opts: { id?: string; onCommand?: (t: string) => Promise<void>; onSend?: (t: string) => Promise<void> } = {}) {
  const id = opts.id ?? `h${++n}`;
  const ui = (h: string[], sid = id) => (
    <LangProvider lang="en">
      <Composer key={sid} sessionId={sid} name="x" disabled={false} onSend={opts.onSend ?? (async () => {})} onCommand={opts.onCommand} history={h} />
    </LangProvider>
  );
  const r = render(ui(history));
  return { id, rerender: (h: string[], sid?: string) => r.rerender(ui(h, sid)) };
}
const type = (value: string, caret = value.length) => {
  fireEvent.change(box(), { target: { value } });
  box().setSelectionRange(caret, caret);
};
const caret = (start: number, end = start) => box().setSelectionRange(start, end);
const up = (init: object = {}) => fireEvent.keyDown(box(), { key: 'ArrowUp', ...init });
const down = (init: object = {}) => fireEvent.keyDown(box(), { key: 'ArrowDown', ...init });

afterEach(() => vi.restoreAllMocks());

describe('Composer history (↑ / ↓)', () => {
  it('↑ recalls the last message, ↑ again the one before, with the caret at the end', () => {
    mount(['one', 'two', 'three']);
    up();
    expect(box().value).toBe('three');
    expect(box().selectionStart).toBe(5);
    up();
    expect(box().value).toBe('two');
    up();
    up(); // past the oldest: stays
    expect(box().value).toBe('one');
  });

  it('↓ walks forward back to the draft typed before ↑, which stays the conversation draft meanwhile', () => {
    const { id } = mount(['one', 'two']);
    type('half typed');
    up();
    up();
    expect(box().value).toBe('one');
    expect(loadDraft(id)).toBe('half typed');
    down();
    expect(box().value).toBe('two');
    down();
    expect(box().value).toBe('half typed');
    expect(box().selectionStart).toBe(10);
    down(); // nothing below the draft
    expect(box().value).toBe('half typed');
  });

  it('↓ back from history to an empty field', () => {
    mount(['one']);
    up();
    down();
    expect(box().value).toBe('');
  });

  it('↑ is ignored unless the caret is on the first line of a multi-line text', () => {
    mount(['old']);
    type('line 1\nline 2', 10);
    expect(up().valueOf()).toBe(true); // not prevented: the caret moves up as usual
    expect(box().value).toBe('line 1\nline 2');
    caret(3);
    up();
    expect(box().value).toBe('old');
  });

  it('↓ is ignored unless the caret is on the last line of a multi-line entry', () => {
    mount(['older', 'a\nb\nc']);
    type('draft');
    up();
    expect(box().value).toBe('a\nb\nc');
    caret(0); // the caret moved: on the first line now
    down();
    expect(box().value).toBe('a\nb\nc');
    up();
    expect(box().value).toBe('older');
    down();
    expect(box().value).toBe('a\nb\nc');
    down(); // caret at the end: walking on
    expect(box().value).toBe('draft');
  });

  it('a wrapped text needs the caret at its very start for ↑', () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 24 + 3 * 22);
    mount(['old']);
    type('a long paragraph that wraps over three lines', 12);
    up();
    expect(box().value).toBe('a long paragraph that wraps over three lines');
    caret(0);
    up();
    expect(box().value).toBe('old');
  });

  it('modifier keys and IME composition leave the arrows alone', () => {
    mount(['old']);
    up({ shiftKey: true });
    up({ altKey: true });
    up({ ctrlKey: true });
    up({ metaKey: true });
    up({ isComposing: true });
    expect(box().value).toBe('');
  });

  it('editing a recalled message makes it the draft; sending it starts the history over', async () => {
    const onSend = vi.fn(async () => {});
    mount(['one', 'two'], { onSend });
    up();
    type('two edited');
    up(); // from the edited text: the newest entry again, the edit put aside
    expect(box().value).toBe('two');
    down();
    expect(box().value).toBe('two edited');
    up();
    up();
    expect(box().value).toBe('one');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('one');
    expect(box().value).toBe('');
    up();
    expect(box().value).toBe('two'); // from the newest again
  });

  it('with the command list open, ↑ and ↓ move in the list', () => {
    mount(['hello'], { onCommand: async () => {} });
    type('/');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    down();
    expect(box().value).toBe('/');
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    up();
    expect(box().value).toBe('/');
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('another conversation has its own history and starts from its newest message', () => {
    const { rerender } = mount(['a1', 'a2']);
    up();
    up();
    expect(box().value).toBe('a1');
    rerender(['b1', 'b2'], `h${++n}`);
    expect(box().value).toBe('');
    up();
    expect(box().value).toBe('b2');
  });

  it('no history: ↑ does nothing', () => {
    mount([]);
    type('text', 0);
    up();
    expect(box().value).toBe('text');
  });
});

describe('ChatView history', () => {
  it('↑ in the conversation recalls what was typed in the terminal, sent from the app and still queued', () => {
    const events: ChatEvent[] = [
      user('u1', 'from the keyboard'),
      { kind: 'assistant', id: 'c1', ts: '2026-12-01T10:01:00Z', text: 'ok' },
      user('u2', 'from the phone', { origin: 'app', appMessageId: 'a2' }),
    ];
    render(
      <LangProvider lang="en">
        <ChatView
          session={{ sessionId: `cv${++n}`, name: 'api', cwd: '/x', state: 'idle', pendingAppMessageIds: [] }}
          events={events}
          pending={[{ id: 'a2', text: 'from the phone', ts: '' }, { id: 'a3', text: 'still queued', ts: '' }]}
          loading={false}
          onSend={async () => {}}
          onBack={() => {}}
        />
      </LangProvider>,
    );
    up();
    expect(box().value).toBe('still queued');
    up();
    expect(box().value).toBe('from the phone');
    up();
    expect(box().value).toBe('from the keyboard');
  });
});

describe('Composer history while a queued message is in edit', () => {
  it('↑ does not replace the text being edited', () => {
    render(
      <LangProvider lang="en">
        <Composer sessionId="hedit" name="x" disabled={false} onSend={async () => {}} history={['old']}
          edit={{ key: 'm1', text: 'editing this' }} onEditSend={async () => {}} onEditCancel={() => {}} />
      </LangProvider>,
    );
    caret(0);
    up();
    expect(box().value).toBe('editing this');
  });
});
