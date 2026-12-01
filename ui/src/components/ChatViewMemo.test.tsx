import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChatEvent, SessionView } from '@shared/types';
import { LangProvider } from '../i18n';
import { ChatView } from './ChatView';

// Spec 2026-12-01-perf-long-chat: the bubbles are memoized; an update elsewhere does not render them again.

const renders = vi.hoisted(() => new Map<string, number>());
vi.mock('./MessageBubble', async (importOriginal) => {
  const real = await importOriginal<typeof import('./MessageBubble')>();
  return {
    ...real,
    AssistantBubble: (props: { text: string }) => {
      renders.set(props.text, (renders.get(props.text) ?? 0) + 1);
      return real.AssistantBubble(props);
    },
  };
});

const session = (over: Partial<SessionView> = {}): SessionView => ({ sessionId: 'm1', name: 'memo', cwd: '/m', state: 'idle', pendingAppMessageIds: [], ...over });
const ts = (i: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString();
const events: ChatEvent[] = Array.from({ length: 20 }, (_, i) => ({ kind: 'assistant', id: `e${i}`, ts: ts(i), text: `reply ${i}` }));

// New callbacks on every render, as App passes them.
const view = (s: SessionView, evs: ChatEvent[]) => (
  <LangProvider lang="en">
    <ChatView session={s} events={evs} pending={[]} loading={false} onSend={async () => {}} onRetry={() => {}} onAnswer={async () => {}} onRelease={async () => {}} onBack={() => {}} />
  </LangProvider>
);

describe('memoized bubbles', () => {
  it('an unrelated update (another session, the state) does not render the bubbles again', () => {
    renders.clear();
    const { rerender } = render(view(session(), events));
    expect(renders.get('reply 0')).toBe(1);
    rerender(view(session(), events)); // App rendered again: new callbacks, same events
    rerender(view(session({ state: 'busy' }), events));
    expect(renders.get('reply 0')).toBe(1);
    expect(renders.get('reply 19')).toBe(1);
  });

  it('a new event renders only its own bubble', () => {
    renders.clear();
    const { rerender } = render(view(session(), events));
    rerender(view(session(), [...events, { kind: 'assistant', id: 'e20', ts: ts(20), text: 'reply 20' }]));
    expect(renders.get('reply 0')).toBe(1);
    expect(renders.get('reply 20')).toBe(1);
  });

  it('a changed event (same id, new object) is rendered again', () => {
    renders.clear();
    const { rerender } = render(view(session(), events));
    const changed = events.map((e) => (e.id === 'e3' ? { ...e, text: 'reply 3 edited' } : e));
    rerender(view(session(), changed));
    expect(renders.get('reply 3 edited')).toBe(1);
    expect(renders.get('reply 2')).toBe(1);
  });
});
