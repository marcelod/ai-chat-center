#!/usr/bin/env node
// Runs the demo (capture.mjs) inside a bubblewrap sandbox, so nothing of the real account can show up in the media
// or be touched by the demo:
//   - /home is empty but for /home/dev (a fresh folder): the real ~/.claude, ~/.ai-chat-center, ~/.local/bin/claude
//     and every real project are not there at all;
//   - /tmp is private, /run/user is hidden (no session bus: nothing reaches the user's systemd or desktop);
//   - its own pid namespace (every process the demo starts ends with it) and host name, a passwd that names the
//     user `dev`, an environment built from scratch;
//   - the repository is mounted read-only at /opt/ai-chat-center, Node at /opt/node, the media folder at /tmp/out.
// The network is shared: the hub listens on 127.0.0.1:<port> (7811 by default) and Chrome on a DevTools port.
//
// Usage: node scripts/demo/sandbox.mjs --out <media folder> [--work /tmp/ai-chat-center-demo] -- <capture.mjs args>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MARK = '.ai-chat-center-demo';

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const own = dash >= 0 ? argv.slice(0, dash) : argv;
const inner = dash >= 0 ? argv.slice(dash + 1) : [];
const opt = (name, def) => {
  const i = own.indexOf(name);
  return i >= 0 ? own[i + 1] : def;
};
const out = opt('--out');
if (!out) {
  console.error('usage: node scripts/demo/sandbox.mjs --out <media folder> [--work <dir under /tmp>] -- <capture.mjs args>');
  process.exit(2);
}
const work = path.resolve(opt('--work', '/tmp/ai-chat-center-demo'));
if (!work.startsWith('/tmp/')) throw new Error('--work must be under /tmp');
if (fs.existsSync(work)) {
  if (!fs.existsSync(path.join(work, MARK))) throw new Error(`${work} exists and is not a demo folder: not touching it`);
  fs.rmSync(work, { recursive: true, force: true });
}
const dirs = { home: path.join(work, 'home-dev'), run: path.join(work, 'run') };
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(work, MARK), 'AI Chat Center demo work folder (scripts/demo). Safe to delete.\n');
fs.writeFileSync(path.join(work, 'passwd'), `root:x:0:0:root:/root:/bin/sh\ndev:x:${process.getuid()}:${process.getgid()}:Dev:/home/dev:/bin/sh\n`);
fs.writeFileSync(path.join(work, 'group'), `root:x:0:\ndev:x:${process.getgid()}:\n`);
const outDir = path.resolve(out);
fs.mkdirSync(outDir, { recursive: true });
const nodePrefix = path.dirname(path.dirname(process.execPath));

const args = [
  '--dev-bind', '/', '/',
  '--tmpfs', '/home',
  '--bind', dirs.home, '/home/dev',
  '--tmpfs', '/root',
  '--tmpfs', '/tmp',
  '--bind', dirs.run, '/tmp/demo',
  '--bind', outDir, '/tmp/out',
  '--tmpfs', '/run/user',
  '--tmpfs', '/opt',
  ...(fs.existsSync('/opt/google') ? ['--ro-bind', '/opt/google', '/opt/google'] : []),
  '--ro-bind', REPO, '/opt/ai-chat-center',
  '--ro-bind', nodePrefix, '/opt/node',
  '--ro-bind', path.join(work, 'passwd'), '/etc/passwd',
  '--ro-bind', path.join(work, 'group'), '/etc/group',
  '--unshare-pid',
  '--proc', '/proc',
  '--unshare-uts',
  '--hostname', 'devbox',
  '--die-with-parent',
  '--clearenv',
  '--setenv', 'HOME', '/home/dev',
  '--setenv', 'USER', 'dev',
  '--setenv', 'PATH', '/opt/node/bin:/usr/bin:/bin',
  '--setenv', 'TZ', process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  '--setenv', 'AI_CHAT_CENTER_DEMO_SANDBOX', '1',
  '--chdir', '/home/dev',
  '/opt/node/bin/node', '/opt/ai-chat-center/scripts/demo/capture.mjs', ...inner,
];
const child = spawn('/usr/bin/bwrap', args, { stdio: 'inherit' });
const stop = () => child.kill('SIGTERM');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
