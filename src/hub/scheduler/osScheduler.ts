// The operating system's scheduler that wakes the hub before each scheduled run (spec 2026-12-12-scheduled-tasks):
// a systemd user timer or cron on Linux, launchd on macOS, Task Scheduler on Windows (experimental). An entry only
// runs the wake script (<state>/bin/wake.sh or wake.cmd) with the schedule id; the hub does the run. Every command is
// run without a shell through an injectable runner, so the tests never touch the real scheduler.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Frequency, OsSchedulerKind } from '../../shared/schedules.js';
import { isScheduleId } from '../../shared/schedules.js';

export type CmdResult = { code: number | null; stdout: string; stderr: string };
export type RunCmd = (cmd: string, args: string[], opts?: { input?: string }) => Promise<CmdResult>;

/** When an entry fires: the wall-clock times (run time minus the lead) and the days. */
export type WakeRule = { frequency: Frequency; hour: number; minute: number };

export interface OsScheduler {
  kind: OsSchedulerKind;
  /** Creates or replaces the entry of schedule `id`. Throws when the scheduler refuses. */
  install(id: string, rule: WakeRule): Promise<void>;
  /** Removes the entry of `id` (nothing when absent). */
  remove(id: string): Promise<void>;
  /** The ids of the entries this app made. */
  list(): Promise<string[]>;
}

/** Minutes before the run time the hub is woken (never before 00:00 of the run's day). */
export const WAKE_LEAD_MIN = 2;

export function wakeRule(frequency: Frequency, time: string): WakeRule {
  const [h, m] = time.split(':').map(Number);
  const at = Math.max(0, h * 60 + m - WAKE_LEAD_MIN);
  return { frequency, hour: Math.floor(at / 60), minute: at % 60 };
}

export const realRun: RunCmd = (cmd, args, opts = {}) =>
  new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let child;
    try {
      child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false });
    } catch (e) {
      return resolve({ code: null, stdout: '', stderr: (e as Error).message });
    }
    const timer = setTimeout(() => child.kill(), 30_000);
    child.stdout?.on('data', (d) => (stdout = (stdout + String(d)).slice(0, 256 * 1024)));
    child.stderr?.on('data', (d) => (stderr = (stderr + String(d)).slice(0, 8192)));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin?.end(opts.input ?? '');
  });

const pad = (n: number) => String(n).padStart(2, '0');
const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const fail = (what: string, r: CmdResult) => new Error(`${what} failed (${r.code ?? 'no exit code'}): ${(r.stderr || r.stdout).trim().split('\n')[0]?.slice(0, 200) ?? ''}`);

// ---- systemd (Linux) ------------------------------------------------------------------------------------------

const UNIT = (id: string) => `ai-chat-center-schedule-${id}`;
/** A value inside double quotes in a unit file: `\`, `"` escaped, `%` doubled (specifiers). */
const unitQuote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%')}"`;

export function systemdCalendar(r: WakeRule): string {
  const t = `${pad(r.hour)}:${pad(r.minute)}:00`;
  if (r.frequency.kind === 'daily') return `*-*-* ${t}`;
  if (r.frequency.kind === 'weekdays') return `${r.frequency.days.map((d) => DAY3[d]).join(',')} *-*-* ${t}`;
  return `*-*-${pad(r.frequency.day)} ${t}`;
}

export function systemdUnits(id: string, script: string, r: WakeRule, shell = '/bin/sh'): { service: string; timer: string } {
  const desc = `AI Chat Center: wake the app before scheduled task ${id}`;
  return {
    service: `[Unit]\nDescription=${desc}\n\n[Service]\nType=oneshot\nExecStart=${unitQuote(shell)} ${unitQuote(script)} ${id}\n`,
    timer: `[Unit]\nDescription=${desc}\n\n[Timer]\nOnCalendar=${systemdCalendar(r)}\nPersistent=true\nAccuracySec=1s\n\n[Install]\nWantedBy=timers.target\n`,
  };
}

export function systemdScheduler(o: { run: RunCmd; home: string; script: string }): OsScheduler {
  const dir = path.join(o.home, '.config', 'systemd', 'user');
  const ctl = (...a: string[]) => o.run('systemctl', ['--user', ...a]);
  return {
    kind: 'systemd',
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      const u = systemdUnits(id, o.script, rule);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, `${UNIT(id)}.service`), u.service, { mode: 0o644 });
      await fs.writeFile(path.join(dir, `${UNIT(id)}.timer`), u.timer, { mode: 0o644 });
      let r = await ctl('daemon-reload');
      if (r.code !== 0) throw fail('systemctl --user daemon-reload', r);
      r = await ctl('enable', '--now', `${UNIT(id)}.timer`);
      if (r.code !== 0) throw fail('systemctl --user enable', r);
      // A changed timer keeps its old next time until restarted.
      await ctl('restart', `${UNIT(id)}.timer`);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      const files = [`${UNIT(id)}.timer`, `${UNIT(id)}.service`].map((f) => path.join(dir, f));
      const present = (await Promise.all(files.map((f) => fs.stat(f).then(() => true, () => false)))).some(Boolean);
      if (!present) return;
      await ctl('disable', '--now', `${UNIT(id)}.timer`);
      for (const f of files) await fs.rm(f, { force: true });
      await ctl('daemon-reload');
    },
    async list() {
      let names: string[];
      try {
        names = await fs.readdir(dir);
      } catch {
        return [];
      }
      const ids = names.map((n) => /^ai-chat-center-schedule-([a-z0-9]{12})\.timer$/.exec(n)?.[1]).filter((x): x is string => !!x);
      // Only this hub's entries (the ones that run its wake script): another AI_CHAT_CENTER_HOME (a test hub) has its
      // own, and the hub's tidy-up removes every listed entry it has no schedule for.
      const mine = await Promise.all(ids.map((id) => fs.readFile(path.join(dir, `${UNIT(id)}.service`), 'utf8').then((t) => t.includes(unitQuote(o.script)), () => false)));
      return ids.filter((_, i) => mine[i]);
    },
  };
}

// ---- cron (Linux without systemd) ------------------------------------------------------------------------------

const CRON_MARK = '# ai-chat-center-schedule ';
/** A single-quoted shell word; `%` escaped (cron turns a bare one into a newline). */
const cronQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`.replace(/%/g, '\\%');

export function cronLine(id: string, script: string, r: WakeRule, shell = '/bin/sh'): string {
  const days = r.frequency.kind === 'weekdays' ? r.frequency.days.join(',') : '*';
  const dom = r.frequency.kind === 'monthly' ? String(r.frequency.day) : '*';
  return `${r.minute} ${r.hour} ${dom} * ${days} ${shell} ${cronQuote(script)} ${id}`;
}

/** The crontab without the entry of `id` (its marker line and the line after it). */
export function cronWithout(tab: string, id: string): string {
  const lines = tab.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === `${CRON_MARK}${id}`) {
      i++; // and its job line
      continue;
    }
    out.push(lines[i]);
  }
  return out.join('\n');
}

export function cronScheduler(o: { run: RunCmd; script: string }): OsScheduler {
  const read = async (): Promise<string> => {
    const r = await o.run('crontab', ['-l']);
    if (r.code === 0) return r.stdout;
    if (/no crontab/i.test(r.stderr + r.stdout)) return '';
    throw fail('crontab -l', r);
  };
  const write = async (tab: string) => {
    const body = tab.replace(/\n*$/, '\n');
    const r = await o.run('crontab', ['-'], { input: body === '\n' ? '' : body });
    if (r.code !== 0) throw fail('crontab -', r);
  };
  return {
    kind: 'cron',
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      const tab = cronWithout(await read(), id).replace(/\n*$/, '');
      await write(`${tab ? `${tab}\n` : ''}${CRON_MARK}${id}\n${cronLine(id, o.script, rule)}\n`);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      const tab = await read();
      if (!tab.split('\n').includes(`${CRON_MARK}${id}`)) return;
      await write(cronWithout(tab, id));
    },
    async list() {
      // Only this hub's entries: the job line after the marker runs its wake script.
      const lines = (await read()).split('\n');
      const mine = cronQuote(o.script);
      return lines.map((l, i) => (l.startsWith(CRON_MARK) && lines[i + 1]?.includes(mine) ? l.slice(CRON_MARK.length) : '')).filter((x) => isScheduleId(x));
    },
  };
}

// ---- launchd (macOS) -------------------------------------------------------------------------------------------

const LABEL = (id: string) => `com.ai-chat-center.schedule.${id}`;
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function launchdPlist(id: string, script: string, r: WakeRule): string {
  const at = (extra: string) => `    <dict>${extra}<key>Hour</key><integer>${r.hour}</integer><key>Minute</key><integer>${r.minute}</integer></dict>\n`;
  const intervals =
    r.frequency.kind === 'daily'
      ? at('')
      : r.frequency.kind === 'weekdays'
        ? r.frequency.days.map((d) => at(`<key>Weekday</key><integer>${d}</integer>`)).join('')
        : at(`<key>Day</key><integer>${r.frequency.day}</integer>`);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n` +
    `<plist version="1.0">\n<dict>\n  <key>Label</key><string>${LABEL(id)}</string>\n` +
    `  <key>ProgramArguments</key>\n  <array><string>/bin/sh</string><string>${xml(script)}</string><string>${id}</string></array>\n` +
    `  <key>StartCalendarInterval</key>\n  <array>\n${intervals}  </array>\n</dict>\n</plist>\n`
  );
}

export function launchdScheduler(o: { run: RunCmd; home: string; script: string; uid: number }): OsScheduler {
  const dir = path.join(o.home, 'Library', 'LaunchAgents');
  const file = (id: string) => path.join(dir, `${LABEL(id)}.plist`);
  const domain = `gui/${o.uid}`;
  return {
    kind: 'launchd',
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      await fs.mkdir(dir, { recursive: true });
      await o.run('launchctl', ['bootout', `${domain}/${LABEL(id)}`]); // not loaded yet: fine
      await fs.writeFile(file(id), launchdPlist(id, o.script, rule), { mode: 0o644 });
      const r = await o.run('launchctl', ['bootstrap', domain, file(id)]);
      if (r.code !== 0) throw fail('launchctl bootstrap', r);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      if (!(await fs.stat(file(id)).then(() => true, () => false))) return;
      await o.run('launchctl', ['bootout', `${domain}/${LABEL(id)}`]);
      await fs.rm(file(id), { force: true });
    },
    async list() {
      let names: string[];
      try {
        names = await fs.readdir(dir);
      } catch {
        return [];
      }
      const ids = names.map((n) => /^com\.ai-chat-center\.schedule\.([a-z0-9]{12})\.plist$/.exec(n)?.[1]).filter((x): x is string => !!x);
      // Only this hub's entries (the ones that run its wake script).
      const mine = await Promise.all(ids.map((id) => fs.readFile(file(id), 'utf8').then((t) => t.includes(`<string>${xml(o.script)}</string>`), () => false)));
      return ids.filter((_, i) => mine[i]);
    },
  };
}

// ---- Task Scheduler (Windows, experimental) -------------------------------------------------------------------

const TASK = (id: string) => `AI Chat Center\\schedule-${id}`;
const WIN_DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function schtasksArgs(id: string, script: string, r: WakeRule): string[] {
  const when =
    r.frequency.kind === 'daily'
      ? ['/SC', 'DAILY']
      : r.frequency.kind === 'weekdays'
        ? ['/SC', 'WEEKLY', '/D', r.frequency.days.map((d) => WIN_DAYS[d]).join(',')]
        : ['/SC', 'MONTHLY', '/D', String(r.frequency.day)];
  // The documented form for a path with spaces: /TR "\"C:\path with spaces\wake.cmd\" arg".
  return ['/Create', '/F', '/TN', TASK(id), '/TR', `"${script}" ${id}`, ...when, '/ST', `${pad(r.hour)}:${pad(r.minute)}`];
}

export function schtasksScheduler(o: { run: RunCmd; script: string }): OsScheduler {
  return {
    kind: 'schtasks',
    async install(id, rule) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      const r = await o.run('schtasks', schtasksArgs(id, o.script, rule));
      if (r.code !== 0) throw fail('schtasks /Create', r);
    },
    async remove(id) {
      if (!isScheduleId(id)) throw new Error('invalid schedule id');
      await o.run('schtasks', ['/Delete', '/F', '/TN', TASK(id)]);
    },
    async list() {
      const r = await o.run('schtasks', ['/Query', '/FO', 'CSV', '/NH']);
      if (r.code !== 0) return [];
      const ids = new Set<string>();
      for (const m of r.stdout.matchAll(/AI Chat Center\\schedule-([a-z0-9]{12})/g)) ids.add(m[1]);
      return [...ids];
    },
  };
}

// ---- Choosing one ----------------------------------------------------------------------------------------------

export interface DetectOptions {
  platform?: NodeJS.Platform;
  run?: RunCmd;
  /** The user's home folder (where systemd and launchd keep their files). */
  home?: string;
  /** The wake script the entries run. */
  script: string;
  uid?: number;
}

/** The scheduler of this system, or null when none is usable (the schedules then run only while the hub is up). */
export async function detectOsScheduler(o: DetectOptions): Promise<OsScheduler | null> {
  const platform = o.platform ?? process.platform;
  const run = o.run ?? realRun;
  const home = o.home ?? os.homedir();
  if (platform === 'win32') return schtasksScheduler({ run, script: o.script });
  if (platform === 'darwin') return launchdScheduler({ run, home, script: o.script, uid: o.uid ?? process.getuid?.() ?? 501 });
  const sd = await run('systemctl', ['--user', 'show-environment']);
  if (sd.code === 0) return systemdScheduler({ run, home, script: o.script });
  const cr = await run('crontab', ['-l']);
  if (cr.code === 0 || /no crontab/i.test(cr.stderr + cr.stdout)) return cronScheduler({ run, script: o.script });
  return null;
}

// ---- The wake script --------------------------------------------------------------------------------------------

/** The variables a wake carries from the hub that wrote it (the state folder, the port, PATH for node and claude). */
export const WAKE_ENV = ['AI_CHAT_CENTER_HOME', 'AI_CHAT_CENTER_PORT', 'AI_CHAT_CENTER_NO_UPDATE_CHECK', 'PATH'] as const;

const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The text of wake.sh (POSIX) or wake.cmd (Windows). Values a batch file cannot hold safely are left out. */
export function wakeScriptText(o: { platform: NodeJS.Platform; node: string; wake: string; env: NodeJS.ProcessEnv }): string {
  const vars = WAKE_ENV.flatMap((k) => (typeof o.env[k] === 'string' && o.env[k] !== '' && !/[\r\n\0]/.test(o.env[k]!) ? [[k, o.env[k]!] as const] : []));
  if (o.platform === 'win32') {
    const lines = ['@echo off', 'rem AI Chat Center: wakes the app before a scheduled task (written by the app; changes are replaced).'];
    // `set "K=V"`: the quotes keep & | < > ^ literal; only % needs doubling, and a value with " is left out.
    for (const [k, v] of vars) if (!v.includes('"')) lines.push(`set "${k}=${v.replace(/%/g, '%%')}"`);
    lines.push(`"${o.node}" "${o.wake}" %1`);
    return `${lines.join('\r\n')}\r\n`;
  }
  const lines = ['#!/bin/sh', '# AI Chat Center: wakes the app before a scheduled task (written by the app; changes are replaced).'];
  for (const [k, v] of vars) lines.push(`${k}=${shQuote(v)}; export ${k}`);
  lines.push(`exec ${shQuote(o.node)} ${shQuote(o.wake)} "$1"`);
  return `${lines.join('\n')}\n`;
}

export const wakeScriptPath = (stateHome: string, platform: NodeJS.Platform) => path.join(stateHome, 'bin', platform === 'win32' ? 'wake.cmd' : 'wake.sh');

/** Writes the wake script when its text changed (0700). */
export async function writeWakeScript(file: string, text: string): Promise<boolean> {
  try {
    if ((await fs.readFile(file, 'utf8')) === text) return false;
  } catch {
    /* missing */
  }
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, text, { mode: 0o700 });
  await fs.rename(tmp, file);
  await fs.chmod(file, 0o700).catch(() => {});
  return true;
}
