// The demo environment as seen inside the sandbox of sandbox.mjs: HOME is /home/dev (the only folder under /home),
// the demo's own files are in /tmp/demo, the repository is mounted read-only at /opt/ai-chat-center and Node at
// /opt/node. On top of the sandbox, the environment is built from scratch here, the app's state folder, the Claude
// config dir and the port are the demo's own, and a fake `claude` (plus no-op `systemctl` / `crontab`) comes first
// on an absolute PATH.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = path.join(REPO, 'plugin', 'dist');

const shQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * Creates the tree:
 *   /home/dev                  HOME (projects/, .claude/ = the Claude config dir)
 *   <root>/state               AI_CHAT_CENTER_HOME
 *   <root>/bin                 fake claude, systemctl, crontab (first on PATH)
 *   <root>/world               the fake Claude Code's state (agents.json, requests/, calls.log)
 *   <root>/chrome              Chrome's profile
 */
export function createEnv({ root = '/tmp/demo', home = '/home/dev', port = 7811, lang = 'en' } = {}) {
  const d = {
    root,
    home,
    state: path.join(root, 'state'),
    bin: path.join(root, 'bin'),
    world: path.join(root, 'world'),
    chrome: path.join(root, 'chrome'),
    port: Number(port),
  };
  if (process.env.AI_CHAT_CENTER_DEMO_SANDBOX !== '1') throw new Error('run the demo through scripts/demo/sandbox.mjs');
  if (fs.existsSync('/home') && fs.readdirSync('/home').some((n) => n !== path.basename(home))) throw new Error('not in the demo sandbox: /home has other users');
  d.configDir = path.join(d.home, '.claude');
  for (const p of [d.home, d.state, d.bin, d.world, d.chrome, d.configDir, path.join(d.world, 'requests')]) fs.mkdirSync(p, { recursive: true });

  // The fake claude: a sh wrapper with everything baked in (the hub strips CLAUDE_* variables from its children).
  const node = process.execPath;
  fs.writeFileSync(
    path.join(d.bin, 'claude'),
    `#!/bin/sh\nDEMO_WORLD=${shQuote(d.world)}; export DEMO_WORLD\nexec ${shQuote(node)} ${shQuote(path.join(REPO, 'scripts', 'demo', 'fake-claude.mjs'))} "$@"\n`,
    { mode: 0o755 },
  );
  // The schedules install a systemd user timer or a cron entry by these names. The sandbox hides the user's bus, but
  // these answer "done" and only log their arguments anyway. They read their stdin to the end: the hub writes to it,
  // and a command that exits first makes that write fail with EPIPE, which ends the hub.
  for (const name of ['systemctl', 'crontab']) {
    fs.writeFileSync(path.join(d.bin, name), `#!/bin/sh\ncat > /dev/null\necho "${name} $*" >> ${shQuote(path.join(d.world, 'calls.log'))}\nexit 0\n`, { mode: 0o755 });
  }

  // The app's settings: no browser window from /cc, the app may answer questions, no update check.
  fs.writeFileSync(path.join(d.state, 'config.json'), JSON.stringify({ language: lang, openWindow: false, answersFromApp: true, checkUpdates: false }), { mode: 0o600 });

  const env = {
    HOME: d.home,
    USER: 'dev',
    LOGNAME: 'dev',
    SHELL: '/bin/sh',
    LANG: lang === 'pt-BR' ? 'pt_BR.UTF-8' : 'en_US.UTF-8',
    TZ: process.env.TZ || 'UTC',
    TERM: 'xterm-256color',
    XDG_CONFIG_HOME: path.join(d.home, '.config'),
    XDG_DATA_HOME: path.join(d.home, '.local', 'share'),
    XDG_CACHE_HOME: path.join(d.home, '.cache'),
    XDG_STATE_HOME: path.join(d.home, '.local', 'state'),
    XDG_RUNTIME_DIR: path.join(root, 'run'),
    CLAUDE_CONFIG_DIR: d.configDir,
    AI_CHAT_CENTER_HOME: d.state,
    AI_CHAT_CENTER_PORT: String(d.port),
    TMPDIR: path.join(root, 'tmp'),
    PATH: [d.bin, path.dirname(node), '/usr/bin', '/bin'].join(':'),
  };
  for (const k of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'XDG_RUNTIME_DIR', 'TMPDIR']) fs.mkdirSync(env[k], { recursive: true, mode: 0o700 });
  d.env = env;
  return d;
}
