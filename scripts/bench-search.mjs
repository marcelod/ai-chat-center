// Benchmark of the search across conversations (spec 2026-12-01-perf-search) on this machine's real
// transcripts, read-only. It never touches the running hub nor ~/.ai-chat-center: registrations go to a
// temporary AI_CHAT_CENTER_HOME that points at the newest transcripts under ~/.claude/projects.
//   node scripts/bench-search.mjs [sessions=15] [active=5] [query ...]
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [nArg, activeArg, ...queries] = process.argv.slice(2);
const N = Number(nArg ?? 15);
const ACTIVE = Number(activeArg ?? 5);
const QUERIES = queries.length ? queries : ['commit', 'plugin/dist', 'ação', 'busca', 'xyzzy-not-found'];

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'acc-bench-'));
process.env.AI_CHAT_CENTER_HOME = path.join(tmp, 'home');

const entry = path.join(tmp, 'entry.ts');
await fs.writeFile(
  entry,
  `export { ClaudeCodeProvider } from ${JSON.stringify(path.join(root, 'src/hub/provider.ts'))};
export * from ${JSON.stringify(path.join(root, 'src/hub/search.ts'))};
export { register, markDisconnected } from ${JSON.stringify(path.join(root, 'src/core/registry.ts'))};`,
);
const out = path.join(tmp, 'bench.mjs');
await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  logLevel: 'error',
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
const hub = await import(pathToFileURL(out).href);
const { ClaudeCodeProvider, searchAll, register, markDisconnected } = hub;

// The newest transcripts (main sessions only, not subagents).
const projects = path.join(os.homedir(), '.claude', 'projects');
const files = [];
for (const d of await fs.readdir(projects)) {
  let names = [];
  try {
    names = await fs.readdir(path.join(projects, d));
  } catch {
    continue;
  }
  for (const n of names) {
    if (!n.endsWith('.jsonl')) continue;
    const p = path.join(projects, d, n);
    const st = await fs.stat(p);
    files.push({ p, sid: n.slice(0, -6), size: st.size, mtime: st.mtimeMs });
  }
}
files.sort((a, b) => b.mtime - a.mtime);
const chosen = files.slice(0, N);
let total = 0;
for (const [i, f] of chosen.entries()) {
  total += f.size;
  await register({ sessionId: f.sid, transcriptPath: f.p, cwd: os.tmpdir(), pid: i < ACTIVE ? process.pid : null });
  if (i >= ACTIVE) await markDisconnected(f.sid, 'exited');
}
console.log(
  `${chosen.length} conversations (${ACTIVE} active), ${(total / 1e6).toFixed(0)} MB of transcripts; ` +
    `largest ${(Math.max(...chosen.map((f) => f.size)) / 1e6).toFixed(1)} MB`,
);

const live = chosen.slice(0, ACTIVE).map((f) => ({ sessionId: f.sid, pid: process.pid, status: 'idle', cwd: os.tmpdir() }));
const provider = new ClaudeCodeProvider(async () => live, { isAlive: () => true });
await provider.poll(); // the hub has polled before any search: active readers are warm

const ms = (t0) => (performance.now() - t0).toFixed(0).padStart(5);
for (const q of QUERIES) {
  const times = [];
  let hits = 0;
  for (let k = 0; k < 5; k++) {
    const t0 = performance.now();
    const found = await searchAll(provider, q);
    times.push(ms(t0));
    hits = found.length;
    // BENCH_DUMP=<file>: the hits, to compare two versions of the search (contains message text: keep local).
    if (process.env.BENCH_DUMP) await fs.appendFile(process.env.BENCH_DUMP, JSON.stringify({ q, k, found }) + '\n');
  }
  console.log(`${q.padEnd(18)} hits=${String(hits).padStart(2)}  first=${times[0]} ms  repeats=${times.slice(1).join(' ')} ms`);
}
const t0 = performance.now();
for (let k = 0; k < 5; k++) await provider.listSessions();
console.log(`listSessions alone: ${((performance.now() - t0) / 5).toFixed(0)} ms per call`);
if (hub.searchCacheStats) {
  const c = hub.searchCacheStats();
  console.log(`search cache: ${c.sessions} ended conversations, ${(c.bytes / 1e6).toFixed(1)} MB counted`);
}
console.log(`heap used ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB`);
await fs.rm(tmp, { recursive: true, force: true });
