import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatEvent, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView, PAGE, SEARCH_DEBOUNCE_MS, WINDOW } from './ChatView';

// Spec 2026-12-01-perf-long-chat: a long conversation renders only its last events.

const session: SessionView = { sessionId: 'l1', name: 'long', cwd: '/l', state: 'idle', pendingAppMessageIds: [] };
const ts = (i: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString();
const many = (n: number, text: (i: number) => string = (i) => `message number ${i}`): ChatEvent[] =>
  Array.from({ length: n }, (_, i) => ({ kind: 'assistant', id: `e${i}`, ts: ts(i), text: text(i) }));

const view = (events: ChatEvent[], initialSearch?: string) => (
  <LangProvider lang="en">
    <ChatView initialSearch={initialSearch} session={session} events={events} pending={[]} loading={false} onSend={async () => {}} onBack={() => {}} />
  </LangProvider>
);
const bubbles = () => document.querySelectorAll('[data-bubble]').length;

afterEach(() => {
  vi.useRealTimers();
});

describe('a long conversation', () => {
  it(`renders only the last ${WINDOW} events, with "Load earlier" for the rest`, () => {
    render(view(many(450)));
    expect(bubbles()).toBe(WINDOW);
    expect(screen.getByText('message number 449')).toBeTruthy();
    expect(screen.queryByText('message number 249')).toBeNull();
    expect(screen.getByText('message number 250')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Load earlier messages (250 hidden)' })).toBeTruthy();
  });

  it('a short conversation has no "Load earlier"', () => {
    render(view(many(WINDOW)));
    expect(bubbles()).toBe(WINDOW);
    expect(screen.queryByTestId('load-earlier')).toBeNull();
  });

  it('"Load earlier" adds a page at a time and keeps the messages in view where they were', () => {
    render(view(many(450)));
    const log = screen.getByRole('log');
    // jsdom has no layout: each bubble is 100 px high.
    Object.defineProperty(log, 'scrollHeight', { configurable: true, get: () => log.querySelectorAll('[data-bubble]').length * 100 });
    Object.defineProperty(log, 'scrollTop', { configurable: true, writable: true, value: 30 });
    fireEvent.click(screen.getByRole('button', { name: 'Load earlier messages (250 hidden)' }));
    expect(bubbles()).toBe(WINDOW + PAGE);
    expect(screen.getByText('message number 50')).toBeTruthy();
    // The 200 bubbles added above push the view down by their height: the same message stays on screen.
    expect(log.scrollTop).toBe(PAGE * 100 + 30);
    fireEvent.click(screen.getByRole('button', { name: 'Load earlier messages (50 hidden)' }));
    expect(bubbles()).toBe(450);
    expect(screen.queryByTestId('load-earlier')).toBeNull();
  });

  it('a new message keeps the window on the newest events', () => {
    const events = many(450);
    const { rerender } = render(view(events));
    rerender(view([...events, { kind: 'assistant', id: 'new', ts: ts(999), text: 'the newest one' }]));
    expect(bubbles()).toBe(WINDOW);
    expect(screen.getByText('the newest one')).toBeTruthy();
  });
});

describe('search in a long conversation', () => {
  it('finds a message far back: renders the part around it, with "Load later" and "Go to the latest" below', async () => {
    const onSend = vi.fn(async () => {});
    render(
      <LangProvider lang="en">
        <ChatView initialSearch="needle" session={session} events={many(450, (i) => (i === 5 ? 'the old needle' : `message number ${i}`))} pending={[]} loading={false} onSend={onSend} onBack={() => {}} />
      </LangProvider>,
    );
    expect(screen.getByText('1 of 1')).toBeTruthy();
    expect(screen.getByText('the old needle')).toBeTruthy();
    expect(bubbles()).toBe(WINDOW); // events 5 to 204, not the whole conversation
    expect(screen.queryByText('message number 449')).toBeNull();
    expect(screen.getByRole('button', { name: 'Load earlier messages (5 hidden)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Load later messages (245 hidden)' }));
    expect(bubbles()).toBe(WINDOW + PAGE);
    fireEvent.click(screen.getByRole('button', { name: 'Go to the latest' }));
    expect(bubbles()).toBe(WINDOW);
    expect(screen.getByText('message number 449')).toBeTruthy();
    expect(screen.queryByTestId('load-later')).toBeNull();
  });

  it('sending a message while an old part is shown goes back to the latest', async () => {
    const onSend = vi.fn(async () => {});
    render(
      <LangProvider lang="en">
        <ChatView initialSearch="needle" session={session} events={many(450, (i) => (i === 5 ? 'the old needle' : `message number ${i}`))} pending={[]} loading={false} onSend={onSend} onBack={() => {}} />
      </LangProvider>,
    );
    expect(screen.getByTestId('load-later')).toBeTruthy();
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: /message/i }), 'hello{Enter}');
    expect(onSend).toHaveBeenCalledWith('hello');
    expect(screen.queryByTestId('load-later')).toBeNull();
    expect(screen.getByText('message number 449')).toBeTruthy();
  });

  it('↑ from the oldest rendered occurrence renders the earlier one; the counter says there are more', async () => {
    const events = many(450, (i) => (i === 150 || i === 440 ? `needle ${i}` : `message number ${i}`));
    render(view(events, 'needle'));
    expect(screen.getByText('1 of 1+')).toBeTruthy();
    expect(screen.queryByText('needle 150')).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('needle 150')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy(); // close enough: rendered from it to the end
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('2 of 2')).toBeTruthy(); // no more before it: wraps around
  });

  it('↑ and ↓ between occurrences far apart move the rendered part', async () => {
    const events = many(450, (i) => (i === 5 || i === 440 ? `needle ${i}` : `message number ${i}`));
    render(view(events, 'needle'));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('needle 5')).toBeTruthy();
    expect(screen.queryByText('needle 440')).toBeNull();
    expect(bubbles()).toBe(WINDOW);
    expect(screen.getByText('1 of 1+')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('needle 440')).toBeTruthy();
    expect(screen.queryByText('needle 5')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('needle 5')).toBeTruthy(); // wraps around to the oldest
  });

  it('waits for a pause in typing before searching', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(view(many(10, (i) => (i === 3 ? 'a needle here' : `message number ${i}`))));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime, delay: null });
    await user.click(screen.getByRole('button', { name: 'Search in this conversation' }));
    await user.type(screen.getByRole('searchbox'), 'needle');
    expect(screen.queryByText('1 of 1')).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS + 50);
    });
    expect(screen.getByText('1 of 1')).toBeTruthy();
  });
});
