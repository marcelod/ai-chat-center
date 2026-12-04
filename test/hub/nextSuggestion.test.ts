import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ClaudeCodeProvider } from '../../src/hub/provider.js';
import { jobSuggestion } from '../../src/hub/nextSuggestion.js';
import { plainReader } from '../../src/core/fsAtomic.js';
import { PROTOCOL, VERSION } from '../../src/core/version.js';
import type { LiveSession } from '../../src/shared/types.js';
import { register } from '../../src/core/registry.js';
import { setBusy } from '../../src/core/busy.js';
import { paths } from '../../src/core/paths.js';
import { tmpDir } from '../helpers/tmp.js';

let dir: string;
let transcript: string;
let configDir: string;
beforeEach(() => {
  dir = tmpDir('acc-sug-');
  process.env.AI_CHAT_CENTER_HOME = dir;
  transcript = path.join(dir, 't.jsonl');
  configDir = path.join(dir, 'claude-config');
  fs.mkdirSync(configDir);
  fs.writeFileSync(transcript, '');
});

const BG = 'abcd1234';
const live = (o: Partial<LiveSession> = {}): LiveSession => ({
  pid: 1, cwd: '/home/u/proj', kind: 'interactive', sessionId: 's1', name: 'nm', status: 'idle', ...o,
});
const reg = () =>
  register({ sessionId: 's1', transcriptPath: transcript, cwd: '/home/u/proj', pid: 1, version: VERSION, protocol: PROTOCOL, configDir });
const iso = (ms: number) => new Date(ms).toISOString();
const T0 = Date.parse('2026-12-02T10:00:00.000Z');
/** A user prompt at T0 and Claude's reply. */
function turn(userAt = T0) {
  fs.appendFileSync(transcript, JSON.stringify({ type: 'user', uuid: `u${userAt}`, timestamp: iso(userAt), message: { role: 'user', content: 'hello' } }) + '\n');
  fs.appendFileSync(transcript, JSON.stringify({ type: 'assistant', uuid: `a${userAt}`, timestamp: iso(userAt + 1000), message: { role: 'assistant', content: [{ type: 'text', text: 'hi! want more?' }] } }) + '\n');
}
function writeSuggestion(text: unknown, at: number, extra: Record<string, unknown> = {}) {
  const f = paths().suggestionFile('s1');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ v: 1, sessionId: 's1', text, at: iso(at), ...extra }));
}
function writeJob(o: Record<string, unknown>) {
  const f = path.join(configDir, 'jobs', BG, 'state.json');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof o.raw === 'string' ? o.raw : JSON.stringify(o));
}
const first = async (p: ClaudeCodeProvider) => (await p.listSessions()).connected[0]!;

describe('provider: next-message suggestion from the hooks module', () => {
  it('an idle session shows a suggestion newer than its last user message', async () => {
    await reg();
    turn();
    writeSuggestion('yes, go on', T0 + 5000);
    expect((await first(new ClaudeCodeProvider(async () => [live()]))).suggestion).toBe('yes, go on');
  });

  it('none while the turn runs, while waiting, or with a message queued from the app', async () => {
    await reg();
    turn();
    writeSuggestion('yes, go on', T0 + 5000);
    await setBusy('s1');
    expect((await first(new ClaudeCodeProvider(async () => [live({ status: 'busy' })]))).suggestion).toBeUndefined();
    fs.rmSync(paths().busyFile('s1'), { force: true });
    expect((await first(new ClaudeCodeProvider(async () => [live({ status: 'waiting' })]))).suggestion).toBeUndefined();
    const p = new ClaudeCodeProvider(async () => [live()]);
    await p.send('s1', 'typed in the app');
    expect((await first(p)).suggestion).toBeUndefined();
  });

  it('a suggestion older than the last user message (an earlier turn) is ignored', async () => {
    await reg();
    turn();
    writeSuggestion('old one', T0 + 5000);
    turn(T0 + 60_000);
    expect((await first(new ClaudeCodeProvider(async () => [live()]))).suggestion).toBeUndefined();
  });

  // A connected conversation is read from its end until opened: its last user message may be in the part not read.
  it('a large transcript read from its end: a suggestion older than that end is not taken as fresh', async () => {
    await reg();
    turn();
    const lines: string[] = [];
    for (let i = 1; i <= 3000; i++) lines.push(JSON.stringify({ type: 'assistant', uuid: `b${i}`, timestamp: iso(T0 + i * 60_000), message: { role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text: `step ${i} ${'y'.repeat(400)}` }] } }));
    fs.appendFileSync(transcript, lines.join('\n') + '\n');
    writeSuggestion('maybe stale', T0 + 10 * 60_000);
    expect((await first(new ClaudeCodeProvider(async () => [live()]))).suggestion).toBeUndefined();
    writeSuggestion('fresh', T0 + 3001 * 60_000);
    expect((await first(new ClaudeCodeProvider(async () => [live()]))).suggestion).toBe('fresh');
  });

  it('a malformed, foreign or oversized file means no suggestion, without error', async () => {
    await reg();
    turn();
    const p = () => new ClaudeCodeProvider(async () => [live()]);
    fs.mkdirSync(path.dirname(paths().suggestionFile('s1')), { recursive: true });
    fs.writeFileSync(paths().suggestionFile('s1'), '{not json');
    expect((await first(p())).suggestion).toBeUndefined();
    writeSuggestion('x', T0 + 5000, { sessionId: 's2' });
    expect((await first(p())).suggestion).toBeUndefined();
    writeSuggestion('x'.repeat(5000), T0 + 5000);
    expect((await first(p())).suggestion).toBeUndefined();
    writeSuggestion({ html: '<b>' }, T0 + 5000);
    expect((await first(p())).suggestion).toBeUndefined();
  });

  it('a new suggestion changes the list signature (the app refetches)', async () => {
    await reg();
    turn();
    const p = new ClaudeCodeProvider(async () => [live()]);
    await p.poll();
    expect((await p.poll()).map((c) => c.type)).toEqual([]);
    writeSuggestion('next step', T0 + 5000);
    expect((await p.poll()).map((c) => c.type)).toEqual(['sessions']);
  });
});

describe('provider: suggestedReply of a background session (fallback)', () => {
  const bg = () => new ClaudeCodeProvider(async () => [live({ kind: 'background', bgId: BG })]);

  it("reads Claude Code's jobs/<bgId>/state.json in the session's config folder", async () => {
    await reg();
    turn();
    writeJob({ sessionId: 's1', tempo: 'blocked', updatedAt: iso(T0 + 3000), suggestedReply: 'pode abrir o bug' });
    expect((await first(bg())).suggestion).toBe('pode abrir o bug');
  });

  it('the newer of the two sources wins', async () => {
    await reg();
    turn();
    writeJob({ sessionId: 's1', tempo: 'blocked', updatedAt: iso(T0 + 3000), suggestedReply: 'from the job' });
    writeSuggestion('from the module', T0 + 4000);
    expect((await first(bg())).suggestion).toBe('from the module');
  });

  it('ignored when active, for another session, older than the last user message, missing fields or not JSON', async () => {
    await reg();
    turn();
    const base = { sessionId: 's1', tempo: 'blocked', updatedAt: iso(T0 + 3000), suggestedReply: 'x' };
    for (const o of [
      { ...base, tempo: 'active' },
      { ...base, sessionId: 'other' },
      { ...base, updatedAt: iso(T0 - 1000) },
      { ...base, updatedAt: undefined },
      { ...base, suggestedReply: 42 },
      { raw: '{{{' },
    ]) {
      writeJob(o);
      expect((await first(bg())).suggestion, JSON.stringify(o)).toBeUndefined();
    }
  });

  it('only for a valid background id (no path out of the jobs folder)', async () => {
    expect(await jobSuggestion({ sessionId: 's1', bgId: '../x', configDir }, plainReader)).toBeNull();
    expect(await jobSuggestion({ sessionId: 's1', configDir }, plainReader)).toBeNull();
  });
});
