// Side questions (`/btw`) from chat mode: the route, the keys sent to a simulated Claude Code screen, and the store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { createHub, type HubOptions } from '../../src/hub/server.js';
import { ClaudeCodeProvider, type Provider } from '../../src/hub/provider.js';
import type { LiveSession } from '../../src/shared/types.js';
import { keptAnswer, openSideTerm, type SideTerm } from '../../src/hub/sideQuestion.js';
import { sessionsSignature } from '../../src/hub/sessionStatus.js';
import { subagentsDir } from '../../src/hub/subagents.js';
import { carryOver } from '../../src/hub/continuations.js';
import { sideAnswer } from '../../src/hooks/sideAnswer.js';
import { activeSides, addSide, askOpen, candidates, listSides, markSidePanel, openAsk, sideSummary } from '../../src/core/sideQuestions.js';
import { markDisconnected, markRemoved, pruneRegistrations, register } from '../../src/core/registry.js';
import { installSecret } from '../../src/core/secret.js';
import { putPending } from '../../src/core/questions.js';
import { clearWaiting, setWaiting } from '../../src/core/waiting.js';
import { setBusy } from '../../src/core/busy.js';
import { paths } from '../../src/core/paths.js';
import type { SideQuestion } from '../../src/shared/sideQuestions.js';
import type { TerminalManager } from '../../src/hub/terminal.js';
import { tmpDir } from '../helpers/tmp.js';

const FIX = path.join(__dirname, '../fixtures/claude-code/2.1.355/side-question');
const TOKEN = 'a'.repeat(64);
const RULE = '─'.repeat(100);

/** Claude Code's prompt and `/btw` panel, as far as the hub's keys touch them. Any other key fails the test. */
class FakeClaude implements SideTerm {
  box = '';
  keys: string[] = [];
  /** Lines sent to the conversation: none may ever be. */
  sent: string[] = [];
  asked: string[] = [];
  dialog = false;
  /** A dialog that opens while the question is being typed. */
  dialogOnType = false;
  panel: null | { q: string; a: string | null } = null;
  overlay = false;
  /** The panel lost the keys to a permission that opened. */
  blurred = false;
  ignorePaste = false;
  closed = false;
  onAsk: (q: string) => void = () => {};
  async read() {
    if (this.closed) throw new Error('claude attach ended');
    const p = this.panel;
    if (p && this.overlay) {
      const rows = ['▔'.repeat(100), `  /btw ${p.q}`, '', p.a === null ? '    ✢ Answering…' : `    ${p.a}`, '', '  esc to close · ← 4 agents'];
      return { rows, solid: rows };
    }
    const right = p ? [`❯ ${p.q}`, ...(p.a === null ? ['· Answering…'] : `● ${p.a}`.split('\n')), '─'.repeat(40), '❯ Ask a side question ⏎', '─'.repeat(40), this.blurred ? '  ctrl+x tab to type here · /btw to hide' : p.a === null ? '  esc to stop · ctrl+x x to close' : '  esc to go back · ctrl+x x to close'] : [];
    const main = right.map((r) => `${' '.repeat(60)}│${/^[─]/.test(r) ? '' : ' '}${r}`);
    const dim = (r: string) => r.replace('Ask a side question', ' '.repeat(19));
    if (this.dialog && !this.box) {
      const rows = [...main, ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No'];
      return { rows, solid: rows.map(dim) };
    }
    const held = this.dialog ? ['  Send or clear your message to answer · ctrl+s to stash'] : [];
    const rows = [...main, ...held, RULE, `❯ ${this.box}`, RULE, '  ⏸ manual mode on'];
    return { rows, solid: rows.map(dim) };
  }
  write(k: string) {
    this.keys.push(k);
    const paste = /^\x1b\[200~([^]*)\x1b\[201~$/.exec(k);
    if (paste) {
      if (this.dialogOnType) this.dialog = true;
      if (!this.ignorePaste) this.box += paste[1];
    } else if (k === '\r') {
      const m = /^\/btw (.+)$/.exec(this.box.trim());
      if (m) {
        this.panel = { q: m[1], a: null };
        this.asked.push(m[1]);
        this.onAsk(m[1]);
      } else if (this.box.trim() === '/btw' && this.panel) this.panel = null;
      else this.sent.push(this.box);
      this.box = '';
    } else if (k === '\x15') this.box = '';
    else if (k === '\x18x') {
      if (!this.overlay && !this.blurred) this.panel = null;
    } else if (k === ' ' && this.panel && this.overlay) this.panel = null;
    else throw new Error(`unexpected key ${JSON.stringify(k)}`);
  }
  close() {
    this.closed = true;
  }
}

let home: string;
let prevHome: string | undefined;
let hub: Awaited<ReturnType<typeof createHub>> | undefined;
let logs: string[];
let transcript: string;
const live = (over: Partial<LiveSession> = {}): LiveSession => ({ pid: 7, cwd: '/x', kind: 'background', bgId: '5e1b5e9b', sessionId: 's1', name: 'n', status: 'idle', ...over });
const invalidateSessions = vi.fn();
const stubProvider = () => ({ invalidateSessions, listSessions: async () => ({ connected: [], others: [] }), events: async () => [], poll: async () => [], send: vi.fn() }) as unknown as Provider;

async function start(bg: HubOptions['bg'] = {}) {
  hub = await createHub({
    provider: stubProvider(), token: TOKEN, port: 0, staticDir: path.join(home, 'nope'), pollMs: 1000, log: (m) => logs.push(m),
    bg: { platform: 'linux', claude: () => '/usr/bin/claude', listLive: async () => [live()], sideTimings: { pollMs: 5, openMs: 50, keyMs: 50, graceMs: 100, limitMs: 400 }, ...bg },
  });
  return new URL(hub.url);
}
const auth = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
function req(u: URL, method: string, p: string, body?: unknown, headers: Record<string, string> = auth) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: u.port, path: p, method, headers: { host: `127.0.0.1:${u.port}`, ...headers } }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => resolve({ status: res.statusCode!, body: b ? JSON.parse(b) : null }));
    });
    r.on('error', reject);
    r.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const URL_ = '/api/sessions/s1/side-questions';
const ask = (u: URL, question: unknown) => req(u, 'POST', URL_, { question });
const list = async (u: URL) => (await req(u, 'GET', URL_)).body.questions as SideQuestion[];
/** What Claude Code runs when a `/btw` (or a suggestion) ends. */
const stopHook = (text: string, over = {}) => sideAnswer({ session_id: 's1', agent_transcript_path: path.join(home, 'none.jsonl'), last_assistant_message: text, ...over });
const settled = async (u: URL) => vi.waitFor(async () => {
  const l = await list(u);
  expect(l[0].status).not.toBe('asking');
  return l;
}, { timeout: 3000 });

beforeEach(async () => {
  home = tmpDir('acc-side-');
  prevHome = process.env.AI_CHAT_CENTER_HOME;
  process.env.AI_CHAT_CENTER_HOME = home;
  logs = [];
  transcript = path.join(home, 't.jsonl');
  fs.writeFileSync(transcript, '');
  await register({ sessionId: 's1', transcriptPath: transcript, cwd: '/x', pid: 42, key: 'k'.repeat(32) });
});
afterEach(async () => {
  await hub?.close();
  hub = undefined;
  activeSides.clear();
  if (prevHome === undefined) delete process.env.AI_CHAT_CENTER_HOME;
  else process.env.AI_CHAT_CENTER_HOME = prevHome;
  await fsp.rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

/** Answers each question after a moment: the panel shows it and the hook runs. */
function answering(c: FakeClaude, a: string, hook: (a: string) => Promise<void> = stopHook) {
  c.onAsk = () => void setTimeout(() => void hook(a).then(() => c.panel && (c.panel.a = a)), 15);
  return c;
}

describe('asking', () => {
  for (const [name, status] of [['idle', 'idle'], ['working', 'busy']] as const) {
    it(`with Claude ${name}: typed, answered, stored, and the panel closed without Esc`, async () => {
      if (status === 'busy') await setBusy('s1');
      const c = answering(new FakeClaude(), 'It is **blue**.');
      const u = await start({ sideTerm: async () => c, listLive: async () => [live({ status })] });
      const r = await ask(u, 'which\ncolour?\x1b');
      expect(r.status).toBe(201);
      expect(r.body.question).toMatchObject({ status: 'asking', question: 'which colour?' });
      expect(await settled(u)).toEqual([expect.objectContaining({ status: 'answered', question: 'which colour?', answer: 'It is **blue**.' })]);
      expect(c.asked).toEqual(['which colour?']);
      expect(c.sent).toEqual([]);
      expect(c.panel).toBeNull();
      expect(c.closed).toBe(true);
      expect(c.keys).toEqual(['\x1b[200~/btw which colour? \x1b[201~', '\r', '\x18x']);
      expect(fs.existsSync(paths().sideAnswersDir('s1'))).toBe(false);
      expect(logs.join('\n')).not.toMatch(/colour|blue/);
    });
  }
  it('the answer makes the session list be built anew, after the request that asked has ended', async () => {
    const c = answering(new FakeClaude(), 'ok');
    const u = await start({ sideTerm: async () => c });
    await ask(u, 'q');
    invalidateSessions.mockClear();
    await vi.waitFor(() => expect(invalidateSessions).toHaveBeenCalled());
    expect((await listSides('s1'))[0].status).toBe('answered');
  });
  it('a side chat that lost the keys to a permission is hidden with /btw, once the prompt is free', async () => {
    const c = answering(new FakeClaude(), 'ok');
    const u = await start({ sideTerm: async () => c });
    const answer = c.onAsk;
    c.onAsk = (q) => {
      answer(q);
      setTimeout(() => (c.blurred = true), 15);
    };
    await ask(u, 'q');
    await vi.waitFor(async () => expect((await listSides('s1'))[0].status).toBe('answered'));
    expect(c.panel).toBeNull();
    expect(c.sent).toEqual([]);
  });
  it('nothing is typed at a permission that opened meanwhile, and the panel stays', async () => {
    const c = answering(new FakeClaude(), 'ok');
    const u = await start({ sideTerm: async () => c });
    const answer = c.onAsk;
    let before = 0;
    c.onAsk = (q) => {
      c.blurred = true;
      c.dialog = true;
      before = c.keys.length;
      answer(q);
    };
    await ask(u, 'q');
    await vi.waitFor(async () => expect((await listSides('s1'))[0].status).toBe('answered'));
    expect(c.panel).not.toBeNull();
    expect(c.keys.length).toBe(before);
  });
  it('the overlay is closed with Space', async () => {
    const c = answering(new FakeClaude(), 'ok');
    c.overlay = true;
    const u = await start({ sideTerm: async () => c });
    await ask(u, 'q');
    expect((await settled(u))[0]).toMatchObject({ status: 'answered', answer: 'ok' });
    expect(c.keys.at(-1)).toBe(' ');
    expect(c.panel).toBeNull();
  });
  it('a long question goes in pastes Claude Code keeps as text', async () => {
    const c = answering(new FakeClaude(), 'ok');
    const u = await start({ sideTerm: async () => c });
    const q = '👍 word'.repeat(125);
    await ask(u, q);
    await settled(u);
    expect(c.asked).toEqual([q]);
    for (const k of c.keys) expect(k.length).toBeLessThan(420);
  });
  it('a suggestion, a recap or a subagent that ends meanwhile is not the answer', async () => {
    const c = new FakeClaude();
    const real = path.join(home, 'agent.jsonl');
    fs.writeFileSync(real, '');
    c.onAsk = () => void (async () => {
      await stopHook('yes, a third about wind, then save all three to poem.txt');
      await stopHook('Blue', { agent_transcript_path: real });
      c.panel!.a = 'Blue';
      await new Promise((r) => setTimeout(r, 30));
      await stopHook('Blue');
    })();
    const u = await start({ sideTerm: async () => c });
    await ask(u, 'q');
    expect((await settled(u))[0]).toMatchObject({ status: 'answered', answer: 'Blue' });
  });
  it('without the hook, the row of the side chat in the transcript is the answer', async () => {
    const c = answering(new FakeClaude(), 'Green', async (a) => {
      const row = (question: string, answer: string, timestamp: string) => `${JSON.stringify({ timestamp, pluginRow: { plugin: 'cc-plugin-btw', name: 'state:kept', data: { key: 'chat', value: [{ question, answer }] } } })}\n`;
      fs.appendFileSync(transcript, row('q', 'old', '2020-01-01T00:00:00Z') + row('q', a, new Date(Date.now() + 1000).toISOString()) + row('other', 'x', new Date(Date.now() + 1000).toISOString()));
    });
    const u = await start({ sideTerm: async () => c });
    await ask(u, 'q');
    expect((await settled(u))[0]).toMatchObject({ status: 'answered', answer: 'Green' });
  });
  it('time limit: failed, the panel closed; the answer never handed over: says so', async () => {
    const c = new FakeClaude();
    const u = await start({ sideTerm: async () => c });
    await ask(u, 'q');
    expect((await settled(u))[0]).toMatchObject({ status: 'failed', reason: 'timeout' });
    expect(c.panel).toBeNull();
    const d = answering(new FakeClaude(), 'x', async () => {});
    c.closed = false;
    c.onAsk = d.onAsk = () => void setTimeout(() => (c.panel!.a = 'x'), 10);
    await ask(u, 'again');
    expect((await settled(u))[0]).toMatchObject({ status: 'failed', reason: 'not-received' });
  });
  it('one at a time, and no command is typed meanwhile', async () => {
    const type = vi.fn();
    const u = await start({ sideTerm: async () => new FakeClaude(), type });
    expect((await ask(u, 'q')).status).toBe(201);
    expect((await ask(u, 'q2')).body.code).toBe('side-running');
    expect((await req(u, 'POST', '/api/sessions/s1/command', { text: '/compact' })).status).toBe(409);
    expect(type).not.toHaveBeenCalled();
    await settled(u);
  });
  it('the command route still refuses a working session, and never types /btw itself', async () => {
    await setBusy('s1');
    const type = vi.fn();
    const u = await start({ type, listLive: async () => [live({ status: 'busy' })] });
    expect((await req(u, 'POST', '/api/sessions/s1/command', { text: '/compact' })).status).toBe(409);
    expect((await req(u, 'POST', '/api/sessions/s1/command', { text: '/btw hi' })).body.code).toBe('side-question');
    expect(type).not.toHaveBeenCalled();
  });
});

describe('refusals: nothing stored', () => {
  const refused = async (u: URL, code: string, question: unknown = 'q') => {
    const r = await ask(u, question);
    expect(r.body.code).toBe(code);
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await list(u)).toEqual([]);
    expect(await askOpen('s1')).toBe(false);
  };
  it('unsent text in the prompt stays there', async () => {
    const c = new FakeClaude();
    c.box = 'half a thought';
    await refused(await start({ sideTerm: async () => c }), 'input-not-empty');
    expect(c.keys).toEqual([]);
    expect(c.box).toBe('half a thought');
  });
  it('an open permission: on the list, on the screen, and one that opens while typing', async () => {
    const c = new FakeClaude();
    c.dialog = true;
    await refused(await start({ sideTerm: async () => c }), 'waiting');
    expect(c.keys).toEqual([]);
    await hub!.close();
    const sideTerm = vi.fn();
    await refused(await start({ sideTerm, listLive: async () => [live({ status: 'waiting' })] }), 'waiting');
    expect(sideTerm).not.toHaveBeenCalled();
    await hub!.close();
    const d = new FakeClaude();
    d.dialogOnType = true;
    await refused(await start({ sideTerm: async () => d }), 'waiting');
    expect(d.keys).not.toContain('\r');
    expect(d.box).toBe('');
  });
  it('a question waiting for its answer in the app', async () => {
    await putPending('s1', { toolUseId: 'toolu_1', questions: [{ question: 'q', header: 'h', multiSelect: false, options: [{ label: 'a', description: '' }, { label: 'b', description: '' }] }], createdAt: new Date().toISOString() } as never);
    await refused(await start({ sideTerm: async () => new FakeClaude() }), 'waiting');
  });
  it('a panel of the app\'s own, left by a hub that stopped, is known by its answer in the transcript', async () => {
    const c = answering(new FakeClaude(), 'ok');
    await addSide('s1', { id: '1', at: '2026-01-01T00:00:00Z', question: 'mine', status: 'failed', reason: 'interrupted' });
    fs.writeFileSync(transcript, `${JSON.stringify({ timestamp: '2026-01-01T00:01:00Z', pluginRow: { plugin: 'cc-plugin-btw', name: 'state:kept', data: { value: [{ question: 'mine', answer: 'a long answer' }] } } })}\n`);
    c.panel = { q: '(scrolled away)', a: 'a long answer' };
    const read = c.read.bind(c);
    c.read = async () => {
      const s = await read();
      return { rows: s.rows.filter((r) => !r.includes('scrolled')), solid: s.solid.filter((r) => !r.includes('scrolled')) };
    };
    const u = await start({ sideTerm: async () => c });
    expect((await ask(u, 'q')).status).toBe(201);
    await settled(u);
  });
  it('text that did not land: no Enter', async () => {
    const c = new FakeClaude();
    c.ignorePaste = true;
    await refused(await start({ sideTerm: async () => c }), 'not-typed');
    expect(c.keys).not.toContain('\r');
  });
  it('a panel someone left open; one of the app\'s own is closed first', async () => {
    const c = answering(new FakeClaude(), 'ok');
    c.panel = { q: 'theirs', a: 'an answer' };
    const u = await start({ sideTerm: async () => c });
    await refused(u, 'panel-open');
    expect(c.keys).toEqual([]);
    await addSide('s1', { id: '1', at: '2026-01-01T00:00:00Z', question: 'mine', answer: 'an answer', status: 'answered' });
    c.panel = { q: 'mine', a: 'an answer' };
    c.closed = false;
    expect((await ask(u, 'q')).status).toBe(201);
    expect(c.keys[0]).toBe('\x18x');
    expect((await settled(u))[0]).toMatchObject({ question: 'q', status: 'answered' });
  });
  it('terminal session, Windows, the terminal open in the app, ended, removed and unknown sessions', async () => {
    const sideTerm = vi.fn();
    await refused(await start({ sideTerm, listLive: async () => [live({ kind: 'interactive', bgId: undefined })] }), 'not-background');
    await hub!.close();
    await refused(await start({ sideTerm, platform: 'win32' }), 'windows');
    await hub!.close();
    const terminals = { isOpen: () => true, openSessions: () => [], closeAll: async () => {} } as unknown as TerminalManager;
    await refused(await start({ sideTerm, terminals }), 'terminal-open');
    await hub!.close();
    await markDisconnected('s1', 'exited');
    const u = await start({ sideTerm });
    await refused(u, 'session-disconnected');
    await markRemoved('s1');
    expect((await ask(u, 'q')).body.code).toBe('no-session');
    expect(sideTerm).not.toHaveBeenCalled();
  });
  it('empty, too long, not text, and a body past the limit', async () => {
    const u = await start({ sideTerm: vi.fn() });
    await refused(u, 'invalid-question', ' \n');
    await refused(u, 'invalid-question', 7);
    await refused(u, 'too-long', 'x'.repeat(1001));
    expect((await ask(u, 'x'.repeat(9000))).status).toBe(413);
  });
  it('the usual token and Origin checks', async () => {
    const u = await start({ sideTerm: vi.fn() });
    expect((await req(u, 'GET', URL_, undefined, {})).status).toBe(401);
    expect((await req(u, 'POST', URL_, { question: 'q' }, { ...auth, origin: 'http://evil.example' })).status).toBe(403);
  });
  it('an invalid session id never becomes a path', async () => {
    const u = await start();
    for (const s of ['..%2F..%2Fx', 'a%2Fb', '%00']) expect((await req(u, 'GET', `/api/sessions/${s}/side-questions`)).status).toBe(404);
    expect(() => paths().sideQuestionsFile('../x')).toThrow();
    expect(() => paths().sideAnswersDir('../x')).toThrow();
  });
});

describe('the list', () => {
  const entry = (n: number, over: Partial<SideQuestion> = {}): SideQuestion => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(), question: `q${n}`, answer: `a${n}`, status: 'answered', ...over });
  it('newest first, also for an ended session and after a restart; delete one and all', async () => {
    for (const n of [1, 2, 3]) await addSide('s1', entry(n));
    await markDisconnected('s1', 'exited');
    let u = await start();
    expect((await list(u)).map((q) => q.question)).toEqual(['q3', 'q2', 'q1']);
    expect((await req(u, 'DELETE', `${URL_}/${entry(2).id}`)).status).toBe(200);
    await hub!.close();
    u = await start();
    expect((await list(u)).map((q) => q.question)).toEqual(['q3', 'q1']);
    expect((await req(u, 'DELETE', URL_)).status).toBe(200);
    expect(await list(u)).toEqual([]);
    expect(fs.existsSync(paths().sideQuestionsFile('s1'))).toBe(false);
  });
  it('keeps the 50 newest, in a file only the owner reads', async () => {
    await Promise.all(Array.from({ length: 55 }, (_, n) => addSide('s1', entry(n))));
    const l = await listSides('s1');
    expect(l).toHaveLength(50);
    expect(l[0].question).toBe('q5');
    if (process.platform !== 'win32') expect(fs.statSync(paths().sideQuestionsFile('s1')).mode & 0o777).toBe(0o600);
  });
  it('a question cut short with its hub reads as not answered', async () => {
    const c = new FakeClaude();
    const u = await start({ sideTerm: async () => c, sideTimings: { pollMs: 5, limitMs: 60_000 } });
    await ask(u, 'q');
    await hub!.close();
    expect(c.panel).toBeNull();
    expect(await list(await start())).toEqual([expect.objectContaining({ status: 'failed', reason: 'interrupted' })]);
    // Stopped right after Enter, before Claude Code drew the panel.
    await hub!.close();
    const slow = new FakeClaude();
    const read = slow.read.bind(slow);
    let hidden = 5;
    slow.read = async () => {
      const p = slow.panel;
      if (p && hidden-- > 0) slow.panel = null;
      const s = await read();
      slow.panel = p;
      return s;
    };
    await ask(await start({ sideTerm: async () => slow, sideTimings: { pollMs: 5, limitMs: 60_000 } }), 'q');
    await hub!.close();
    expect(slow.panel).toBeNull();
    // A hub killed outright leaves the entry as it was.
    await addSide('s1', entry(9, { status: 'asking', answer: undefined, at: '2027-01-01T00:00:00Z' }));
    expect((await listSides('s1')).at(-1)).toMatchObject({ status: 'failed', reason: 'interrupted' });
  });
  it('deleting the question under way closes its panel and it does not come back', async () => {
    const c = new FakeClaude();
    const u = await start({ sideTerm: async () => c, sideTimings: { pollMs: 5, limitMs: 60_000 } });
    const { body } = await ask(u, 'q');
    await req(u, 'DELETE', `${URL_}/${body.question.id}`);
    await vi.waitFor(() => expect(c.closed).toBe(true));
    expect(c.panel).toBeNull();
    expect(await list(u)).toEqual([]);
  });
  it('the secrets are masked in the file, in the hand-over and in the answer', async () => {
    const secret = await installSecret();
    fs.writeFileSync(paths().token, TOKEN);
    const c = new FakeClaude();
    let handed: string[] = [];
    answering(c, `The key ${'k'.repeat(32)} and ${secret}, token ${TOKEN}`, async (a) => {
      await stopHook(a);
      handed = await candidates('s1');
    });
    const u = await start({ sideTerm: async () => c });
    await ask(u, `is ${TOKEN} mine?`);
    const [q] = await settled(u);
    expect(handed).toHaveLength(1);
    for (const text of [fs.readFileSync(paths().sideQuestionsFile('s1'), 'utf8'), JSON.stringify(q), handed[0]]) {
      expect(text).toContain('[redacted]');
      for (const s of [TOKEN, secret, 'k'.repeat(32)]) expect(text).not.toContain(s);
    }
  });
  it('goes with the session\'s data, and along to a copy', async () => {
    await addSide('s1', entry(1));
    await addSide('s1', entry(3));
    await register({ sessionId: 's2', transcriptPath: '/t2', cwd: '/x', pid: 1 });
    await addSide('s2', entry(2));
    await carryOver('s1', 's2');
    expect((await listSides('s2')).map((q) => q.question)).toEqual(['q1', 'q2', 'q3']);
    await openAsk('s1', Date.now() + 1000);
    await markDisconnected('s1', 'exited');
    await pruneRegistrations(-1);
    expect(fs.existsSync(paths().sideQuestionsFile('s1'))).toBe(false);
    expect(fs.existsSync(paths().sideAnswersDir('s1'))).toBe(false);
  });
  it('changes only its own field of the session in the list', async () => {
    fs.copyFileSync(path.join(FIX, 'transcript.jsonl'), transcript);
    const p = new ClaudeCodeProvider(async () => [live()], { isAlive: () => true });
    const before = (await p.listSessions()).connected[0];
    expect(before.lastEvent).toMatchObject({ kind: 'assistant', text: 'Hello.' });
    expect(before.agentsWorking).toBeUndefined();
    expect(before.state).toBe('idle');
    await addSide('s1', entry(1));
    // What a `/btw` leaves in the subagents folder is no subagent.
    const calls = path.join(subagentsDir(transcript, 's1'), 'model-calls');
    fs.mkdirSync(calls, { recursive: true });
    fs.writeFileSync(path.join(calls, 'calls.jsonl.record'), '{"attachment":{"type":"model_call","source":"fork"}}\n');
    p.invalidateSessions?.();
    const { sideQuestions, ...after } = (await p.listSessions()).connected[0];
    expect(sideQuestions).toEqual({ n: 1, rev: `${entry(1).id}:answered` });
    expect(after).toEqual(before);
    // A poll tells the open pages, so the card and the list read it again.
    const all = { connected: [before], others: [] } as never;
    expect(sessionsSignature({ connected: [{ ...before, sideQuestions }], others: [] } as never)).not.toBe(sessionsSignature(all));
    expect(await sideSummary('s2')).toBeNull();
  });
  it('its panel is not shown as something Claude asks, and a real permission still is', async () => {
    const p = new ClaudeCodeProvider(async () => [live({ status: 'waiting' })], { isAlive: () => true });
    const state = async () => {
      p.invalidateSessions?.();
      const s = (await p.listSessions()).connected[0];
      return [s.state, s.waitingKind];
    };
    markSidePanel('s1', true);
    expect(await state()).toEqual(['idle', undefined]);
    await setBusy('s1');
    expect(await state()).toEqual(['busy', undefined]);
    await setWaiting('s1', 'permission');
    expect(await state()).toEqual(['waiting', 'permission']);
    await clearWaiting('s1');
    markSidePanel('s1', false, Date.now() - 60_000);
    expect(await state()).toEqual(['waiting', 'permission']);
  });
});

describe('the SubagentStop hook', () => {
  const payload = (n: string) => ({ ...JSON.parse(fs.readFileSync(path.join(FIX, `${n}.json`), 'utf8')), session_id: 's1' });
  it('does nothing without a question under way, or after its limit', async () => {
    await sideAnswer(payload('hook-btw'));
    expect(fs.existsSync(path.join(home, 'side-answers'))).toBe(false);
    await openAsk('s1', Date.now() - 1);
    await sideAnswer(payload('hook-btw'));
    expect(await candidates('s1')).toEqual([]);
  });
  it('hands over the text, also from a session started with --agent', async () => {
    await openAsk('s1', Date.now() + 10_000);
    await sideAnswer(payload('hook-btw'));
    await sideAnswer(payload('hook-btw-agent-session'));
    expect((await candidates('s1')).sort()).toEqual(['AG1', 'SIDEONE **cat**']);
  });
  it('ignores a real subagent, another session and a broken input', async () => {
    await openAsk('s1', Date.now() + 10_000);
    await sideAnswer({ ...payload('hook-subagent'), agent_transcript_path: transcript });
    await sideAnswer({ ...payload('hook-btw'), session_id: 's2' });
    await sideAnswer({ ...payload('hook-btw'), session_id: '../s1' });
    await sideAnswer({ session_id: 's1' });
    await sideAnswer(null as never);
    expect(await candidates('s1')).toEqual([]);
  });
});

it('keptAnswer reads the captured row', async () => {
  const t = path.join(FIX, 'transcript.jsonl');
  const q = 'A short answer sentence, then a table with 3 rows about lighthouses, a python code block of 12 lines and a list of 20 items.';
  expect(await keptAnswer(t, q, 0)).toBe(fs.readFileSync(path.join(FIX, 'chat-answer.md'), 'utf8'));
  expect(await keptAnswer(t, q, Date.parse('2026-02-01'))).toBeNull();
  expect(await keptAnswer(t, 'other', 0)).toBeNull();
  expect(await keptAnswer('/nope', q, 0)).toBeNull();
});

it('openSideTerm renders the attach, dim cells apart, and columns of wide characters in line', async () => {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: vi.fn() });
  const spawn = vi.fn(() => child);
  const t = await openSideTerm('5e1b5e9b', { spawn: spawn as never, claude: () => '/c', script: () => '/s', platform: 'linux' });
  child.stdout.write('❯ \x1b[2mTry this\x1b[0m\r\n中│');
  await vi.waitFor(async () => expect((await t.read()).rows[1]).toBe('中 │'));
  const { rows, solid } = await t.read();
  expect([rows[0], solid[0]]).toEqual(['❯ Try this', '❯']);
  child.emit('close');
  await expect(t.read()).rejects.toThrow('ended');
  t.close();
});
