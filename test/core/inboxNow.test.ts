import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  enqueue,
  drain,
  peek,
  clearInbox,
  sweepClaimed,
  beginEdit,
  cancelQueued,
  restoreEdited,
  resendEdited,
  markNow,
  lastNowMessage,
  inboxState,
  NOW_MARK,
} from '../../src/core/inbox.js';
import { plainReader } from '../../src/core/fsAtomic.js';
import { paths } from '../../src/core/paths.js';
import { tmpDir } from '../helpers/tmp.js';

// Spec 2026-12-02-send-now: a "send now" marker next to a queued message.

beforeEach(() => {
  process.env.AI_CHAT_CENTER_HOME = tmpDir('acc-');
});

const dir = () => paths().inboxDir('s1');
const names = () => fs.readdirSync(dir()).sort();
const nowMarks = () => names().filter((n) => n.endsWith(`.msg${NOW_MARK}`));
const age = (file: string, ms: number) => {
  const t = new Date(Date.now() - ms);
  fs.utimesSync(file, t, t);
};

describe('send now: the inbox marker', () => {
  it('enqueue with now writes the marker; lastNowMessage names the last marked message', async () => {
    await enqueue('s1', 'a');
    expect(await lastNowMessage('s1')).toBeNull();
    const b = await enqueue('s1', 'b', { now: true });
    await enqueue('s1', 'c');
    expect(nowMarks()).toEqual([expect.stringMatching(new RegExp(`-${b.id}\\.msg\\.now$`))]);
    expect(path.basename((await lastNowMessage('s1'))!)).toMatch(new RegExp(`-${b.id}\\.msg$`));
    // the marker is never listed as a message
    expect((await peek('s1')).map((m) => m.text)).toEqual(['a', 'b', 'c']);
  });

  it('markNow marks a queued message; a later marked message moves the cut', async () => {
    const a = await enqueue('s1', 'a');
    const b = await enqueue('s1', 'b');
    expect(await markNow('s1', a.id)).toEqual({ ok: true, value: undefined });
    expect(path.basename((await lastNowMessage('s1'))!)).toContain(a.id);
    expect(await markNow('s1', b.id)).toEqual({ ok: true, value: undefined });
    expect(path.basename((await lastNowMessage('s1'))!)).toContain(b.id);
    // marking twice is harmless
    expect(await markNow('s1', b.id)).toEqual({ ok: true, value: undefined });
  });

  it('drain upTo takes the queue up to and including the marked message, in order, and removes its marker', async () => {
    await enqueue('s1', 'a');
    await enqueue('s1', 'b', { now: true });
    await enqueue('s1', 'c');
    const upTo = (await lastNowMessage('s1'))!;
    expect((await drain('s1', () => 'deliver', undefined, { upTo })).map((m) => m.text)).toEqual(['a', 'b']);
    expect((await peek('s1')).map((m) => m.text)).toEqual(['c']);
    expect(nowMarks()).toEqual([]);
    expect(await lastNowMessage('s1')).toBeNull();
  });

  it('a marker whose message is in edit does not count; the message in edit is never drained', async () => {
    const a = await enqueue('s1', 'a', { now: true });
    await beginEdit('s1', a.id);
    expect(await lastNowMessage('s1')).toBeNull();
    expect(await drain('s1')).toEqual([]);
    // put back unchanged: still "send now"
    await restoreEdited('s1', a.id);
    expect(path.basename((await lastNowMessage('s1'))!)).toContain(a.id);
  });

  it('markNow on a message in edit answers editing; on a delivered one, gone', async () => {
    const a = await enqueue('s1', 'a');
    await beginEdit('s1', a.id);
    expect(await markNow('s1', a.id)).toEqual({ ok: false, reason: 'editing' });
    const b = await enqueue('s1', 'b');
    await drain('s1');
    expect(await markNow('s1', b.id)).toEqual({ ok: false, reason: 'gone' });
    expect(nowMarks()).toEqual([]);
    expect(await markNow('s1', 'not-a-uuid')).toEqual({ ok: false, reason: 'gone' });
  });

  it('markNow loses to a drain that holds the claim marker', async () => {
    const m = await enqueue('s1', 'a');
    const [f] = names();
    fs.writeFileSync(path.join(dir(), `${f}.claim`), String(process.pid));
    expect(await markNow('s1', m.id)).toEqual({ ok: false, reason: 'gone' });
    expect(nowMarks()).toEqual([]);
  });

  it('markNow racing drains: the message is delivered exactly once, and never left marked', async () => {
    for (let round = 0; round < 20; round++) {
      await clearInbox('s1');
      const m = await enqueue('s1', `m${round}`);
      const [, d1, d2] = await Promise.all([markNow('s1', m.id), drain('s1'), drain('s1')]);
      const rest = await drain('s1');
      expect([...d1, ...d2, ...rest].filter((x) => x.id === m.id)).toHaveLength(1);
      // markNow writes its marker only while it holds the claim on a still queued message: the drain that then
      // takes the message removes it.
      expect(nowMarks()).toEqual([]);
    }
  });

  it('resend decides now anew: set with now, dropped without', async () => {
    const a = await enqueue('s1', 'a', { now: true });
    await beginEdit('s1', a.id);
    await resendEdited('s1', a.id, 'a2');
    expect(nowMarks()).toEqual([]);
    await beginEdit('s1', a.id);
    await resendEdited('s1', a.id, 'a3', { now: true });
    expect(path.basename((await lastNowMessage('s1'))!)).toContain(a.id);
  });

  it('cancel removes the marker, queued or in edit', async () => {
    const a = await enqueue('s1', 'a', { now: true });
    const b = await enqueue('s1', 'b', { now: true });
    await beginEdit('s1', b.id);
    await cancelQueued('s1', a.id);
    await cancelQueued('s1', b.id);
    expect(names()).toEqual([]);
  });

  it('clearInbox removes the markers', async () => {
    await enqueue('s1', 'a', { now: true });
    await clearInbox('s1');
    expect(names()).toEqual([]);
  });

  it('sweepClaimed removes an orphan marker once it is a minute old, never one with its message', async () => {
    await enqueue('s1', 'a', { now: true });
    const b = await enqueue('s1', 'b', { now: true });
    await beginEdit('s1', b.id);
    const orphan = path.join(dir(), `000000000000001-000001-00000000-0000-4000-8000-000000000000.msg${NOW_MARK}`);
    fs.writeFileSync(orphan, '');
    // too fresh: enqueue may be writing its message right now
    expect(await sweepClaimed('s1', 3600_000)).toBe(0);
    for (const n of nowMarks()) age(path.join(dir(), n), 120_000);
    expect(await sweepClaimed('s1', 3600_000)).toBe(1);
    expect(fs.existsSync(orphan)).toBe(false);
    expect(nowMarks()).toHaveLength(2); // a (queued) and b (in edit) keep theirs
  });

  it('inboxState flags the queued messages marked now', async () => {
    await enqueue('s1', 'a');
    const b = await enqueue('s1', 'b', { now: true });
    const st = await inboxState('s1', plainReader);
    expect(st.queued.map((m) => [m.text, m.now ?? false])).toEqual([
      ['a', false],
      ['b', true],
    ]);
    expect(st.queued[1].id).toBe(b.id);
  });
});
