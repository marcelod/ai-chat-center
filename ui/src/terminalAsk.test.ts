import { describe, expect, it } from 'vitest';
import type { ChatEvent } from '@shared/types';
import { asksForTerminal, lastReplyAsksForTerminal } from './terminalAsk';

describe('asksForTerminal', () => {
  it.each([
    'Run this in your terminal: `npm login`',
    'Please answer in the terminal, an app message does not count as approval.',
    'You can approve it in the terminal.',
    'Type the code from the terminal window.',
    'Open a terminal and run `gh auth login`.',
    'Run it on the terminal, then tell me.',
    'Responda no terminal: uma mensagem do app não vale como aprovação.',
    'Rode isto no seu terminal: `npm login`',
    'Confirme pelo terminal.',
    'Execute num terminal e me avise.',
    'Abra um terminal e rode `gh auth login`.',
    'Digite a senha na janela do terminal.',
    'RESPONDA NO TERMINAL',
  ])('detects: %s', (text) => {
    expect(asksForTerminal(text)).toBe(true);
  });

  it.each([
    '',
    'All tests pass.',
    'There is no terminal attached to this session.',
    'The hub found no terminal emulator, so it fell back to the screen.',
    'Terminal mode now opens faster.',
    'I added a terminal theme.',
    'O modo terminal abre mais rápido.',
    'The terminalScreen parser reads the footer.',
    'The fix is in the terminal mode code.',
    'Pick it in the Terminal theme.',
    'The footer shows on the terminal screen.',
    'It renders in the terminal pane.',
    'No terminal was found on this machine.',
    'No terminal emulator is installed.',
  ])('ignores: %s', (text) => {
    expect(asksForTerminal(text)).toBe(false);
  });
});

const ts = '2026-12-04T10:00:00.000Z';
const user = (id: string): ChatEvent => ({ kind: 'user', id, ts, text: 'ok', origin: 'app' });
const reply = (id: string, text: string): ChatEvent => ({ kind: 'assistant', id, ts, text });

describe('lastReplyAsksForTerminal', () => {
  it("reads Claude's last reply", () => {
    expect(lastReplyAsksForTerminal([user('u1'), reply('a1', 'Run this in your terminal: `npm login`')])).toBe(true);
    expect(lastReplyAsksForTerminal([user('u1'), reply('a1', 'Run this in your terminal'), reply('a2', 'Done.')])).toBe(false);
  });

  it('skips tool actions, notices and recaps after the reply', () => {
    const events: ChatEvent[] = [
      reply('a1', 'Responda no terminal.'),
      { kind: 'actions', id: 'x1', ts, items: [] },
      { kind: 'notice', id: 'n1', ts, code: 'connected' },
      { kind: 'recap', id: 'r1', ts, text: 'Recap' },
    ];
    expect(lastReplyAsksForTerminal(events)).toBe(true);
  });

  it('a later message from the user clears it', () => {
    expect(lastReplyAsksForTerminal([reply('a1', 'Answer in the terminal.'), user('u2')])).toBe(false);
  });

  it('is false with no reply', () => {
    expect(lastReplyAsksForTerminal([])).toBe(false);
    expect(lastReplyAsksForTerminal([user('u1')])).toBe(false);
  });
});
