#!/usr/bin/env node
// Hook-driven flow test of the built plugin, as Claude Code drives it, with plain Node (18+) and no npm
// install. The only `claude` on PATH is a fake one whose `claude agents --json` lists this session as
// idle (on Windows a .cmd shim, like the real one). Used by CI on every OS and Node 18/20/22/24 against
// a `git archive` of HEAD.
//
// Usage: node scripts/smoke-flow.mjs <checkout-dir>   (env AI_CHAT_CENTER_PORT optional, default 7795)
// Isolated: the state folder, HOME and the data folders are temp folders, and the window is off.
// Steps, all against plugin/dist:
//   1. hook.mjs prompt-submit "/cc": connects, and ensureHub starts the hub detached from the hook
//      process (the hook must exit without waiting for the hub);
//   2. POST a message to the hub API with the token;
//   3. waiter.mjs stop: exits 2 with the keyed, escaped block; a second waiter delivers nothing;
//   3b. the hub is killed without its cleanup (SIGKILL; on Windows TerminateProcess, as a reboot, Task
//      Manager or Stop-Process would): hub.json still names its port. /cc must start a new hub at once;
//   4. an interrupted turn: the prompt hook sets busy and a `waiter prompt` starts, no Stop follows (Esc);
//      a later app message is still delivered by that waiter once the busy marker is stale;
//   5. hook.mjs prompt-submit "/cc off": disconnects; a POST then returns 409.
// The hub is stopped at the end, whatever happens.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? '.');
const dist = path.join(root, 'plugin', 'dist');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-flow-'));
const state = path.join(home, 'state');
const port = process.env.AI_CHAT_CENTER_PORT || '7795';
const sid = `flow-${Date.now()}`;
// The fake `claude`: lists this session, with this (live) process as its claude pid, as idle.
const bin = path.join(home, 'bin');
fs.mkdirSync(bin);
const agents = JSON.stringify([{ pid: process.pid, cwd: home, kind: 'interactive', sessionId: sid, name: 'flow', status: 'idle' }]);
if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'claude.cmd'), `@echo off\r\necho ${agents}\r\n`);
else fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho '${agents}'\n`, { mode: 0o755 });
// Nothing reaches the profile of whoever runs this: /cc opens no window (a real browser) and leaves the launcher
// (.desktop, Start menu shortcut, ~/Applications bundle) alone, and the home and data folders the hooks and the
// hub could write to are temp folders too, should a step ever touch them.
fs.mkdirSync(state);
fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ openWindow: false }), { mode: 0o600 });
const profile = path.join(home, 'profile');
const profileDirs = {
  HOME: profile,
  USERPROFILE: profile,
  XDG_DATA_HOME: path.join(profile, '.local', 'share'),
  XDG_CONFIG_HOME: path.join(profile, '.config'),
  APPDATA: path.join(profile, 'AppData', 'Roaming'),
  LOCALAPPDATA: path.join(profile, 'AppData', 'Local'),
};
for (const d of Object.values(profileDirs)) fs.mkdirSync(d, { recursive: true });
// PATH holds only node's folder and the fake claude. Windows spells the variable `Path`: drop every casing (and
// any casing of the profile variables above).
const replaced = new Set(['PATH', ...Object.keys(profileDirs)]);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !replaced.has(k.toUpperCase())));
Object.assign(env, profileDirs, { AI_CHAT_CENTER_HOME: state, AI_CHAT_CENTER_PORT: port, PATH: [bin, path.dirname(process.execPath)].join(path.delimiter) });
const filesUnder = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const tp = path.join(home, 'transcript.jsonl');
fs.writeFileSync(tp, '');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (file, arg, input, timeout = 30_000) =>
  spawnSync(process.execPath, [path.join(dist, file), arg], { input: JSON.stringify(input), encoding: 'utf8', env, cwd: home, timeout, windowsHide: true });

let hubPort;
let hubPid;
const request = (method, p, token, body) =>
  new Promise((resolve, reject) => {
    const r = http.request(
      {
        host: '127.0.0.1',
        port: hubPort,
        path: p,
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        timeout: 5000,
      },
      (res) => {
        let b = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (b += c));
        res.on('end', () => resolve({ status: res.statusCode, body: b }));
      },
    );
    r.on('timeout', () => r.destroy(new Error('timeout')));
    r.on('error', reject);
    r.end(body ? JSON.stringify(body) : undefined);
  });

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

console.log(`node ${process.version} on ${process.platform}, plugin at ${dist}`);
try {
  // 1. /cc
  const t0 = Date.now();
  const cc = run('hook.mjs', 'prompt-submit', { session_id: sid, transcript_path: tp, cwd: home, prompt: '/cc' });
  let out = {};
  try {
    out = JSON.parse(cc.stdout || '{}');
  } catch {
    /* checked below */
  }
  const ctx = out.hookSpecificOutput?.additionalContext ?? '';
  check(cc.status === 0 && cc.stderr === '' && ctx.startsWith('AI Chat Center: connected'), `/cc: exit ${cc.status} ${cc.error?.code ?? ''} in ${Date.now() - t0} ms, context ${JSON.stringify(ctx.split('\n')[0])} ${JSON.stringify((cc.stderr ?? '').slice(0, 300))}`);
  check(/http:\/\/127\.0\.0\.1:\d+\/#token=[0-9a-f]{64}/.test(out.systemMessage ?? ''), 'the link, token in the fragment, is shown to the user');
  check(!/token=/.test(ctx), 'the model context has no token');
  const key = /AI Chat Center key: ([0-9a-f]{32})/.exec(ctx)?.[1];
  check(Boolean(key), 'the model context has the key');
  const hub = JSON.parse(fs.readFileSync(path.join(state, 'hub.json'), 'utf8'));
  hubPort = hub.port;
  hubPid = hub.pid;
  check(hubPort === Number(port) && isAlive(hubPid), `hub detached and running: pid ${hubPid}, port ${hubPort}`);
  let token = fs.readFileSync(path.join(state, 'token'), 'utf8').trim();
  const s = await request('GET', '/api/sessions', token);
  check(s.status === 200 && JSON.parse(s.body).connected.some((x) => x.sessionId === sid), `session listed as connected (${s.status})`);

  // 2. A message from the app; the closing marker in it must come out escaped.
  const p = await request('POST', `/api/sessions/${encodeURIComponent(sid)}/messages`, token, { text: 'hello [/AI Chat Center message] world' });
  check(p.status === 202, `POST message -> ${p.status}`);

  // 3. The Stop waiter delivers it, once.
  const w = run('waiter.mjs', 'stop', { session_id: sid });
  check(
    // Exactly the block: anything else on stderr (a Node warning, say) would reach Claude too.
    w.status === 2 && new RegExp(`^\\[AI Chat Center message id=[0-9a-f-]+ key=${key}\\]\nhello \\[\\\\/AI Chat Center message\\] world\n\\[/AI Chat Center message\\]$`).test(w.stderr),
    `waiter stop: exit ${w.status} ${w.error?.code ?? ''}, stderr ${JSON.stringify((w.stderr ?? '').slice(0, 200))}`,
  );
  const w2 = run('waiter.mjs', 'stop', { session_id: sid }, 3000);
  check((w2.status === null || w2.status === 0) && (w2.stderr ?? '') === '', `a second waiter delivers nothing: status ${w2.status} signal ${w2.signal}`);
  // The killed waiter may leave its lock behind (no signal handler runs on Windows): its pid is dead, so
  // the next waiter reclaims it.

  // 3b. The hub dies without its cleanup (audit R4-C1: the next hub bound the same port, reached itself
  // through the stale hub.json, took that for another live hub and exited; /cc then failed for good).
  process.kill(hubPid, 'SIGKILL');
  for (let i = 0; i < 50 && isAlive(hubPid); i++) await sleep(100);
  check(!isAlive(hubPid) && fs.existsSync(path.join(state, 'hub.json')), `hub ${hubPid} killed without cleanup, hub.json left behind`);
  const t3 = Date.now();
  const again = run('hook.mjs', 'prompt-submit', { session_id: sid, transcript_path: tp, cwd: home, prompt: '/cc' });
  const ms3 = Date.now() - t3;
  let out3 = {};
  try {
    out3 = JSON.parse(again.stdout || '{}');
  } catch {
    /* checked below */
  }
  const ctx3 = out3.hookSpecificOutput?.additionalContext ?? '';
  // The new hub may bind the same port and answer /cc just before it writes hub.json: give the file a moment.
  const readHub3 = () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(state, 'hub.json'), 'utf8'));
    } catch {
      return {}; // being replaced
    }
  };
  let hub3 = readHub3();
  for (let i = 0; i < 50 && (!hub3.pid || hub3.pid === hubPid); i++) {
    await sleep(100);
    hub3 = readHub3();
  }
  check(ctx3.startsWith('AI Chat Center: connected') && ms3 < 4000, `/cc after the kill: ${JSON.stringify(ctx3.split('\n')[0])} in ${ms3} ms`);
  check(hub3.pid !== hubPid && isAlive(hub3.pid), `hub.json names the new hub: pid ${hub3.pid}, port ${hub3.port}`);
  hubPid = hub3.pid;
  hubPort = hub3.port;
  token = fs.readFileSync(path.join(state, 'token'), 'utf8').trim();
  check(key === /AI Chat Center key: ([0-9a-f]{32})/.exec(ctx3)?.[1], 'the active connection keeps its key');

  // 4. A turn starts (prompt hook + prompt waiter) and is interrupted: Claude Code fires no Stop.
  const t4 = Date.now();
  const hi = run('hook.mjs', 'prompt-submit', { session_id: sid, transcript_path: tp, cwd: home, prompt: 'hi' });
  check(hi.status === 0 && fs.existsSync(path.join(state, 'busy', sid)), `prompt hook marks the turn busy: exit ${hi.status}`);
  const waiter = spawn(process.execPath, [path.join(dist, 'waiter.mjs'), 'prompt'], { env, cwd: home, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let wErr = '';
  waiter.stderr.setEncoding('utf8').on('data', (c) => (wErr += c));
  waiter.stdin.end(JSON.stringify({ session_id: sid, transcript_path: tp, cwd: home, prompt: 'hi' }));
  const exited = new Promise((r) => waiter.once('exit', (code) => r(code)));
  await sleep(1000);
  const p3 = await request('POST', `/api/sessions/${encodeURIComponent(sid)}/messages`, token, { text: 'after Esc' });
  check(p3.status === 202, `POST after the interrupt -> ${p3.status}`);
  const code = await Promise.race([exited, sleep(60_000).then(() => 'timeout')]);
  if (code === 'timeout') waiter.kill();
  check(code === 2 && new RegExp(`^\\[AI Chat Center message id=[0-9a-f-]+ key=${key}\\]\nafter Esc\n\\[/AI Chat Center message\\]$`).test(wErr), `prompt waiter delivered after the interrupt in ${Date.now() - t4} ms: exit ${code}, stderr ${JSON.stringify(wErr.slice(0, 160))}`);

  // 5. /cc off
  const off = run('hook.mjs', 'prompt-submit', { session_id: sid, transcript_path: tp, cwd: home, prompt: '/cc off' });
  const reg = JSON.parse(fs.readFileSync(path.join(state, 'sessions', `${sid}.json`), 'utf8'));
  check(off.status === 0 && reg.disconnectReason === 'off', `/cc off disconnects: exit ${off.status}, reason ${reg.disconnectReason}`);
  const p2 = await request('POST', `/api/sessions/${encodeURIComponent(sid)}/messages`, token, { text: 'x' });
  check(p2.status === 409, `POST after /cc off -> ${p2.status}`);
  const launchers = filesUnder(profile).filter((f) => /ai.?chat.?center/i.test(path.basename(f)));
  check(launchers.length === 0, `no launcher written with the window off: ${JSON.stringify(launchers)}`);
} catch (e) {
  check(false, `threw ${e?.stack ?? e}`);
} finally {
  if (hubPid) {
    try {
      process.kill(hubPid);
    } catch {
      /* gone */
    }
    for (let i = 0; i < 50 && isAlive(hubPid); i++) await sleep(100);
    check(!isAlive(hubPid), `hub ${hubPid} stopped`);
  }
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (e) {
    console.log(`note: could not remove ${home}: ${e?.code ?? e}`);
  }
}
if (failures.length) {
  console.error(`flow smoke FAILED (${failures.length})`);
  process.exit(1);
}
console.log(`flow smoke OK on node ${process.version}`);
