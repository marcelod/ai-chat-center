// Runs the long-conversation benchmark in a headless Chrome (spec 2026-12-01-perf-long-chat).
//   cd ui && npx vite build --config perf/vite.config.ts && (npx vite preview --config perf/vite.config.ts &)
//   node perf/run.mjs 1600 4000
// CHROME=/path/to/chrome to pick the browser, BASE=http://127.0.0.1:4399 the page. Prints one JSON line per size.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sizes = process.argv.slice(2).map(Number);
if (sizes.length === 0) sizes.push(1600, 4000);
const runs = Number(process.env.RUNS ?? 5);
const port = 9333;
const base = process.env.BASE ?? 'http://127.0.0.1:4399';
const profile = mkdtempSync(join(tmpdir(), 'acc-bench-'));
const chrome = spawn(
  process.env.CHROME ?? 'google-chrome',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1280,900', 'about:blank'],
  { stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) {
    await sleep(200);
    targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => undefined);
  }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg.result);
  });
  const send = (method, params = {}) =>
    new Promise((r) => {
      pending.set(++id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
  for (const n of sizes) {
    await send('Page.navigate', { url: `${base}/?n=${n}&runs=${runs}` });
    for (let i = 0; i < 600; i++) {
      await sleep(500);
      const r = await send('Runtime.evaluate', { expression: `location.search === '?n=${n}&runs=${runs}' ? JSON.stringify(window.__bench ?? null) : 'null'`, returnByValue: true });
      const v = JSON.parse(r?.result?.value ?? 'null');
      if (v) {
        delete v.raw;
        console.log(JSON.stringify(v));
        break;
      }
    }
  }
  ws.close();
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
