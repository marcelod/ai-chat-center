#!/usr/bin/env node
// The demo's stand-in for the `claude` CLI (scripts/demo). It never runs a model: it answers what the hub asks from
// the demo world folder ($DEMO_WORLD, baked into the bin/claude wrapper by env.mjs) and leaves requests there for
// the demo runner (world.mjs), which plays the sessions. Every call is logged to $DEMO_WORLD/calls.log.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const world = process.env.DEMO_WORLD;
const argv = process.argv.slice(2);
if (!world || !path.isAbsolute(world)) {
  process.stdout.write('fake claude: DEMO_WORLD is not set\n');
  process.exit(1);
}
fs.appendFileSync(path.join(world, 'calls.log'), `${new Date().toISOString()} claude ${JSON.stringify(argv)} cwd=${process.cwd()}\n`);

const readAgents = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(world, 'agents.json'), 'utf8'));
  } catch {
    return [];
  }
};
const request = (r) => {
  const id = r.id ?? crypto.randomBytes(4).toString('hex');
  const file = path.join(world, 'requests', `${Date.now()}-${crypto.randomBytes(3).toString('hex')}.json`);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ ...r, id, at: Date.now() }));
  fs.renameSync(`${file}.tmp`, file);
  return id;
};

const [cmd, ...rest] = argv;
if (cmd === 'agents') {
  const all = rest.includes('--all');
  // Without --all: the running sessions and the parked "Needs input" ones, as the real one lists them.
  const list = readAgents().filter((a) => all || typeof a.pid === 'number' || a.state === 'blocked');
  process.stdout.write(`${JSON.stringify(list)}\n`);
} else if (cmd === '--bg') {
  const nameAt = rest.indexOf('-n');
  const name = nameAt >= 0 ? rest[nameAt + 1] : undefined;
  const id = request({ action: 'start', cwd: process.cwd(), name, args: rest });
  process.stdout.write(`Started a background session\n${id}\n`);
} else if (cmd === 'stop' || cmd === 'respawn' || cmd === 'rm') {
  request({ action: cmd, id: rest[0] });
  process.stdout.write(`${cmd}: ${rest[0]}\n`);
} else if (cmd === 'logs') {
  process.stdout.write('Working on it…\n');
} else if (cmd === 'plugin' && rest[0] === 'list') {
  // The enabled plugins, for the start templates of the "+" dialog: none unless the world has some.
  const file = path.join(world, 'plugins.json');
  process.stdout.write(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '[]\n');
} else if (cmd === 'plugin') {
  process.stdout.write('{}\n');
} else if (cmd === '--version' || cmd === '-v') {
  process.stdout.write('2.1.347 (Claude Code)\n');
} else {
  process.stdout.write(`fake claude: "${cmd ?? ''}" is not part of the demo\n`);
  process.exit(1);
}
