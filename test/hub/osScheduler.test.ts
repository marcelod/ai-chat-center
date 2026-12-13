import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir } from '../helpers/tmp.js';
import {
  cronLine,
  cronScheduler,
  cronWithout,
  detectOsScheduler,
  launchdPlist,
  launchdScheduler,
  schtasksArgs,
  systemdCalendar,
  systemdScheduler,
  systemdUnits,
  wakeRule,
  wakeScriptText,
  writeWakeScript,
  type CmdResult,
  type RunCmd,
} from '../../src/hub/scheduler/osScheduler.js';

// Spec 2026-12-12-scheduled-tasks: the system scheduler entries. Every command goes through a fake runner: the
// tests never touch the real crontab, systemd, launchd or Task Scheduler.

const ID = 'abc123def456';
const ok = (stdout = ''): CmdResult => ({ code: 0, stdout, stderr: '' });

function fakeRun(answer: (cmd: string, args: string[], input?: string) => CmdResult = () => ok()) {
  const calls: { cmd: string; args: string[]; input?: string }[] = [];
  const run: RunCmd = async (cmd, args, o = {}) => {
    calls.push({ cmd, args, ...(o.input !== undefined ? { input: o.input } : {}) });
    return answer(cmd, args, o.input);
  };
  return { run, calls };
}

describe('wake rule', () => {
  it('two minutes before the run, never before 00:00 of its day', () => {
    expect(wakeRule({ kind: 'daily' }, '08:07')).toEqual({ frequency: { kind: 'daily' }, hour: 8, minute: 5 });
    expect(wakeRule({ kind: 'daily' }, '09:00')).toEqual({ frequency: { kind: 'daily' }, hour: 8, minute: 58 });
    expect(wakeRule({ kind: 'monthly', day: 1 }, '00:01')).toEqual({ frequency: { kind: 'monthly', day: 1 }, hour: 0, minute: 0 });
  });
});

describe('systemd user timer', () => {
  it('calendar expressions', () => {
    expect(systemdCalendar({ frequency: { kind: 'daily' }, hour: 8, minute: 5 })).toBe('*-*-* 08:05:00');
    expect(systemdCalendar({ frequency: { kind: 'weekdays', days: [1, 5] }, hour: 17, minute: 58 })).toBe('Mon,Fri *-*-* 17:58:00');
    expect(systemdCalendar({ frequency: { kind: 'monthly', day: 1 }, hour: 9, minute: 58 })).toBe('*-*-01 09:58:00');
  });

  it('units run only the wake script with the id; quotes, backslashes and % are escaped', () => {
    const u = systemdUnits(ID, '/home/u/a "b"%\\c/wake.sh', { frequency: { kind: 'daily' }, hour: 8, minute: 5 });
    expect(u.service).toContain(`ExecStart="/bin/sh" "/home/u/a \\"b\\"%%\\\\c/wake.sh" ${ID}\n`);
    expect(u.timer).toContain('OnCalendar=*-*-* 08:05:00\nPersistent=true');
    expect(u.timer).toContain('WantedBy=timers.target');
  });

  it('install writes both units and enables the timer; list and remove find them', async () => {
    const home = tmpDir();
    const { run, calls } = fakeRun();
    const s = systemdScheduler({ run, home, script: '/s/wake.sh' });
    await s.install(ID, wakeRule({ kind: 'daily' }, '08:07'));
    const dir = path.join(home, '.config', 'systemd', 'user');
    expect(fs.readdirSync(dir).sort()).toEqual([`ai-chat-center-schedule-${ID}.service`, `ai-chat-center-schedule-${ID}.timer`]);
    expect(calls.map((c) => c.args.join(' '))).toEqual(['--user daemon-reload', `--user enable --now ai-chat-center-schedule-${ID}.timer`, `--user restart ai-chat-center-schedule-${ID}.timer`]);
    expect(calls.every((c) => c.cmd === 'systemctl')).toBe(true);
    expect(await s.list()).toEqual([ID]);
    calls.length = 0;
    await s.remove(ID);
    expect(fs.readdirSync(dir)).toEqual([]);
    expect(calls.map((c) => c.args.join(' '))).toEqual([`--user disable --now ai-chat-center-schedule-${ID}.timer`, '--user daemon-reload']);
    calls.length = 0;
    await s.remove(ID); // nothing there: no command
    expect(calls).toEqual([]);
  });

  it("lists only this hub's entries: another home's timer (a test hub) is never listed, so never tidied away", async () => {
    const home = tmpDir();
    const { run } = fakeRun();
    const OTHER = 'zzz999zzz999';
    await systemdScheduler({ run, home, script: '/other/home/bin/wake.sh' }).install(OTHER, wakeRule({ kind: 'daily' }, '08:07'));
    const s = systemdScheduler({ run, home, script: '/s/wake.sh' });
    await s.install(ID, wakeRule({ kind: 'daily' }, '08:07'));
    expect(await s.list()).toEqual([ID]);
  });

  it('a refused enable throws (the app then says the computer will not wake it)', async () => {
    const { run } = fakeRun((_c, a) => (a.includes('enable') ? { code: 1, stdout: '', stderr: 'Failed to connect to bus' } : ok()));
    await expect(systemdScheduler({ run, home: tmpDir(), script: '/s' }).install(ID, wakeRule({ kind: 'daily' }, '08:07'))).rejects.toThrow(/enable failed/);
  });

  it('refuses an id that is not one of ours', async () => {
    const s = systemdScheduler({ run: fakeRun().run, home: tmpDir(), script: '/s' });
    await expect(s.install('../../x', wakeRule({ kind: 'daily' }, '08:07'))).rejects.toThrow();
  });
});

describe('cron', () => {
  it('one line after a marker; the script quoted and % escaped', () => {
    expect(cronLine(ID, "/h/it's%/wake.sh", { frequency: { kind: 'weekdays', days: [1, 3] }, hour: 8, minute: 5 })).toBe(`5 8 * * 1,3 /bin/sh '/h/it'\\''s\\%/wake.sh' ${ID}`);
    expect(cronLine(ID, '/s', { frequency: { kind: 'monthly', day: 15 }, hour: 0, minute: 0 })).toBe(`0 0 15 * * /bin/sh '/s' ${ID}`);
  });

  it('install keeps the other lines, replaces its own; remove takes only its own', async () => {
    let tab = 'MAILTO=""\n0 1 * * * backup\n';
    const { run, calls } = fakeRun((_c, args, input) => {
      if (args[0] === '-l') return ok(tab);
      tab = input ?? '';
      return ok();
    });
    const s = cronScheduler({ run, script: '/s/wake.sh' });
    await s.install(ID, wakeRule({ kind: 'daily' }, '08:07'));
    await s.install(ID, wakeRule({ kind: 'daily' }, '09:00'));
    expect(tab).toBe(`MAILTO=""\n0 1 * * * backup\n# ai-chat-center-schedule ${ID}\n58 8 * * * /bin/sh '/s/wake.sh' ${ID}\n`);
    expect(await s.list()).toEqual([ID]);
    await s.remove(ID);
    expect(tab).toBe('MAILTO=""\n0 1 * * * backup\n');
    expect(calls.every((c) => c.cmd === 'crontab')).toBe(true);
  });

  it("lists only this hub's entries (the job runs its wake script)", async () => {
    const OTHER = 'zzz999zzz999';
    const tab = `# ai-chat-center-schedule ${OTHER}\n5 8 * * * /bin/sh '/other/wake.sh' ${OTHER}\n# ai-chat-center-schedule ${ID}\n5 8 * * * /bin/sh '/s/wake.sh' ${ID}\n`;
    const { run } = fakeRun(() => ok(tab));
    expect(await cronScheduler({ run, script: '/s/wake.sh' }).list()).toEqual([ID]);
  });

  it('no crontab yet counts as empty', async () => {
    let tab: string | null = null;
    const { run } = fakeRun((_c, args, input) => {
      if (args[0] === '-l') return tab === null ? { code: 1, stdout: '', stderr: 'no crontab for u' } : ok(tab);
      tab = input ?? '';
      return ok();
    });
    await cronScheduler({ run, script: '/s' }).install(ID, wakeRule({ kind: 'daily' }, '08:07'));
    expect(tab).toBe(`# ai-chat-center-schedule ${ID}\n5 8 * * * /bin/sh '/s' ${ID}\n`);
  });

  it('cronWithout leaves other marked entries', () => {
    const other = 'zzz999zzz999';
    const tab = `# ai-chat-center-schedule ${ID}\nA\n# ai-chat-center-schedule ${other}\nB\n`;
    expect(cronWithout(tab, ID)).toBe(`# ai-chat-center-schedule ${other}\nB\n`);
  });
});

describe('launchd', () => {
  it('a plist with one calendar interval per weekday, the script escaped', () => {
    const p = launchdPlist(ID, '/Users/a&b/wake.sh', { frequency: { kind: 'weekdays', days: [1, 5] }, hour: 8, minute: 5 });
    expect(p).toContain(`<string>com.ai-chat-center.schedule.${ID}</string>`);
    expect(p).toContain('<string>/Users/a&amp;b/wake.sh</string>');
    expect(p.match(/<key>Weekday<\/key>/g)).toHaveLength(2);
    expect(launchdPlist(ID, '/s', { frequency: { kind: 'monthly', day: 3 }, hour: 1, minute: 2 })).toContain('<key>Day</key><integer>3</integer><key>Hour</key><integer>1</integer><key>Minute</key><integer>2</integer>');
  });

  it('install boots it out and in for the user; remove boots it out and deletes it', async () => {
    const home = tmpDir();
    const { run, calls } = fakeRun();
    const s = launchdScheduler({ run, home, script: '/s', uid: 501 });
    await s.install(ID, wakeRule({ kind: 'daily' }, '08:07'));
    const file = path.join(home, 'Library', 'LaunchAgents', `com.ai-chat-center.schedule.${ID}.plist`);
    expect(fs.existsSync(file)).toBe(true);
    expect(calls.map((c) => `${c.cmd} ${c.args.join(' ')}`)).toEqual([`launchctl bootout gui/501/com.ai-chat-center.schedule.${ID}`, `launchctl bootstrap gui/501 ${file}`]);
    expect(await s.list()).toEqual([ID]);
    await s.remove(ID);
    expect(fs.existsSync(file)).toBe(false);
  });
});

describe('launchd: only its own entries', () => {
  it("another home's plist is not listed", async () => {
    const home = tmpDir();
    const { run } = fakeRun();
    await launchdScheduler({ run, home, script: '/other/wake.sh', uid: 501 }).install('zzz999zzz999', wakeRule({ kind: 'daily' }, '08:07'));
    const s = launchdScheduler({ run, home, script: '/s', uid: 501 });
    await s.install(ID, wakeRule({ kind: 'daily' }, '08:07'));
    expect(await s.list()).toEqual([ID]);
  });
});

describe('Task Scheduler (experimental)', () => {
  it('schtasks arguments per frequency, the script quoted inside /TR', () => {
    const daily = schtasksArgs(ID, 'C:\\Users\\A B\\.ai-chat-center\\bin\\wake.cmd', { frequency: { kind: 'daily' }, hour: 8, minute: 5 });
    expect(daily).toEqual(['/Create', '/F', '/TN', `AI Chat Center\\schedule-${ID}`, '/TR', `"C:\\Users\\A B\\.ai-chat-center\\bin\\wake.cmd" ${ID}`, '/SC', 'DAILY', '/ST', '08:05']);
    expect(schtasksArgs(ID, 'w', { frequency: { kind: 'weekdays', days: [0, 6] }, hour: 1, minute: 0 })).toContain('SUN,SAT');
    expect(schtasksArgs(ID, 'w', { frequency: { kind: 'monthly', day: 2 }, hour: 1, minute: 0 }).slice(6, 10)).toEqual(['/SC', 'MONTHLY', '/D', '2']);
  });
});

describe('detecting the scheduler', () => {
  it('Linux: systemd when systemctl --user answers, else cron, else none', async () => {
    const sd = fakeRun((c) => (c === 'systemctl' ? ok() : ok()));
    expect((await detectOsScheduler({ platform: 'linux', run: sd.run, script: '/s', home: tmpDir() }))?.kind).toBe('systemd');
    const cron = fakeRun((c) => (c === 'systemctl' ? { code: 1, stdout: '', stderr: 'no bus' } : { code: 1, stdout: '', stderr: 'no crontab for u' }));
    expect((await detectOsScheduler({ platform: 'linux', run: cron.run, script: '/s' }))?.kind).toBe('cron');
    const none = fakeRun(() => ({ code: null, stdout: '', stderr: 'ENOENT' }));
    expect(await detectOsScheduler({ platform: 'linux', run: none.run, script: '/s' })).toBeNull();
  });

  it('macOS launchd, Windows schtasks, without running anything', async () => {
    const f = fakeRun();
    expect((await detectOsScheduler({ platform: 'darwin', run: f.run, script: '/s', uid: 501 }))?.kind).toBe('launchd');
    expect((await detectOsScheduler({ platform: 'win32', run: f.run, script: 'w' }))?.kind).toBe('schtasks');
    expect(f.calls).toEqual([]);
  });
});

describe('the wake script', () => {
  it('POSIX: the hub environment, quoted, then exec node wake.mjs with the id', () => {
    const t = wakeScriptText({ platform: 'linux', node: '/usr/bin/node', wake: "/p/it's/dist/wake.mjs", env: { AI_CHAT_CENTER_HOME: '/tmp/x', PATH: '/a:/b', OTHER: 'no', AI_CHAT_CENTER_PORT: '' } });
    expect(t).toBe(
      "#!/bin/sh\n# AI Chat Center: wakes the app before a scheduled task (written by the app; changes are replaced).\nAI_CHAT_CENTER_HOME='/tmp/x'; export AI_CHAT_CENTER_HOME\nPATH='/a:/b'; export PATH\nexec '/usr/bin/node' '/p/it'\\''s/dist/wake.mjs' \"$1\"\n",
    );
    expect(t).not.toContain('OTHER');
  });

  it('Windows: set lines with % doubled, a value with " left out', () => {
    const t = wakeScriptText({ platform: 'win32', node: 'C:\\node.exe', wake: 'C:\\p\\wake.mjs', env: { PATH: 'C:\\a;%X%', AI_CHAT_CENTER_HOME: 'C:\\"bad' } });
    expect(t).toContain('set "PATH=C:\\a;%%X%%"\r\n');
    expect(t).not.toContain('bad');
    expect(t).toContain('"C:\\node.exe" "C:\\p\\wake.mjs" %1\r\n');
  });

  it('written 0700, only when it changed', async () => {
    const file = path.join(tmpDir(), 'bin', 'wake.sh');
    expect(await writeWakeScript(file, 'a')).toBe(true);
    expect(await writeWakeScript(file, 'a')).toBe(false);
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o700);
  });
});
