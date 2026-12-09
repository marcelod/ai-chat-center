import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { TranscriptReader } from '../../src/hub/transcript/reader.js';
import { findTailStart, readTranscriptTail } from '../../src/hub/transcript/tail.js';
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

  it('gives the prompt cache facts of the last reply (context, time, cache lifetime), like a full read', async () => {
    const withUsage = (min: number, usage: unknown) =>
      JSON.stringify({ type: 'assistant', uuid: `a${++n}`, timestamp: ts(min), message: { role: 'assistant', model: 'claude-opus-5-5', content: [text('a')], usage } });
    const lines: string[] = [];
    for (let i = 0; i < 100; i++) lines.push(prompt(i * 40, `q${i} ${pad(200)}`), withUsage(i * 40 + 1, { input_tokens: 2, cache_read_input_tokens: 150_000 + i, cache_creation_input_tokens: 10, cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 10 } }));
    const f = write(lines);
    const t = await readTranscriptTail(f, undefined, 4096);
    expect(t.bytes).toBe(4096);
    expect(t.cache).toEqual({ tokens: 150_111, lastActivityAt: ts(99 * 40 + 1), ttl: '1h' });
    const r = new TranscriptReader(f);
    await r.readNew();
    expect(r.cache()).toEqual(t.cache);
    expect((await readTranscriptTail(write([prompt(0, 'q'), assistant(1, [text('a')])]))).cache).toBeUndefined();
  });

  it('gives the latest custom-title found in the part read', async () => {
    const title = (t: string) => JSON.stringify({ type: 'custom-title', customTitle: t, sessionId: 's' });
    const f = write([title('old'), prompt(0, 'q'), assistant(1, [text('a')]), title('acc-janela')]);
    expect((await readTranscriptTail(f)).title).toBe('acc-janela');
    expect((await readTranscriptTail(write([prompt(0, 'q'), assistant(1, [text('a')])]))).title).toBeUndefined();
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

  it('a reader of the end: an app message whose first copy is before the tail is not shown again (30 min rule)', async () => {
    const block = (id: string, t: string) => `[AI Chat Center message id=${id}]\n${t}\n[/AI Chat Center message]`;
    const queuedApp = JSON.stringify({ type: 'attachment', uuid: `q${++n}`, timestamp: ts(0), attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: block('m1', 'hello') } });
    const f = write([queuedApp, assistant(1, [text(`a ${pad(4000)}`)]), prompt(2, block('m1', 'hello')), assistant(3, [text('done')])]);
    const size = fs.statSync(f).size;
    expect(await findTailStart(f, undefined, size - queuedApp.length)).toMatchObject({ start: 0 });
    const r = new TranscriptReader(f, undefined, { tail: size - queuedApp.length });
    await r.readNew();
    const whole = new TranscriptReader(f);
    await whole.readNew();
    expect(r.all()).toEqual(whole.all());
  });

  it("a subagent's hand-back named from a call before the tail makes it read more", async () => {
    const call = assistant(0, [{ type: 'tool_use', id: 'ag1', name: 'Agent', input: { description: 'Helper', prompt: 'do it' } }]);
    const named = result(1, 'ag1', 'agentId: abc123');
    const handback = JSON.stringify({ type: 'user', uuid: `h${++n}`, timestamp: ts(3), message: { role: 'user', content: 'Another Claude session sent a message:\n<agent-message from="abc123">\nThe report follows:\nall done\n</agent-message>' } });
    const f = write([call, named, assistant(2, [text(`ok ${pad(4000)}`)]), handback, assistant(4, [text('thanks')])]);
    const size = fs.statSync(f).size;
    const t = await expectSame(f, size - call.length - named.length - 10);
    expect(t.bytes).toBe(size);
  });
});

// Spec 2026-12-04 (hub start): a connected conversation is read from its end at hub start and whole when opened.
describe('TranscriptReader with a tail start', () => {
  const longChat = (turns: number) => {
    const lines: string[] = [];
    for (let i = 0; i < turns; i++) {
      lines.push(prompt(i * 40, `q${i} ${pad(300)}`), assistant(i * 40 + 1, [tool(`t${i}`, `cmd${i}`)]), result(i * 40 + 2, `t${i}`, pad(300)), assistant(i * 40 + 3, [text(`a${i} ${pad(300)}`)]));
    }
    return lines;
  };
  const fullRead = async (f: string) => {
    const r = new TranscriptReader(f);
    await r.readNew();
    return r;
  };

  it('reads only the end of a large transcript, with the same last event, model and version as a full read', async () => {
    const f = write(longChat(2000)); // about 3 MB
    const size = fs.statSync(f).size;
    expect(size).toBeGreaterThan(2_000_000);
    const r = new TranscriptReader(f, undefined, { tail: 64 * 1024 });
    const first = await r.readNew();
    const want = await fullRead(f);
    expect(r.headUnread()).toBe(true);
    expect(r.bytesRead()).toBeLessThan(200 * 1024);
    expect(r.all().at(-1)).toEqual(want.all().at(-1));
    expect(r.model()).toBe(want.model());
    expect(r.context()).toEqual(want.context());
    // Every event it gives is exactly as a full read gives it (none cut by the start of the tail).
    const byId = new Map(want.all().map((e) => [e.id, e]));
    expect(first.length).toBeGreaterThan(0);
    for (const ev of r.all()) expect(ev).toEqual(byId.get(ev.id));
  });

  it('readAll reads the rest: the same events as a full read, and emits nothing old', async () => {
    const lines = longChat(500);
    const f = write(lines);
    const r = new TranscriptReader(f, undefined, { tail: 16 * 1024 });
    await r.readNew();
    expect(r.headUnread()).toBe(true);
    await r.readAll();
    expect(r.headUnread()).toBe(false);
    expect(r.all()).toEqual((await fullRead(f)).all());
    expect(await r.readNew()).toEqual([]);
  });

  it('a line appended before or after readAll is emitted once, by readNew', async () => {
    const f = write(longChat(500));
    const r = new TranscriptReader(f, undefined, { tail: 16 * 1024 });
    await r.readNew();
    fs.appendFileSync(f, prompt(30_000, 'before open') + '\n');
    expect((await r.readNew()).map((e) => (e.kind === 'user' ? e.text : e.kind))).toEqual(['before open']);
    await r.readAll();
    fs.appendFileSync(f, prompt(30_001, 'after open') + '\n');
    expect((await r.readNew()).map((e) => (e.kind === 'user' ? e.text : e.kind))).toEqual(['after open']);
    expect(r.all()).toEqual((await fullRead(f)).all());
  });

  it('a line still being written when the rest is read is completed by the next read', async () => {
    const f = write(longChat(300));
    const r = new TranscriptReader(f, undefined, { tail: 16 * 1024 });
    await r.readNew();
    const next = prompt(20_000, 'split line');
    fs.appendFileSync(f, next.slice(0, 30));
    await r.readNew();
    await r.readAll();
    fs.appendFileSync(f, next.slice(30) + '\n');
    expect((await r.readNew()).map((e) => (e.kind === 'user' ? e.text : e.kind))).toEqual(['split line']);
    expect(r.all()).toEqual((await fullRead(f)).all());
  });

  it('events that depend on entries before the tail come out as a full read gives them, or not at all', async () => {
    const block = (id: string, t: string) => `[AI Chat Center message id=${id}]\n${t}\n[/AI Chat Center message]`;
    const lines = [
      assistant(0, [{ type: 'tool_use', id: 'ag1', name: 'Agent', input: { description: 'Helper', prompt: 'do it' } }]),
      result(1, 'ag1', 'agentId: abc123'),
      JSON.stringify({ type: 'attachment', uuid: `q${++n}`, timestamp: ts(2), attachment: { type: 'queued_command', commandMode: 'task-notification', prompt: block('m1', 'hello') } }),
      assistant(3, [tool('open1')]), // a group still open when the tail starts; its result comes later
      ...longChat(60).map((l) => l),
      result(5000, 'open1', 'late result'),
      prompt(5001, block('m1', 'hello')), // the second copy of the app message: a full read drops it
      JSON.stringify({ type: 'user', uuid: `h${++n}`, timestamp: ts(5002), origin: { kind: 'peer', name: 'helper-by-origin' }, message: { role: 'user', content: 'Another Claude session sent a message:\n<agent-message from="abc123">\nThe report follows:\nall done\n</agent-message>' } }),
      assistant(5003, [text('thanks')]),
    ];
    const f = write(lines);
    const want = await fullRead(f);
    const byId = new Map(want.all().map((e) => [e.id, e]));
    const r = new TranscriptReader(f, undefined, { tail: 4096 });
    await r.readNew();
    for (const ev of r.all()) expect(ev).toEqual(byId.get(ev.id));
    expect(r.all().at(-1)).toEqual(want.all().at(-1));
  });

  it('a tail that never settles is given up at the cap: the file is then parsed once, from its start', async () => {
    // A prompt typed every 10 min: every window needs 30 min before its prompts, so none settles before the start.
    const lines: string[] = [];
    for (let i = 0; i < 400; i++) lines.push(prompt(i * 10, `q${i} ${pad(2000)}`), assistant(i * 10 + 1, [text(`a${i} ${pad(2000)}`)]));
    const f = write(lines);
    expect(await findTailStart(f, undefined, 4096, 64 * 1024)).toEqual({ start: 0, hidden: new Set(), firstTs: NaN });
    const r = new TranscriptReader(f, undefined, { tail: 4096 });
    await r.readNew();
    expect(r.headUnread()).toBe(false);
    expect(r.bytesRead()).toBe(fs.statSync(f).size);
  });

  it('a small transcript is read whole', async () => {
    const f = write(longChat(3));
    const r = new TranscriptReader(f, undefined, { tail: 64 * 1024 });
    await r.readNew();
    expect(r.headUnread()).toBe(false);
    expect(r.all()).toEqual((await fullRead(f)).all());
  });
});
