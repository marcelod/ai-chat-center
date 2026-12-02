import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ChatEvent } from '@shared/types';
import { LangProvider } from '../i18n';
import { UserBubble } from './MessageBubble';

type User = Extract<ChatEvent, { kind: 'user' }>;
const ev = (o: Partial<User> = {}): User => ({ kind: 'user', id: 'u1', ts: '2026-12-02T10:00:00Z', text: 'yes, go on', origin: 'terminal', ...o });

// Spec 2026-12-02-next-message-suggestion: a message taken from Claude Code's suggestion says so.
describe('UserBubble: taken from the suggestion', () => {
  it('shows "suggestion" next to the origin, with a title', () => {
    render(
      <LangProvider lang="pt-BR">
        <UserBubble event={ev({ fromSuggestion: true })} />
      </LangProvider>,
    );
    const mark = screen.getByTestId('from-suggestion');
    expect(mark.textContent).toContain('sugestão');
    expect(mark.getAttribute('title')).toMatch(/sugestão do Claude Code/);
  });
  it('an ordinary message has no mark and keeps "origin · time"', () => {
    const { container } = render(
      <LangProvider lang="en">
        <UserBubble event={ev()} />
      </LangProvider>,
    );
    expect(screen.queryByTestId('from-suggestion')).toBeNull();
    expect(container.textContent).toMatch(/terminal · \S/);
  });
});
