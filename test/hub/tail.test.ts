import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TranscriptReader } from '../../src/hub/transcript/reader.js';
import { readTranscriptTail } from '../../src/hub/transcript/tail.js';
import { tmpDir } from '../helpers/tmp.js';

const T0 = Date.parse('2026-01-01T00:00:00Z');
let n = 0;
const ts = (min: number) => new Date(T0 + min * 60_000).toISOString();
const assistant = (min: number, content: unknown[], model = 'claude-opus-5-5') =>
  JSON.stringify({ type: 'assistant', uuid: `a${++n}`, timestamp: ts(min), message: { role: 'assistant', model, content } });
const text = (t: string) => ({ type: 'text', text: t });
const tool = (id: string, cmd = 'ls') => ({ type: 'tool_use', id, name: 'Bash', input: { command: cmd } });
const result = (min: number, id: string, out: string) =>
  JSON.stringify({ type: 'user', uuid: `r${++n}`, timestamp: ts(min), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: out }] } });
const prompt = (min: number, t: string) => JSON.stringify({ type: 'user', uuid: `u${++n}`, timestamp: ts(min), message: { role: 'user', content: t } });
const pad = (k: number) => 'x'.repeat(k);

function write(lines: string[], trailing = '\n'): string {
  const f = path.join(tmpDir('acc-tail-'), 't.jsonl');
  fs.writeFileSync(f, lines.join('\n') + trailing);
  return f;
}

async function full(f: string) {
  const r = new TranscriptReader(f);
  await r.readNew();
  return { last: r.all().at(-1), model: r.model() };
}

async function expectSame(f: string, first: number) {
  const t = await readTranscriptTail(f, undefined, first);
  const want = await full(f);
  expect(t.last).toEqual(want.last);
  expect(t.model).toBe(want.model);
  return t;
}

describe('readTranscriptTail', () => {
  it('reads only the end of a long transcript and gives the same last event and model as a full read', async () => {
    const lines: string[] = [];
    // A prompt every 40 min: the tail covers the 30 min before each of its prompts (see the queued prompt test).
    for (let i = 0; i < 200; i++) lines.push(prompt(i * 40, `q${i} ${pad(200)}`), assistant(i * 40 + 1, [text(`a${i} ${pad(200)}`)]));
    const f = write(lines);
    const t = await expectSame(f, 4096);
    expect(t.bytes).toBe(4096);
    expect(t.last?.kind).toBe('assistant');
  });

  it('grows the tail when it holds no usable entry (one huge tool result at the end)', async () => {
    const f = write([prompt(0, 'go'), assistant(0, [text('ok')]), assistant(1, [tool('t1')]), result(2, 't1', pad(50_000))]);
    const t = await expectSame(f, 1024);
    expect(t.bytes).toBeGreaterThan(50_000);
    expect(t.last?.kind).toBe('actions');
  });

  it('a group of actions opened before the tail keeps the id and items a full read gives', async () => {
    const lines = [prompt(0, 'go'), assistant(0, [text('working')])];
    for (let i = 0; i < 60; i++) lines.push(assistant(1, [tool(`t${i}`, `cmd ${pad(100)}`)]), result(1, `t${i}`, pad(100)));
    const f = write(lines);
    const t = await expectSame(f, 2048);
    expect(t.last?.kind).toBe('actions');
    expect((t.last as { items: unknown[] }).items).toHaveLength(60);
  });

  it('an entry whose tool call joins an earlier group keeps its event ids', async () => {
    // [tool_use, text] in one entry: the call joins the open group, so the text alone is created (no #n suffix).
    const lines = [prompt(0, 'go'), assistant(0, [text('start')]), assistant(0, [tool('t0')])];
    for (let i = 0; i < 30; i++) lines.push(result(0, 't0', pad(300)));
    lines.push(assistant(1, [tool('t1'), text('done')]));
    const f = write(lines);
    const t = await expectSame(f, 600);
    expect(t.last?.id).not.toContain('#');
  });

  it('takes the model of a /model command at the end, and grows to find a model', async () => {
    const cmd = JSON.stringify({ type: 'user', uuid: 'm1', timestamp: ts(5), message: { role: 'user', content: '<local-command-stdout>Set model to `claude-sonnet-5-5` and saved</local-command-stdout>' } });
    await expectSame(write([assistant(0, [text('hi')]), cmd, assistant(6, [text('x')], '<synthetic>')]), 200);
    await expectSame(write([assistant(0, [text(`hi ${pad(5000)}`)]), prompt(1, 'p'), assistant(2, [text('x')], '<synthetic>')]), 300);
  });

  it('covers the 30 minutes before a typed prompt (an older Claude Code wrote queued prompts twice)', async () => {
    const queued = JSON.stringify({
      type: 'attachment', uuid: 'q1', timestamp: ts(0),
      attachment: { type: 'queued_command', commandMode: 'prompt', humanTurn: true, prompt: 'again' },
    });
    // The second copy of the queued prompt is dropped by a full read; a tail that starts after the queued
    // attachment would show it as the last event.
    const f = write([queued, assistant(1, [text(`a ${pad(4000)}`)]), prompt(2, 'again')]);
    const size = fs.statSync(f).size;
    const t = await expectSame(f, size - queued.length);
    expect(t.last?.kind).toBe('assistant');
    expect(t.bytes).toBe(size);
  });

  it('leaves out a last line with no newline yet, like the reader', async () => {
    const f = write([prompt(0, 'go'), assistant(0, [text('done')]), assistant(1, [text('half')]).slice(0, 40)], '');
    const t = await expectSame(f, 64);
    expect(t.last?.kind).toBe('assistant');
  });

  it('a missing file gives nothing', async () => {
    expect(await readTranscriptTail(path.join(tmpDir('acc-tail-'), 'none.jsonl'))).toEqual({ bytes: 0 });
  });
});
