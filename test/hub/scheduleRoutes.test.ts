import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHub } from '../../src/hub/server.js';
import type { Provider } from '../../src/hub/provider.js';
import { tmpDir } from '../helpers/tmp.js';
import { folderTrusted, scheduleFolder } from '../../src/hub/scheduler/folderCheck.js';
import { readSchedules } from '../../src/core/schedules.js';
import type { OsScheduler } from '../../src/hub/scheduler/osScheduler.js';
import { wake } from '../../src/hooks/wake.js';

// Spec 2026-12-12-scheduled-tasks: the schedule routes behind the token, the folder rules and the wake entry.

const TOKEN = 'b'.repeat(64);
let home: string;
let userHome: string;
let proj: string;
let hub: Awaited<ReturnType<typeof createHub>> | undefined;
const installed = new Map<string, unknown>();

const provider: Provider = {
  listSessions: async () => ({ connected: [], others: [] }),
  events: async () => [],
  poll: async () => [],
  send: async () => ({ id: 'm1' }),
};
const os: OsScheduler = {
  kind: 'cron',
  install: async (id, r) => void installed.set(id, r),
  remove: async (id) => void installed.delete(id),
  list: async () => [...installed.keys()],
};

beforeEach(() => {
  home = tmpDir('acc-sroutes-');
  process.env.AI_CHAT_CENTER_HOME = home;
  userHome = fs.realpathSync.native(tmpDir('acc-suser-'));
  proj = path.join(userHome, 'proj');
  fs.mkdirSync(proj);
  installed.clear();
});
afterEach(async () => {
  await hub?.close();
  hub = undefined;
});

async function start() {
  hub = await createHub({
    provider,
    token: TOKEN,
    port: 0,
    staticDir: path.join(home, 'nope'),
    pollMs: 20,
    bg: { home: userHome, listLive: async () => [], start: async () => ({ ok: true, bgId: 'cccc0001' }), manage: async () => ({ ok: true }) },
    schedules: { osScheduler: async () => os, writeWake: async () => {}, timezone: () => 'UTC' },
  });
  return new URL(hub.url);
}

function req(u: URL, p: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: u.port, path: p, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${u.port}`, ...o.headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null });
      });
    });
    r.on('error', reject);
    r.end(o.body);
  });
}
const json = { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
const draft = (o: Record<string, unknown> = {}) => ({
  name: 'Changelog',
  prompt: 'Read it',
  cwd: proj,
  frequency: { kind: 'weekdays', days: [1, 5] },
  time: '08:07',
  mode: 'auto',
  maxMinutes: 30,
  keepRuns: 32,
  askMissed: true,
  notify: true,
  ...o,
});

describe('schedule routes', () => {
  it('need the token', async () => {
    const u = await start();
    expect((await req(u, '/api/schedules')).status).toBe(401);
    expect((await req(u, '/api/schedules', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft()) })).status).toBe(401);
  });

  it('create, list, pause, resume, run now, delete', async () => {
    const u = await start();
    const made = await req(u, '/api/schedules', { method: 'POST', headers: json, body: JSON.stringify(draft()) });
    expect(made.status).toBe(201);
    const id = made.body.schedule.id;
    expect(installed.has(id)).toBe(true);
    const list = await req(u, '/api/schedules', { headers: json });
    expect(list.body).toMatchObject({ osScheduler: 'cron', maxKeepRuns: 200 });
    expect(list.body.schedules[0]).toMatchObject({ id, name: 'Changelog', mode: 'auto', runs: [] });
    expect((await req(u, `/api/schedules/${id}/pause`, { method: 'POST', headers: json })).body.schedule.paused).toBe(true);
    expect(installed.has(id)).toBe(false);
    expect((await req(u, `/api/schedules/${id}/resume`, { method: 'POST', headers: json })).body.schedule.paused).toBe(false);
    const run = await req(u, `/api/schedules/${id}/run`, { method: 'POST', headers: json });
    expect(run.status).toBe(202);
    await hub!.scheduler!.settled();
    expect((await req(u, `/api/schedules/${id}/run`, { method: 'POST', headers: json })).body.code).toBe('busy');
    const changed = await req(u, `/api/schedules/${id}`, { method: 'PUT', headers: json, body: JSON.stringify(draft({ name: 'Other' })) });
    expect(changed.body.schedule.name).toBe('Other');
    expect((await req(u, `/api/schedules/${id}`, { method: 'DELETE', headers: json })).status).toBe(200);
    expect(await readSchedules()).toEqual([]);
    expect((await req(u, `/api/schedules/${id}`, { method: 'DELETE', headers: json })).status).toBe(404);
  });

  it('a bad draft names its fields; the home folder and a folder outside are refused', async () => {
    const u = await start();
    const bad = await req(u, '/api/schedules', { method: 'POST', headers: json, body: JSON.stringify(draft({ time: '25:00', mode: 'bypassPermissions' })) });
    expect(bad).toMatchObject({ status: 400, body: { code: 'invalid', fields: ['time', 'mode'] } });
    expect((await req(u, '/api/schedules', { method: 'POST', headers: json, body: JSON.stringify(draft({ cwd: userHome })) })).body.code).toBe('home-folder');
    expect((await req(u, '/api/schedules', { method: 'POST', headers: json, body: JSON.stringify(draft({ cwd: tmpDir() })) })).body.code).toBe('folder-outside');
    expect((await req(u, '/api/schedules', { method: 'POST', headers: json, body: JSON.stringify(draft({ cwd: path.join(proj, 'gone') })) })).body.code).toBe('folder-missing');
  });

  it('the folder check gives the real path and the trust hint', async () => {
    const u = await start();
    const r = await req(u, `/api/schedules/folder?cwd=${encodeURIComponent(proj)}`, { headers: json });
    expect(r.body).toEqual({ cwd: proj, trusted: false });
    fs.writeFileSync(path.join(userHome, '.claude.json'), JSON.stringify({ projects: { [proj]: { hasTrustDialogAccepted: true } } }));
    expect((await req(u, `/api/schedules/folder?cwd=${encodeURIComponent(proj)}`, { headers: json })).body.trusted).toBe(true);
  });

  it('missed run answers need a pending missed record', async () => {
    const u = await start();
    const id = (await req(u, '/api/schedules', { method: 'POST', headers: json, body: JSON.stringify(draft()) })).body.schedule.id;
    expect((await req(u, `/api/schedules/${id}/missed/aaaaaaaaaaaa`, { method: 'POST', headers: json, body: JSON.stringify({ action: 'skip' }) })).body.code).toBe('not-missed');
    expect((await req(u, `/api/schedules/${id}/missed/aaaaaaaaaaaa`, { method: 'POST', headers: json, body: JSON.stringify({ action: 'nope' }) })).status).toBe(400);
    expect((await req(u, '/api/schedules/../x', { headers: json })).status).toBe(404);
  });

  it('configure with Claude: the draft route answers with the checked draft; errors have codes', async () => {
    const prompts: string[] = [];
    let answer: { ok: true; text: string } | { ok: false; error: string } = { ok: true, text: JSON.stringify({ reply: 'At what time?', draft: { name: 'Changelog', cwd: proj, mode: 'bypassPermissions' } }) };
    hub = await createHub({
      provider,
      token: TOKEN,
      port: 0,
      staticDir: path.join(home, 'nope'),
      bg: { home: userHome, listLive: async () => [] },
      schedules: { osScheduler: async () => os, writeWake: async () => {}, timezone: () => 'UTC', draftModel: async (p) => (prompts.push(p), answer) },
    });
    const u = new URL(hub.url);
    const r = await req(u, '/api/schedules/draft', { method: 'POST', headers: json, body: JSON.stringify({ messages: [{ role: 'user', text: 'read the changelog every morning' }] }) });
    expect(r).toMatchObject({ status: 200, body: { reply: 'At what time?', draft: { name: 'Changelog', cwd: proj } } });
    expect(r.body.draft.mode).toBeUndefined();
    expect(prompts[0]).toContain('read the changelog every morning');
    expect((await req(u, '/api/schedules/draft', { method: 'POST', headers: json, body: JSON.stringify({ messages: [] }) })).body.code).toBe('draft-invalid');
    answer = { ok: false, error: 'boom' };
    expect((await req(u, '/api/schedules/draft', { method: 'POST', headers: json, body: JSON.stringify({ messages: [{ role: 'user', text: 'x' }] }) })).body).toMatchObject({ code: 'draft-failed' });
    expect(await readSchedules()).toEqual([]); // a draft never creates a schedule
  });

  it('a hub without schedules has no schedule routes', async () => {
    hub = await createHub({ provider, token: TOKEN, port: 0, staticDir: path.join(home, 'nope'), pollMs: 20 });
    expect(hub.scheduler).toBeUndefined();
    expect((await req(new URL(hub.url), '/api/schedules', { headers: json })).status).toBe(404);
  });
});

describe('schedule folder', () => {
  it('a trusted parent counts; the home folder itself never does', async () => {
    const sub = path.join(proj, 'a', 'b');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(userHome, '.claude.json'), JSON.stringify({ projects: { [proj]: { hasTrustDialogAccepted: true }, [userHome]: { hasTrustDialogAccepted: true } } }));
    expect(await folderTrusted(sub, undefined, userHome)).toBe(true);
    expect(await folderTrusted(path.join(userHome, 'other'), undefined, userHome)).toBe(false);
    await expect(scheduleFolder(userHome, userHome)).rejects.toMatchObject({ code: 'home-folder' });
    expect(await scheduleFolder(sub, userHome)).toBe(sub);
  });

  it('the default config dir recorded by a registration reads ~/.claude.json, not a stale ~/.claude/.claude.json', async () => {
    fs.mkdirSync(path.join(userHome, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(userHome, '.claude.json'), JSON.stringify({ projects: { [proj]: { hasTrustDialogAccepted: true } } }));
    fs.writeFileSync(path.join(userHome, '.claude', '.claude.json'), JSON.stringify({ projects: {} }));
    expect(await folderTrusted(proj, path.join(userHome, '.claude'), userHome)).toBe(true);
  });

  it('a custom config dir has its own .claude.json', async () => {
    const cfg = tmpDir();
    fs.writeFileSync(path.join(cfg, '.claude.json'), JSON.stringify({ projects: { [proj]: { hasTrustDialogAccepted: true } } }));
    expect(await folderTrusted(proj, cfg, userHome)).toBe(true);
    expect(await folderTrusted(proj, undefined, userHome)).toBe(false);
  });
});

describe('wake', () => {
  it('starts the hub and logs one line without the token; an unknown id is not echoed', async () => {
    const lines: string[] = [];
    expect(await wake('abc123def456', { ensureHub: async () => `http://127.0.0.1:1/#token=${TOKEN}`, log: (m) => lines.push(m) })).toBe('ok');
    expect(await wake('$(rm -rf ~)', { ensureHub: async () => 'u', log: (m) => lines.push(m) })).toBe('ok');
    expect(await wake('abc123def456', { ensureHub: async () => Promise.reject(new Error('did not start')), log: (m) => lines.push(m) })).toBe('failed');
    expect(lines).toEqual(['wake for schedule abc123def456: the hub runs', 'wake for schedule unknown: the hub runs', 'wake for schedule abc123def456 failed: did not start']);
  });
});
