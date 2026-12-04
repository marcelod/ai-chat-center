import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { TranscriptReader } from '../../src/hub/transcript/reader.js';
import { tmpDir } from '../helpers/tmp.js';

let dir: string;
let file: string;
beforeEach(() => {
  dir = tmpDir('reader-');
  file = join(dir, 't.jsonl');
});

const user = (n: number, text = `msg ${n}`) =>
  JSON.stringify({
    type: 'user',
    uuid: `u${n}`,
    timestamp: '2026-11-19T10:00:00.000Z',
    message: { role: 'user', content: text },
  });

describe('TranscriptReader', () => {
  it('reads only appended lines', async () => {
    writeFileSync(file, `${user(1)}\n${user(2)}\n`);
    const r = new TranscriptReader(file);
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u1', 'u2']);
    appendFileSync(file, `${user(3)}\n`);
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u3']);
    expect(await r.readNew()).toEqual([]);
    expect(r.all().map((e) => e.id)).toEqual(['u1', 'u2', 'u3']);
  });

  it('partial trailing line is buffered until newline', async () => {
    const line = user(1);
    writeFileSync(file, line.slice(0, 30));
    const r = new TranscriptReader(file);
    expect(await r.readNew()).toEqual([]);
    appendFileSync(file, `${line.slice(30)}\n`);
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u1']);
    expect(await r.readNew()).toEqual([]);
    expect(r.all()).toHaveLength(1);
  });

  it('missing file returns []', async () => {
    const r = new TranscriptReader(join(dir, 'nope.jsonl'));
    expect(await r.readNew()).toEqual([]);
    expect(r.all()).toEqual([]);
    writeFileSync(join(dir, 'nope.jsonl'), `${user(1)}\n`);
    expect(await r.readNew()).toHaveLength(1);
  });

  it('handles CRLF', async () => {
    writeFileSync(file, `${user(1)}\r\n${user(2)}\r\n`);
    const r = new TranscriptReader(file);
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u1', 'u2']);
  });

  it('skips invalid JSON lines', async () => {
    writeFileSync(file, `${user(1)}\n{not json\n${user(2)}\n`);
    const r = new TranscriptReader(file);
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u1', 'u2']);
  });

  it('decodes multi-byte characters split across reads', async () => {
    const buf = Buffer.from(`${user(1, 'olá ✓ 日本')}\n`, 'utf8');
    const cut = buf.indexOf(Buffer.from('✓')) + 1; // mid-character
    writeFileSync(file, buf.subarray(0, cut));
    const r = new TranscriptReader(file);
    expect(await r.readNew()).toEqual([]);
    appendFileSync(file, buf.subarray(cut));
    const evs = await r.readNew();
    expect(evs[0]).toMatchObject({ text: 'olá ✓ 日本' });
  });

  it('resets when the file shrinks', async () => {
    writeFileSync(file, `${user(1)}\n${user(2)}\n`);
    const r = new TranscriptReader(file);
    await r.readNew();
    writeFileSync(file, `${user(3)}\n`);
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u3']);
    expect(r.all().map((e) => e.id)).toEqual(['u3']);
  });

  it('serializes concurrent readNew calls without double-reading', async () => {
    writeFileSync(file, `${user(1)}\n${user(2)}\n`);
    const r = new TranscriptReader(file);
    const results = await Promise.all([r.readNew(), r.readNew(), r.readNew()]);
    expect(results.flat().map((e) => e.id)).toEqual(['u1', 'u2']);
    expect(r.all()).toHaveLength(2);
  });

  it('returns updated events with their existing id and consolidates in all()', async () => {
    const asst = JSON.stringify({
      type: 'assistant',
      uuid: 'a1',
      timestamp: '2026-11-19T10:00:01.000Z',
      message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }] },
    });
    const res = JSON.stringify({
      type: 'user',
      uuid: 'u9',
      timestamp: '2026-11-19T10:00:02.000Z',
      message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] },
    });
    writeFileSync(file, `${asst}\n`);
    const r = new TranscriptReader(file);
    await r.readNew();
    appendFileSync(file, `${res}\n`);
    const upd = await r.readNew();
    expect(upd.map((e) => e.id)).toEqual(['a1']);
    expect(r.all()).toHaveLength(1);
    expect(JSON.stringify(r.all()[0])).toContain('"result":"ok"');
  });

  // Audit RT11: the partial line was re-split for every 64 KB chunk (quadratic on one long line).
  const bigLine = (mb: number) =>
    JSON.stringify({ type: 'user', uuid: 'big', timestamp: '2026-11-19T10:00:00.000Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'x'.repeat(mb * 1024 * 1024) }] } });
  it('reads a 5 MB single line in well under a second', async () => {
    writeFileSync(file, `${bigLine(5)}\n${user(2)}\n`);
    const r = new TranscriptReader(file);
    const t = performance.now();
    const evs = await r.readNew();
    expect(performance.now() - t).toBeLessThan(1000);
    expect(evs.map((e) => e.id)).toEqual(['u2']);
    expect(r.skipped).toBe(0);
  });
  it('is linear in the line length (a 32 MB line stays fast)', async () => {
    // CPU time of this thread (not wall time, which other processes inflate), relative to a 4 MB line.
    // Measured on the quadratic reader: 4 MB 54 ms, 32 MB 3369 ms (62x); linear: 8 ms and 63 ms (8x).
    const cpuMs = () => {
      const u = process.threadCpuUsage?.() ?? process.cpuUsage();
      return (u.user + u.system) / 1000;
    };
    writeFileSync(file, `${user(1)}\n${bigLine(4)}\n`);
    const small = new TranscriptReader(file);
    const c4 = cpuMs();
    await small.readNew();
    const d4 = cpuMs() - c4;
    writeFileSync(file, `${user(1)}\n${bigLine(32)}\n${user(3)}`);
    const r = new TranscriptReader(file);
    const c = cpuMs();
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u1']);
    expect(cpuMs() - c).toBeLessThan(20 * d4 + 500);
    expect(r.skipped).toBe(0);
    appendFileSync(file, '\n');
    expect((await r.readNew()).map((e) => e.id)).toEqual(['u3']);
  }, 20_000);
});

// Review 2026-11-27: a transcript in a format the parser does not know showed as an empty chat, with no word why.
describe('TranscriptReader.unrecognized', () => {
  const read = async (text: string) => {
    writeFileSync(file, text);
    const r = new TranscriptReader(file);
    await r.readNew();
    return r;
  };
  const meta = [
    JSON.stringify({ type: 'last-prompt', leafUuid: 'x', sessionId: 's' }),
    JSON.stringify({ type: 'permission-mode', permissionMode: 'auto', sessionId: 's' }),
    JSON.stringify({ type: 'file-history-snapshot', messageId: 'm', snapshot: {}, isSnapshotUpdate: false }),
    JSON.stringify({ type: 'some-new-bookkeeping', sessionId: 's' }),
  ];

  it('user and assistant entries of a shape it cannot read, and nothing else: unrecognized', async () => {
    const renamed = JSON.stringify({ type: 'user', id: 'u1', time: '2026-11-19T10:00:00.000Z', message: { role: 'user', content: 'hi' } });
    const noMessage = JSON.stringify({ type: 'assistant', uuid: 'a1', timestamp: '2026-11-19T10:00:00.000Z', body: { text: 'hello' } });
    expect((await read(`${meta.join('\n')}\n${renamed}\n${noMessage}\n`)).unrecognized()).toBe(true);
  });

  it('lines that are not JSON, and nothing usable: unrecognized', async () => {
    expect((await read('not json at all\n<xml/>\n')).unrecognized()).toBe(true);
  });

  it('not for an empty file, a new session with bookkeeping lines only, or hidden commands only', async () => {
    expect((await read('')).unrecognized()).toBe(false);
    expect((await read(`${meta.join('\n')}\n`)).unrecognized()).toBe(false);
    const cmd = JSON.stringify({ type: 'user', uuid: 'c1', timestamp: '2026-11-19T10:00:00.000Z', message: { role: 'user', content: '<command-name>/clear</command-name>' } });
    expect((await read(`${meta.join('\n')}\n${cmd}\n`)).unrecognized()).toBe(false);
  });

  it('not when something was read, even next to lines it cannot read', async () => {
    expect((await read(`not json\n${user(1)}\n`)).unrecognized()).toBe(false);
  });

  it('a missing transcript is not unrecognized (it has its own notice)', async () => {
    const r = new TranscriptReader(join(dir, 'missing.jsonl'));
    await r.readNew();
    expect(r.unrecognized()).toBe(false);
  });
});
