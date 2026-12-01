import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  enqueue,
  drain,
  peek,
  peekEditing,
  clearInbox,
  sweepClaimed,
  beginEdit,
  cancelQueued,
  restoreEdited,
  resendEdited,
  isMessageId,
} from '../../src/core/inbox.js';
import { installSecret, verifyMessage } from '../../src/core/secret.js';
import { paths } from '../../src/core/paths.js';
import { tmpDir } from '../helpers/tmp.js';

beforeEach(() => {
  process.env.AI_CHAT_CENTER_HOME = tmpDir('acc-');
});

const dir = () => paths().inboxDir('s1');
const names = () => fs.readdirSync(dir()).sort();

describe('editing and cancelling a queued message', () => {
  it('an edited message is held back: the drain delivers the others, not it', async () => {
    await enqueue('s1', 'a');
    const b = await enqueue('s1', 'b');
    await enqueue('s1', 'c');
    const r = await beginEdit('s1', b.id);
    expect(r).toEqual({ ok: true, value: expect.objectContaining({ id: b.id, text: 'b' }) });
    expect((await peek('s1')).map((m) => m.text)).toEqual(['a', 'c']);
    expect((await peekEditing('s1')).map((m) => m.text)).toEqual(['b']);
    expect((await drain('s1')).map((m) => m.text)).toEqual(['a', 'c']);
    expect(names()).toEqual([expect.stringMatching(new RegExp(`-${b.id}\\.msg\\.editing$`))]);
    // sweepClaimed leaves it alone, whatever its age
    expect(await sweepClaimed('s1', 0, new Set(), async () => () => true)).toBe(0);
    expect(names()).toHaveLength(1);
  });

  it('edit loses to a drain that holds the claim marker (already being delivered)', async () => {
    const m = await enqueue('s1', 'a');
    const [f] = names();
    fs.writeFileSync(path.join(dir(), `${f}.claim`), String(process.pid));
    expect(await beginEdit('s1', m.id)).toEqual({ ok: false, reason: 'gone' });
    expect(await cancelQueued('s1', m.id)).toEqual({ ok: false, reason: 'gone' });
    // nothing moved: the drain still owns it
    expect(names()).toEqual([f, `${f}.claim`]);
  });

  it('edit or cancel of a message already drained reports gone', async () => {
    const m = await enqueue('s1', 'a');
    expect(await drain('s1')).toHaveLength(1);
    expect(await beginEdit('s1', m.id)).toEqual({ ok: false, reason: 'gone' });
    expect(await cancelQueued('s1', m.id)).toEqual({ ok: false, reason: 'gone' });
    expect(await restoreEdited('s1', m.id)).toEqual({ ok: false, reason: 'gone' });
    expect(await resendEdited('s1', m.id, 'x')).toEqual({ ok: false, reason: 'gone' });
  });

  it('edit racing many drains: exactly one side gets the message', async () => {
    for (let round = 0; round < 20; round++) {
      await clearInbox('s1');
      const m = await enqueue('s1', `m${round}`);
      const [edit, d1, d2] = await Promise.all([beginEdit('s1', m.id), drain('s1'), drain('s1')]);
      const delivered = [...d1, ...d2].filter((x) => x.id === m.id).length;
      expect(delivered + (edit.ok ? 1 : 0)).toBe(1);
      expect((await peekEditing('s1')).length).toBe(edit.ok ? 1 : 0);
    }
  });

  it('cancel removes a queued message, and one in edit', async () => {
    const a = await enqueue('s1', 'a');
    const b = await enqueue('s1', 'b');
    expect(await cancelQueued('s1', a.id)).toEqual({ ok: true, value: undefined });
    await beginEdit('s1', b.id);
    expect(await cancelQueued('s1', b.id)).toEqual({ ok: true, value: undefined });
    expect(names()).toEqual([]);
  });

  it('restore puts it back exactly as it was, at its old place', async () => {
    await enqueue('s1', 'a');
    const b = await enqueue('s1', 'b');
    await enqueue('s1', 'c');
    const before = names();
    const raw = fs.readFileSync(path.join(dir(), before[1]), 'utf8');
    await beginEdit('s1', b.id);
    expect(await restoreEdited('s1', b.id)).toEqual({ ok: true, value: undefined });
    expect(names()).toEqual(before);
    expect(fs.readFileSync(path.join(dir(), before[1]), 'utf8')).toBe(raw);
    expect((await drain('s1')).map((m) => m.text)).toEqual(['a', 'b', 'c']);
  });

  it('a resent edit keeps its id and place, gets a new createdAt and a valid signature', async () => {
    await enqueue('s1', 'a');
    const b = await enqueue('s1', 'b');
    await enqueue('s1', 'c');
    const before = names();
    await beginEdit('s1', b.id);
    await new Promise((r) => setTimeout(r, 5));
    const r = await resendEdited('s1', b.id, 'b edited');
    expect(r.ok).toBe(true);
    expect(names()).toEqual(before);
    const secret = await installSecret();
    const got = await drain('s1', (m) => (verifyMessage(m, 's1', secret) ? 'deliver' : 'unsigned'));
    expect(got.map((m) => m.text)).toEqual(['a', 'b edited', 'c']);
    const edited = got[1];
    expect(edited.id).toBe(b.id);
    expect(Date.parse(edited.createdAt)).toBeGreaterThan(Date.parse(b.createdAt));
    // the old signature does not fit the new text
    expect(verifyMessage({ ...edited, sig: b.sig }, 's1', secret)).toBe(false);
  });

  it('beginEdit twice returns the message in edit (a second tab, a reload)', async () => {
    const m = await enqueue('s1', 'a');
    await beginEdit('s1', m.id);
    expect(await beginEdit('s1', m.id)).toEqual({ ok: true, value: expect.objectContaining({ id: m.id, text: 'a' }) });
  });

  it('clearInbox removes a message in edit', async () => {
    const m = await enqueue('s1', 'a');
    await beginEdit('s1', m.id);
    await clearInbox('s1');
    expect(names()).toEqual([]);
  });

  it('ids that are not uuids find nothing (no path tricks)', async () => {
    await enqueue('s1', 'a');
    expect(isMessageId('../x')).toBe(false);
    expect(await beginEdit('s1', '..')).toEqual({ ok: false, reason: 'gone' });
    expect(await cancelQueued('s1', '*')).toEqual({ ok: false, reason: 'gone' });
    expect(names()).toHaveLength(1);
  });
});
