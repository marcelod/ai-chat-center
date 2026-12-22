// Reading the screen of a side question. The screens are Claude Code 2.1.355's, captured live and anonymized.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isShownAnswer, panelAnswer, readSideScreen, showsQuestion } from '../../src/hub/sideScreen.js';
import { cleanSideQuestion, MAX_SIDE_QUESTION, sideQuestionOf } from '../../src/shared/sideQuestions.js';

const DIR = path.join(__dirname, '../fixtures/claude-code/2.1.355/side-question');
const rows = (n: string) => fs.readFileSync(path.join(DIR, `${n}.txt`), 'utf8').split('\n');
const read = (n: string, solid = n) => readSideScreen({ rows: rows(n), solid: rows(solid) });
const Q = 'A short answer sentence, then a table with 3 rows about lighthouses, a python code block of 12 lines and a list of 20 items.';
const hook = (n: string) => JSON.parse(fs.readFileSync(path.join(DIR, `${n}.json`), 'utf8')).last_assistant_message as string;

describe('readSideScreen', () => {
  it('a free prompt: empty, with a grey placeholder, while Claude works, and beside a panel without the keys', () => {
    expect(read('chat-placeholder', 'chat-placeholder.solid')).toEqual({ at: 'prompt', text: '', panel: null });
    expect(read('chat-working')).toEqual({ at: 'prompt', text: '', panel: null });
    expect(read('chat-closed')).toEqual({ at: 'prompt', text: '', panel: null });
    expect(read('overlay-closed')).toEqual({ at: 'prompt', text: '', panel: null });
    expect(read('chat-unfocused')).toMatchObject({ at: 'prompt', text: '', panel: { kind: 'chat', focused: false } });
  });
  it('unsent text in the prompt', () => {
    expect(read('chat-input-text')).toMatchObject({ at: 'prompt', text: 'unsent words' });
    expect(read('chat-typed')).toMatchObject({ at: 'prompt', text: `/btw ${Q}` });
  });
  it('a permission dialog, also one that waits for the text in the prompt to go', () => {
    expect(read('chat-dialog').at).toBe('dialog');
    expect(read('chat-held')).toMatchObject({ at: 'dialog', text: '/btw waiting' });
  });
  it('the side chat: answering, then done', () => {
    expect(read('chat-answering', 'chat-answering.solid').panel).toMatchObject({ kind: 'chat', focused: true, answering: true, typed: false });
    const p = read('chat-answered', 'chat-answered.solid').panel!;
    expect(p).toMatchObject({ kind: 'chat', focused: true, answering: false, typed: false });
    expect(p.body).toContain('class Lighthouse:');
    expect(p.body).not.toMatch(/22 more|ctrl\+x|Forfarshire/);
  });
  it('the side chat of a session with no conversation yet, with its close button above', () => {
    const p = read('chat-first', 'chat-first.solid').panel!;
    expect(panelAnswer(p, 'Reply with only the word fig').trim()).toBe('● fig');
  });
  it('text typed in the side chat itself', () => {
    const r = rows('chat-answered').map((x) => x.replace('│ ❯ Ask a side question ⏎', '│ ❯ and then ⏎'));
    expect(readSideScreen({ rows: r, solid: r }).panel?.typed).toBe(true);
    const grey = r.map((x) => x.replace('and then', '        '));
    expect(readSideScreen({ rows: r, solid: grey }).panel?.typed).toBe(false);
  });
  it('the overlay: answering, then done; it stands in place of the prompt', () => {
    expect(read('overlay-answering')).toMatchObject({ at: 'other', panel: { kind: 'overlay', focused: true, answering: true } });
    const s = read('overlay-answered');
    expect(s).toMatchObject({ at: 'other', panel: { kind: 'overlay', answering: false } });
    expect(panelAnswer(s.panel!, Q).trim()).toMatch(/^Lighthouses guide ships/);
  });
  it('the overlay lists the earlier questions; only the last one counts', () => {
    const p = read('overlay-history').panel!;
    expect(p).toMatchObject({ kind: 'overlay', answering: false, body: 'Diga em duas frases o que é um farol' });
    expect(p.answer).toMatch(/^Um farol é uma torre[^]*visibilidade\.$/);
    expect(showsQuestion(p, 'Diga em duas frases o que é um farol')).toBe(true);
    expect(showsQuestion(p, 'Count from 1 to 60, one per line')).toBe(false);
    expect(showsQuestion({ ...p, body: 'Diga em duas…' }, 'Diga em duas frases')).toBe(true);
  });
  it('a permission waiting behind the overlay is not part of the answer', () => {
    const p = read('overlay-request').panel!;
    expect(p.answer).toMatch(/^1\n2\n[^]*\n28$/);
    const all = Array.from({ length: 150 }, (_, i) => i + 1).join('\n');
    expect(isShownAnswer(panelAnswer(p, 'Count from 1 to 150, one per line'), all)).toBe(true);
    const r = [...rows('overlay-answering')];
    r.splice(r.findIndex((x) => x.includes('Answering…')) + 1, 0, '', '  A request is waiting for your answer. It shows once this panel closes.');
    expect(readSideScreen({ rows: r, solid: r }).panel?.answering).toBe(true);
  });
  it('a long answer of which the overlay has room for a few short lines only', () => {
    const r = [...rows('overlay-request')];
    const from = r.findIndex((x) => x.trim() === '9');
    r.splice(from, r.findIndex((x) => /^\s*28\b/.test(x)) - from + 1);
    const p = readSideScreen({ rows: r, solid: r }).panel!;
    expect(p).toMatchObject({ cut: true, answer: '1\n2\n3\n4\n5\n6\n7\n8' });
    const all = Array.from({ length: 150 }, (_, i) => i + 1).join('\n');
    expect(isShownAnswer(p.answer!, all, p.cut)).toBe(true);
    expect(isShownAnswer(p.answer!, 'run the tests', p.cut)).toBe(false);
    // An answer shown whole is not the start of something else.
    expect(read('overlay-history').panel!.cut).toBe(false);
    expect(isShownAnswer('Yes', 'yes, run the tests')).toBe(false);
  });
  it('a side chat with several threads, left without the keys: its placeholder is not typed text', () => {
    const s = read('chat-threads');
    expect(s).toMatchObject({ at: 'prompt', text: '', panel: { kind: 'chat', focused: false, typed: false, answering: false } });
    const p = s.panel!;
    expect(p.body).toMatch(/^Count from 1/);
    // The row with the threads' names stays out of the answer.
    expect(showsQuestion(p, 'Count from 1 to 150, one per line')).toBe(true);
    expect(panelAnswer(p, 'Count from 1 to 150, one per line')).toMatch(/^\s*● 1\n2\n3\n/);
    expect(showsQuestion(p, 'Reply only ok')).toBe(false);
  });
  it('the hint after a bare /btw is not text of the prompt', () => {
    const box = (t: string) => ['─'.repeat(40), `❯ ${t}`, '─'.repeat(40), '  ⏸ manual mode on'];
    const at = (t: string) => readSideScreen({ rows: box(t), solid: box(t) }).text;
    expect(at('/btw  [question]')).toBe('/btw');
    expect(at('/btw why [question]')).toBe('/btw why [question]');
  });
  it('nothing it knows: not at the prompt', () => {
    for (const r of [[], ['', 'Welcome'], ['─'.repeat(100), '! ls', '─'.repeat(100)]]) expect(readSideScreen({ rows: r, solid: r })).toMatchObject({ at: 'other', panel: null });
  });
});

describe('isShownAnswer', () => {
  const answer = fs.readFileSync(path.join(DIR, 'chat-answer.md'), 'utf8');
  const shown = panelAnswer(read('chat-answered').panel!, Q);
  it('the hook\'s Markdown is the answer the panel draws, wrapped and cut', () => {
    expect(isShownAnswer(shown, answer)).toBe(true);
  });
  it('a suggestion, a recap or another answer is not', () => {
    for (const other of [hook('hook-suggestion'), hook('hook-recap'), hook('hook-btw'), 'Lighthouses.']) expect(isShownAnswer(shown, other)).toBe(false);
    expect(isShownAnswer('● Yes.', hook('hook-suggestion'))).toBe(false);
  });
  it('short answers', () => {
    expect(isShownAnswer('● SIDEONE cat', hook('hook-btw'))).toBe(true);
    expect(isShownAnswer('● OK', 'OK')).toBe(true);
    expect(isShownAnswer('● 👍', '👍')).toBe(true);
    expect(isShownAnswer('● OK', 'ok, run the tests again and push')).toBe(false);
    expect(isShownAnswer('', 'OK')).toBe(false);
  });
});

describe('the question', () => {
  it('is one plain line: line breaks and control characters cannot run anything', () => {
    expect(cleanSideQuestion('one\r\n/exit\n\x1b[200~two\x03\x15 \u2028three\u202e')).toBe('one /exit [200~two three');
    expect(cleanSideQuestion('cor é 👩‍💻 ok')).toBe('cor é 👩‍💻 ok');
    expect(cleanSideQuestion('a\ud800b')).toBe('a b');
  });
  it('empty, not text or too long', () => {
    for (const v of ['', ' \n\x00', undefined, 5, {}, 'x'.repeat(MAX_SIDE_QUESTION + 1)]) expect(cleanSideQuestion(v)).toBeNull();
    expect(cleanSideQuestion('x'.repeat(MAX_SIDE_QUESTION))).toHaveLength(MAX_SIDE_QUESTION);
  });
  it('recognizes a typed /btw', () => {
    expect(sideQuestionOf('/btw what is\nthis?')).toBe('what is\nthis?');
    expect(sideQuestionOf(' /BTW ')).toBe('');
    for (const t of ['/btwx a', 'a /btw b', '/bt', '']) expect(sideQuestionOf(t)).toBeNull();
  });
});
