#!/usr/bin/env node
// The demo runner, inside the sandbox of sandbox.mjs (it refuses to run outside it). Builds the fake world, starts
// the hub and headless Chrome, and takes the screenshots and clips for the landing page into /tmp/out.
//
//   capture.mjs serve [--lang en|pt-BR] [--secs N]   keep the demo up to look around (DevTools port in /tmp/demo/devtools.json)
//   capture.mjs shots [--lang …] [--only a,b]        screenshots (light and dark) into /tmp/out/screenshots[/pt-BR]
//   capture.mjs clips [--lang …] [--only a,b]        clips into /tmp/out/video[/pt-BR]
// Run shots and clips as two invocations: each starts from a fresh world (the question would be asked twice otherwise).
import fs from 'node:fs';
import path from 'node:path';
import { createEnv } from './env.mjs';
import { World, sleep } from './world.mjs';
import { scenario, makeProjects } from './scenario.mjs';
import { launchChrome, Page } from './cdp.mjs';
import { SHOTS, CLIPS } from './shots.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0];
if (!['serve', 'shots', 'clips'].includes(cmd)) {
  console.error('usage: capture.mjs serve|shots|clips [--lang en|pt-BR] [--only names]');
  process.exit(2);
}
const opt = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : def;
};
const lang = opt('--lang', 'en');
const only = opt('--only')?.split(',');
const OUT = '/tmp/out';
const log = (m) => console.log(`[demo] ${m}`);

const d = createEnv({ lang });
const world = new World(d, { log });
const sc = scenario(lang);
let chrome = null;
let exitCode = 0;

/** Text that must never be on a captured page: the token, and anything of the machine outside the sandbox. */
function forbidden() {
  return [world.token, 'mdiniz', '/tmp/demo', '/opt/node', 'ai-chat-center-demo', 'devbox'].filter(Boolean);
}

async function setup() {
  const trust = makeProjects(d.home, d.env);
  fs.writeFileSync(path.join(d.configDir, '.claude.json'), JSON.stringify({ projects: trust }, null, 1));
  fs.writeFileSync(
    path.join(d.state, 'usage.json'),
    JSON.stringify({ fiveHour: { usedPercentage: 34, resetsAt: new Date(Date.now() + 2.4 * 3600_000).toISOString() }, sevenDay: { usedPercentage: 21, resetsAt: new Date(Date.now() + 4 * 86400_000).toISOString() }, updatedAt: new Date().toISOString() }),
  );
  await world.startHub();
  const hubLog = world.hubLog();
  const using = /claude: using (\S+)/.exec(hubLog)?.[1];
  log(`hub log: claude: using ${using}`);
  if (using !== path.join(d.bin, 'claude')) throw new Error(`the hub is not using the fake claude (${using})`);

  for (const spec of sc.order) {
    const s = await world.addSession(spec);
    spec.sid = s.sid;
    if (spec.onMessage) s.onMessage = () => spec.onMessage(world, s);
    if (spec.background) await world.api('PUT', `/api/sessions/${s.sid}/background`, spec.background);
    if (spec.waiting) world.runNode('hook.mjs', ['notification'], { session_id: s.sid, hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Claude needs your permission to use Bash', cwd: spec.cwd, transcript_path: s.t.file });
    if (spec.status === 'busy') world.setBusy(s.sid);
    await sleep(150);
  }
  // inventory-service keeps working while the demo runs.
  const inv = world.sessions.get(sc.inventory.sid);
  let tick = 0;
  world.ticker = setInterval(() => {
    const a = sc.inventory.ticker[tick++ % sc.inventory.ticker.length];
    inv.t.tool(...a);
  }, 7000);

  for (const s of sc.schedules) {
    const r = await world.api('POST', '/api/schedules', {
      name: s.name,
      prompt: s.prompt,
      cwd: s.cwd,
      frequency: s.frequency,
      time: s.time,
      mode: 'auto',
      maxMinutes: 30,
      keepRuns: 10,
      askMissed: true,
      notify: true,
    });
    if (r.status !== 201) throw new Error(`schedule "${s.name}": ${r.status} ${r.body.slice(0, 200)}`);
    s.id = r.json.schedule.id;
    if (s.paused) await world.api('POST', `/api/schedules/${s.id}/pause`);
  }

  world.startLoop({ onRequest: (req) => onRequest(req) });
  // One run of the first schedule, so its card shows a last run.
  await world.api('POST', `/api/schedules/${sc.schedules[0].id}/run`);
  for (let i = 0; i < 80; i++) {
    const r = await world.api('GET', '/api/schedules');
    if (JSON.stringify(r.json).includes('"done"')) break;
    await sleep(500);
  }
}

/** What the fake claude asked for: a new background session ("+", a schedule), or stop / respawn / rm. */
async function onRequest(req) {
  if (req.action === 'start') {
    const name = req.name || `${path.basename(req.cwd)}-${req.id.slice(0, 4)}`;
    const s = await world.addSession({ name, cwd: req.cwd, kind: 'background', bgId: req.id, state: 'working', status: 'idle', startedAgo: 1000, ccFirst: true });
    s.onMessage = async (texts) => {
      world.setAgent(s.sid, { state: 'working' });
      const steps = req.name === sc.schedules[0].name ? sc.scheduleRun : sc.started.steps;
      await world.play(s.sid, steps.filter((x) => !x.state));
      world.setAgent(s.sid, { state: 'done' });
      return texts;
    };
    world.lastStarted = s;
  } else if (req.action === 'stop' || req.action === 'rm') {
    const a = world.agents.find((x) => x.id === req.id);
    if (a) {
      delete a.pid;
      a.state = 'done';
      if (req.action === 'rm') world.agents.splice(world.agents.indexOf(a), 1);
      world.writeAgents();
    }
  }
}

async function openApp() {
  chrome = await launchChrome({ profile: d.chrome, env: d.env });
  fs.writeFileSync(path.join(d.root, 'devtools.json'), JSON.stringify({ port: chrome.port }));
  const page = await Page.open(chrome.port);
  await page.viewport(1440, 900, 1);
  return page;
}

const ctx = () => ({ world, sc, d, lang, OUT, log, forbidden, sleep });

try {
  await setup();
  const page = await openApp();
  if (cmd === 'serve') {
    await page.goto(world.appUrl());
    log(`serving: hub on 127.0.0.1:${d.port}, Chrome DevTools port in /tmp/demo/devtools.json`);
    const secs = Number(opt('--secs', '1800'));
    await new Promise((r) => {
      const t = setTimeout(r, secs * 1000);
      process.on('SIGTERM', () => (clearTimeout(t), r()));
      process.on('SIGINT', () => (clearTimeout(t), r()));
    });
  }
  if (cmd === 'shots') {
    for (const shot of SHOTS) if (!only || only.includes(shot.name)) await shot.run(page, ctx());
  }
  if (cmd === 'clips') {
    for (const clip of CLIPS) if (!only || only.includes(clip.name)) await clip.run(page, ctx());
  }
} catch (e) {
  console.error(e.stack ?? e);
  exitCode = 1;
} finally {
  clearInterval(world.ticker);
  if (chrome) {
    chrome.child.kill('SIGTERM');
    await sleep(500);
  }
  const left = await world.close();
  if (left.length) log(`still running: ${left.join(', ')}`);
  fs.writeFileSync(path.join(d.root, 'calls.copy.log'), fs.existsSync(path.join(d.world, 'calls.log')) ? fs.readFileSync(path.join(d.world, 'calls.log')) : '');
  process.exit(exitCode);
}
