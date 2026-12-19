// The demo world: the hub (plugin/dist/hub.mjs) in the isolated environment of env.mjs, and fake Claude Code
// sessions played by this process. Each session is registered with the plugin's own hooks (hook.mjs /cc), its app
// messages are taken with the plugin's own waiter (waiter.mjs stop) and its questions go through ask.mjs, so the app
// sees what it sees in real use; only the model's side (the transcript lines, `claude agents`) is scripted.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DIST } from './env.mjs';
import { Transcript, projectSlug } from './transcript.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

export class World {
  constructor(d, { log = () => {} } = {}) {
    this.d = d;
    this.log = log;
    this.agents = [];
    /** sid → { spec, transcript, holder, onMessage } */
    this.sessions = new Map();
    this.children = new Set();
    this.hubPid = null;
    this.timers = [];
    this.busyLoop = false;
    this.writeAgents();
  }

  // ---- processes ----------------------------------------------------------------------------------------------

  /** A placeholder process for a session's claude: `sleep`, with argv[0] `claude` (the hub checks /proc/<pid>/cmdline). */
  holder() {
    const c = spawn('/usr/bin/sleep', ['86400'], { argv0: 'claude', stdio: 'ignore', env: this.d.env });
    this.children.add(c);
    c.on('exit', () => this.children.delete(c));
    return c;
  }

  runNode(script, args, input, { timeout = 30_000 } = {}) {
    return spawnSync(process.execPath, [path.join(DIST, script), ...args], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: this.d.env,
      cwd: this.d.home,
      timeout,
    });
  }

  async startHub() {
    const out = fs.openSync(path.join(this.d.root, 'hub.out'), 'a');
    const c = spawn(process.execPath, [path.join(DIST, 'hub.mjs')], { env: this.d.env, cwd: this.d.home, stdio: ['ignore', out, out] });
    this.hubChild = c;
    this.hubPid = c.pid;
    const hubJson = path.join(this.d.state, 'hub.json');
    for (let i = 0; i < 100; i++) {
      try {
        const h = JSON.parse(fs.readFileSync(hubJson, 'utf8'));
        if (h.pid === c.pid && fs.existsSync(path.join(this.d.state, 'token'))) break;
      } catch {
        /* not yet */
      }
      if (c.exitCode !== null) throw new Error(`the hub exited (${c.exitCode}); see ${path.join(this.d.root, 'hub.out')}`);
      await sleep(100);
    }
    this.token = fs.readFileSync(path.join(this.d.state, 'token'), 'utf8').trim();
    this.log(`hub pid ${c.pid} on port ${this.d.port}`);
  }

  /** The app's URL with the token: kept in memory and passed to Chrome only, never printed. */
  appUrl() {
    return `http://127.0.0.1:${this.d.port}/#token=${this.token}`;
  }

  api(method, p, body) {
    return new Promise((resolve, reject) => {
      const r = http.request(
        {
          host: '127.0.0.1',
          port: this.d.port,
          path: p,
          method,
          headers: { authorization: `Bearer ${this.token}`, origin: `http://127.0.0.1:${this.d.port}`, ...(body ? { 'content-type': 'application/json' } : {}) },
          timeout: 10_000,
        },
        (res) => {
          let b = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (b += c));
          res.on('end', () => {
            let json = null;
            try {
              json = JSON.parse(b);
            } catch {
              /* not JSON */
            }
            resolve({ status: res.statusCode, body: b, json });
          });
        },
      );
      r.on('timeout', () => r.destroy(new Error('timeout')));
      r.on('error', reject);
      r.end(body ? JSON.stringify(body) : undefined);
    });
  }

  hubLog() {
    try {
      return fs.readFileSync(path.join(this.d.state, 'logs', 'hub.log'), 'utf8');
    } catch {
      return '';
    }
  }

  // ---- `claude agents` ----------------------------------------------------------------------------------------

  writeAgents() {
    const f = path.join(this.d.world, 'agents.json');
    fs.writeFileSync(`${f}.tmp`, JSON.stringify(this.agents, null, 1));
    fs.renameSync(`${f}.tmp`, f);
  }

  agentOf(sid) {
    return this.agents.find((a) => a.sessionId === sid);
  }

  setAgent(sid, patch) {
    const a = this.agentOf(sid);
    if (!a) return;
    Object.assign(a, patch);
    for (const k of Object.keys(patch)) if (patch[k] === undefined) delete a[k];
    this.writeAgents();
  }

  // ---- sessions -----------------------------------------------------------------------------------------------

  /**
   * Adds a running session and connects it to the app (/cc). `spec`: { name, cwd, kind: 'interactive' | 'background',
   * bgId?, state?, status?, startedAgo? (ms), history?(t, ctx) }. `history` writes the earlier conversation; ctx.app(text, at)
   * gives the keyed block of an app message.
   */
  async addSession(spec) {
    const sid = spec.sessionId ?? crypto.randomUUID();
    const holder = this.holder();
    const kind = spec.kind ?? 'interactive';
    const agent = {
      pid: holder.pid,
      cwd: spec.cwd,
      kind,
      startedAt: Date.now() - (spec.startedAgo ?? 3600_000),
      sessionId: sid,
      name: spec.name,
      status: spec.status ?? 'idle',
      ...(kind === 'background' ? { id: spec.bgId ?? crypto.randomBytes(4).toString('hex'), state: spec.state ?? 'working' } : {}),
    };
    this.agents.push(agent);
    this.writeAgents();
    const file = path.join(this.d.configDir, 'projects', projectSlug(spec.cwd), `${sid}.jsonl`);
    const t = new Transcript({ file, sessionId: sid, cwd: spec.cwd, bg: kind === 'background', branch: spec.branch });
    const s = { sid, spec, t, holder, agent };
    this.sessions.set(sid, s);
    // Claude Code writes the /cc prompt before the hook runs.
    const ccAt = Math.min(Date.now() - 500, Date.now() - (spec.startedAgo ?? 3600_000) + 20_000);
    if (spec.ccFirst !== false) t.cc(ccAt);
    const r = this.runNode('hook.mjs', ['prompt-submit'], { session_id: sid, transcript_path: file, cwd: spec.cwd, prompt: '/cc' });
    if (r.status !== 0) throw new Error(`/cc failed for ${spec.name}: ${r.status} ${r.stderr}`);
    const reg = JSON.parse(fs.readFileSync(path.join(this.d.state, 'sessions', `${sid}.json`), 'utf8'));
    s.key = reg.key;
    if (spec.history) await spec.history(t, { app: (text) => this.block(s, text) });
    // The /cc turn and the history are over: no busy marker left (the Stop waiter clears it in real use).
    if (agent.status !== 'busy') this.clearBusy(sid);
    return s;
  }

  /** A keyed app message block, as the waiter prints it (only for the history written here). */
  block(s, text) {
    const esc = text.replace(/\[\/AI Chat Center message\]/g, '[\\/AI Chat Center message]');
    return `[AI Chat Center message id=${crypto.randomUUID()} key=${s.key}]\n${esc}\n[/AI Chat Center message]`;
  }

  setBusy(sid) {
    const f = path.join(this.d.state, 'busy', sid);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify({ at: new Date().toISOString() }));
  }

  clearBusy(sid) {
    fs.rmSync(path.join(this.d.state, 'busy', sid), { force: true });
  }

  /**
   * Plays a turn: `steps` is a list of { wait } (ms), { say }, { tool: [name, input, output] }, { ask: questions },
   * { state }, { status }. The session shows busy until the end.
   */
  async play(sid, steps) {
    const s = this.sessions.get(sid);
    const t = s.t;
    this.setAgent(sid, { status: 'busy' });
    this.setBusy(sid);
    let answers = null;
    for (const st of steps) {
      if (st.wait) await sleep(st.wait);
      if (st.say) t.say(st.say);
      if (st.tool) t.tool(...st.tool);
      if (st.toolStart) s.pendingTool = t.toolUse(st.toolStart[0], st.toolStart[1]);
      if (st.toolEnd !== undefined) t.result(s.pendingTool, st.toolEnd);
      if (st.state) this.setAgent(sid, { state: st.state });
      if (st.ask) answers = await this.ask(s, st.ask);
      if (st.then) await st.then(answers);
    }
    this.setAgent(sid, { status: 'idle' });
    this.clearBusy(sid);
    return answers;
  }

  /** An AskUserQuestion: the tool call goes in the transcript and ask.mjs waits for the app's answer. */
  async ask(s, questions) {
    const input = { questions };
    const id = s.t.toolUse('AskUserQuestion', input);
    this.setAgent(s.sid, { status: 'waiting' });
    const child = spawn(process.execPath, [path.join(DIST, 'ask.mjs'), 'pre-tool'], { env: this.d.env, cwd: this.d.home, stdio: ['pipe', 'pipe', 'pipe'] });
    this.children.add(child);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (c) => (out += c));
    child.stdin.end(JSON.stringify({ session_id: s.sid, tool_name: 'AskUserQuestion', tool_use_id: id, tool_input: input, transcript_path: s.t.file, cwd: s.spec.cwd }));
    await new Promise((r) => child.once('exit', r));
    this.children.delete(child);
    let answers = {};
    try {
      answers = JSON.parse(out).hookSpecificOutput.updatedInput.answers;
    } catch {
      this.log(`ask: no answer from the app (${out.slice(0, 200)})`);
    }
    this.setAgent(s.sid, { status: 'busy' });
    s.t.answered(id, questions, answers);
    return answers;
  }

  // ---- what the app sends ---------------------------------------------------------------------------------------

  /** Delivers the app messages waiting for `sid` with the plugin's Stop waiter; returns their texts. */
  deliver(sid) {
    const s = this.sessions.get(sid);
    const r = this.runNode('waiter.mjs', ['stop'], { session_id: sid, transcript_path: s.t.file, cwd: s.spec.cwd }, { timeout: 4000 });
    if (r.status !== 2 || !r.stderr) return null;
    s.t.appMessage(r.stderr.trimEnd());
    // The delivery wakes a turn: Claude Code runs the prompt hook with the block (it records the turn as the app's).
    this.runNode('hook.mjs', ['prompt-submit'], { session_id: sid, transcript_path: s.t.file, cwd: s.spec.cwd, prompt: r.stderr.trimEnd() });
    return [...r.stderr.matchAll(/\[AI Chat Center message id=[^\]]+\]\n([\s\S]*?)\n\[\/AI Chat Center message\]/g)].map((m) => m[1]);
  }

  /** Watches the inboxes and the fake claude's requests; calls the session's onMessage(texts) and onRequest(req). */
  startLoop({ onRequest } = {}) {
    this.onRequest = onRequest;
    const tick = async () => {
      if (this.stopped) return;
      try {
        for (const s of this.sessions.values()) {
          if (s.playing) continue;
          const dir = path.join(this.d.state, 'inbox', s.sid);
          let n = [];
          try {
            n = fs.readdirSync(dir).filter((f) => f.endsWith('.msg'));
          } catch {
            /* none */
          }
          if (!n.length) continue;
          const texts = this.deliver(s.sid);
          if (!texts) continue;
          this.log(`delivered to ${s.spec.name}: ${JSON.stringify(texts)}`);
          s.playing = true;
          Promise.resolve(s.onMessage ? s.onMessage(texts, s) : this.play(s.sid, [{ wait: 1500 }, { say: 'Done.' }]))
            .catch((e) => this.log(`play failed: ${e.stack}`))
            .finally(() => (s.playing = false));
        }
        const reqDir = path.join(this.d.world, 'requests');
        for (const f of fs.readdirSync(reqDir).filter((x) => x.endsWith('.json')).sort()) {
          const req = JSON.parse(fs.readFileSync(path.join(reqDir, f), 'utf8'));
          fs.rmSync(path.join(reqDir, f));
          this.log(`request ${JSON.stringify(req)}`);
          Promise.resolve(this.onRequest?.(req)).catch((e) => this.log(`request failed: ${e.stack}`));
        }
      } catch (e) {
        this.log(`loop: ${e.stack}`);
      }
      this.loopTimer = setTimeout(tick, 250);
    };
    tick();
  }

  // ---- cleanup ------------------------------------------------------------------------------------------------

  async close() {
    this.stopped = true;
    clearTimeout(this.loopTimer);
    if (this.hubChild && this.hubChild.exitCode === null) {
      this.hubChild.kill('SIGTERM');
      for (let i = 0; i < 50 && isAlive(this.hubPid); i++) await sleep(100);
      if (isAlive(this.hubPid)) this.hubChild.kill('SIGKILL');
    }
    for (const c of this.children) {
      try {
        c.kill('SIGKILL');
      } catch {
        /* gone */
      }
    }
    await sleep(200);
    const left = [this.hubPid, ...[...this.children].map((c) => c.pid)].filter((p) => p && isAlive(p));
    return left;
  }
}
