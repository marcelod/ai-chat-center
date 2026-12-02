import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LangProvider } from './i18n';
import { MarkdownText } from './components/Markdown';
import { printConversation } from './components/PrintConversation';
import { buildExport } from './exportConversation';
import { translate } from './i18n';
import type { ChatEvent, SessionView } from '@shared/types';

const html = (text: string) =>
  render(
    <LangProvider lang="en">
      <MarkdownText text={text} />
    </LangProvider>,
  ).container;

const items = (el: Element) => [...el.querySelectorAll('li')].map((li) => li.textContent?.trim());

describe('lists glued to the line above', () => {
  it('opens a numbered list starting at 5 right after a bold line', () => {
    const el = html('**Sobras dentro de "A fazer"**\n5. Revisão geral: a\n6. Revisão geral: b');
    expect(el.querySelector('p strong')?.textContent).toBe('Sobras dentro de "A fazer"');
    const ol = el.querySelector('ol');
    expect(ol?.getAttribute('start')).toBe('5');
    expect(items(el)).toEqual(['Revisão geral: a', 'Revisão geral: b']);
    expect(el.querySelector('li p')).toBeNull(); // a tight list, as typed
  });

  it('keeps the rest of the glued paragraph in the list', () => {
    const el = html('Next:\n5. a\nmore about a\n6. b');
    expect(el.querySelectorAll('ol')).toHaveLength(1);
    expect(items(el)).toEqual(['a\nmore about a', 'b']);
  });

  it('opens a numbered list glued to a paragraph, with N) markers too', () => {
    const el = html('Here is the plan:\n3) first\n4) second');
    expect(el.querySelector('p')?.textContent).toBe('Here is the plan:');
    expect(el.querySelector('ol')?.getAttribute('start')).toBe('3');
    expect(items(el)).toEqual(['first', 'second']);
  });

  it('keeps a dash list glued to a paragraph as a list', () => {
    const el = html('texto\n- a\n- b');
    expect(el.querySelector('p')?.textContent).toBe('texto');
    expect(items(el)).toEqual(['a', 'b']);
  });

  it('leaves "text\\n5. x" inside a fenced or indented code block as code', () => {
    const el = html('```\ntext\n5. x\n```\n\n~~~\nmore\n6. y\n~~~\n\npara\n\n    code\n    7. z');
    expect(el.querySelector('ol')).toBeNull();
    const codes = [...el.querySelectorAll('pre code')].map((c) => c.textContent);
    expect(codes).toEqual(['text\n5. x\n', 'more\n6. y\n', 'code\n7. z\n']);
  });

  it('does not open a line indented 4 columns (it would become code)', () => {
    const el = html('text\n    5. x');
    expect(el.querySelector('ol')).toBeNull();
    expect(el.querySelector('pre')).toBeNull();
  });

  it('keeps a setext heading', () => {
    const el = html('Title\n---\n\nbody');
    expect(el.querySelector('h2')?.textContent).toBe('Title');
    expect(el.querySelector('hr')).toBeNull();
  });

  it('keeps a thematic break after text', () => {
    const el = html('text\n\n***\n\nmore');
    expect(el.querySelector('hr')).not.toBeNull();
    expect(el.querySelector('ul')).toBeNull();
  });

  it('does not take an *emphasis* line for a list', () => {
    const el = html('text\n*really* important');
    expect(el.querySelector('ul')).toBeNull();
    expect(el.querySelector('p em')?.textContent).toBe('really');
  });

  it('leaves a table as it is', () => {
    const el = html('| a | b |\n|---|---|\n| 5. x | - y |');
    expect(el.querySelector('table')).not.toBeNull();
    expect(el.querySelector('ol, ul')).toBeNull();
    expect([...el.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['5. x', '- y']);
  });

  it('opens the list inside a blockquote and keeps it in the quote', () => {
    const el = html('> Steps:\n> 5. x\n> 6. y\n\nafter');
    const quote = el.querySelector('blockquote');
    expect(quote?.querySelector('p')?.textContent).toBe('Steps:');
    expect(quote?.querySelector('ol')?.getAttribute('start')).toBe('5');
    expect(items(quote!)).toEqual(['x', 'y']);
    expect(el.querySelector('blockquote + p')?.textContent).toBe('after');
  });

  it('does not split inline code that spans lines', () => {
    const el = html('see `a\n5. b` here');
    expect(el.querySelector('ol')).toBeNull();
    expect(el.querySelector('code')?.textContent).toBe('a 5. b');
  });

  it('leaves lists that already work alone', () => {
    const el = html('1. a\n2. b\n\n- c\n- d');
    expect(items(el)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('opens the list in the print view too', () => {
    const t = (k: string, v?: Record<string, string | number>) => translate('en', k, v);
    const session = { sessionId: 's1', name: 'x', cwd: '/x', state: 'idle', pendingAppMessageIds: [] } as SessionView;
    const events: ChatEvent[] = [
      { kind: 'assistant', id: 'a1', ts: new Date(2026, 11, 2, 9, 0).toISOString(), text: '**Próximos passos:**\n5. faz X\n6. faz Y' },
    ];
    let seen = '';
    printConversation(buildExport(session, events, t, new Date(2026, 11, 2, 10, 0)), 'x', t, () => {
      seen = (document.querySelector('.print-export')?.innerHTML ?? '').replace(/\n/g, '');
    });
    window.dispatchEvent(new Event('afterprint'));
    expect(seen).toContain('<ol start="5"><li>faz X</li><li>faz Y</li></ol>');
    expect(seen).toContain('<strong>Próximos passos:</strong>');
  });
});
