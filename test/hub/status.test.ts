import { describe, it, expect } from 'vitest';
import { loggedLiveLookup, queryLiveSessions, queryStoppedBackground } from '../../src/hub/status.js';

describe('queryStoppedBackground', () => {
  it('keeps background sessions with no process (stopped or exited), with a valid short id', async () => {
    const list = await queryStoppedBackground(async () =>
      JSON.stringify([
        { pid: 1, cwd: '/a', kind: 'interactive', sessionId: 's0', name: 'i', status: 'idle' },
        { pid: 2, id: '11111111', cwd: '/a', kind: 'background', sessionId: 's1', name: 'running', status: 'idle', state: 'done' },
        { id: '22222222', cwd: '/b', kind: 'background', sessionId: 's2', name: 'stopped', state: 'blocked', startedAt: 1700000000000 },
        { id: '33333333', cwd: '/c', kind: 'background', sessionId: 's3', name: 'done', state: 'done' },
        { id: 'bad id', cwd: '/c', kind: 'background', sessionId: 's4', name: 'x', state: 'done' },
        { id: '44444444', cwd: 3, kind: 'background', sessionId: 's5', name: 'x' },
        { id: '55555555', cwd: '/d', kind: 'background', name: 'no session id' },
        null,
      ]),
    );
    expect(list).toEqual([
      { bgId: '22222222', sessionId: 's2', cwd: '/b', name: 'stopped', state: 'blocked', startedAt: 1700000000000 },
      { bgId: '33333333', sessionId: 's3', cwd: '/c', name: 'done', state: 'done' },
    ]);
  });

  it('null when the lookup fails or is not a list', async () => {
    expect(await queryStoppedBackground(async () => 'nope')).toBeNull();
    expect(await queryStoppedBackground(async () => '{}')).toBeNull();
    expect(
      await queryStoppedBackground(async () => {
        throw new Error('x');
      }),
    ).toBeNull();
  });
});

describe('queryLiveSessions', () => {
  const good = { pid: 1, cwd: '/a', kind: 'interactive', sessionId: 's1', name: 'n', status: 'idle' };
  it('an empty list is a working lookup', async () => {
    expect(await queryLiveSessions(async () => '[]')).toEqual([]);
  });
  it('drops malformed items next to known ones', async () => {
    const list = await queryLiveSessions(async () => JSON.stringify([good, { sessionId: 's2' }]));
    expect(list?.map((l) => l.sessionId)).toEqual(['s1']);
  });
  it('a non-empty list with no item of the known shape is a failed lookup (null), not "no sessions"', async () => {
    const reasons: string[] = [];
    const run = async () => JSON.stringify([{ session_id: 's1', processId: 1 }, null]);
    expect(await queryLiveSessions(run, (r) => reasons.push(r))).toBeNull();
    expect(reasons).toEqual(['unknown item shape']);
  });
  it('a list of only stopped background sessions (no pid) is a working lookup with no live session', async () => {
    const run = async () => JSON.stringify([{ kind: 'background', sessionId: 's1', cwd: '/p', id: 'abcd1234', state: 'blocked' }]);
    const list = await queryLiveSessions(run);
    expect([...(list ?? [null])]).toEqual([]);
    expect(list?.parked?.map((p) => p.sessionId)).toEqual(['s1']);
  });
  it('keeps background sessions stopped at blocked (no pid, no status) apart as parked, never as running', async () => {
    const run = async () =>
      JSON.stringify([
        { id: 'ccc36a8c', cwd: '/m', kind: 'background', name: 'Teste', sessionId: 'p1', startedAt: 1, state: 'blocked' },
        { id: 'aaaa1111', cwd: '/m', kind: 'background', name: 'gold', sessionId: 's2', pid: 7, status: 'busy', state: 'blocked' },
        { id: 'bbbb2222', cwd: '/m', kind: 'background', name: 'done', sessionId: 'p3', state: 'done' },
        { id: 'cccc3333', cwd: '/m', kind: 'background', name: 'odd', sessionId: 'p4', status: 'busy', state: 'blocked' },
        // An older entry of a session that runs again (resumed): only the running one counts.
        { id: 'dddd4444', cwd: '/m', kind: 'background', name: 'again', sessionId: 's2', state: 'blocked' },
      ]);
    const list = await queryLiveSessions(run);
    expect(list?.map((l) => l.sessionId)).toEqual(['s2']);
    expect(list?.parked).toEqual([{ cwd: '/m', kind: 'background', sessionId: 'p1', name: 'Teste', status: 'idle', state: 'blocked', stopped: true, bgId: 'ccc36a8c' }]);
  });
  it('no parked list when nothing is stopped at blocked', async () => {
    expect((await queryLiveSessions(async () => JSON.stringify([good])))?.parked).toBeUndefined();
  });
  it('reports why a lookup failed, without the output or the error text', async () => {
    const reasons: string[] = [];
    const note = (r: string) => reasons.push(r);
    await queryLiveSessions(async () => 'nope secret', note);
    await queryLiveSessions(async () => '{"a":"secret"}', note);
    await queryLiveSessions(async () => { throw Object.assign(new Error('secret'), { code: 'ENOENT' }); }, note);
    await queryLiveSessions(async () => { throw new Error('secret'); }, note);
    expect(reasons).toEqual(['not JSON', 'not a list', 'command failed (ENOENT)', 'command failed']);
  });
});

describe('loggedLiveLookup', () => {
  it('logs a failed lookup at most once per interval, with the count of the ones it held back', async () => {
    let now = 0;
    let out = '[]';
    const lines: string[] = [];
    const lookup = loggedLiveLookup((m) => lines.push(m), { everyMs: 300_000, now: () => now, run: async () => out });
    expect(await lookup()).toEqual([]);
    expect(lines).toEqual([]);
    out = '[{"x":1}]';
    expect(await lookup()).toBeNull();
    expect(lines).toEqual(['claude agents lookup failed: unknown item shape']);
    now = 6000; // past the first wait (5 s)
    await lookup();
    now = 17_000; // past the second (10 s)
    await lookup();
    expect(lines).toHaveLength(1);
    now = 300_000;
    out = 'nope';
    await lookup();
    expect(lines).toEqual(['claude agents lookup failed: unknown item shape', 'claude agents lookup failed: not JSON (2 more since the last note)']);
    now = 400_000;
    out = '[]';
    expect(await lookup()).toEqual([]);
    expect(lines).toHaveLength(2);
  });

  // Hub started from the launcher icon without ~/.local/bin on its PATH: every poll spawned a failing claude.
  it('after a failure it waits longer each time before running claude again; ENOENT says claude is missing', async () => {
    let now = 0;
    let runs = 0;
    let fail: Error | null = Object.assign(new Error('spawn claude ENOENT'), { code: 'ENOENT' });
    const lookup = loggedLiveLookup(() => {}, {
      now: () => now,
      run: async () => {
        runs++;
        if (fail) throw fail;
        return '[]';
      },
    });
    expect(await lookup()).toBeNull();
    expect(lookup.claudeMissing()).toBe(true);
    for (const t of [1000, 2000, 4999]) {
      now = t;
      expect(await lookup()).toBeNull();
    }
    expect(runs).toBe(1); // held back for 5 s
    now = 5000;
    await lookup();
    expect(runs).toBe(2);
    now = 14_999;
    await lookup();
    expect(runs).toBe(2); // then 10 s
    now = 15_000;
    await lookup();
    expect(runs).toBe(3);
    for (let i = 0; i < 10; i++) {
      now += 60_000;
      await lookup();
    }
    expect(runs).toBe(13); // never longer than a minute
    fail = null;
    now += 60_000;
    expect(await lookup()).toEqual([]);
    expect(lookup.claudeMissing()).toBe(false);
    now += 1; // a success resets the wait
    await lookup();
    expect(runs).toBe(15);
  });
});

describe('queryLiveSessions: state of background sessions (spec 2026-12-02-overview-panel)', () => {
  it('keeps done, working and blocked; drops other values and has none for interactive sessions', async () => {
    const list = await queryLiveSessions(async () =>
      JSON.stringify([
        { pid: 1, cwd: '/a', kind: 'interactive', sessionId: 's0', name: 'i', status: 'idle' },
        { pid: 2, id: '11111111', cwd: '/a', kind: 'background', sessionId: 's1', name: 'b', status: 'idle', state: 'blocked' },
        { pid: 3, id: '22222222', cwd: '/a', kind: 'background', sessionId: 's2', name: 'b', status: 'busy', state: 'working' },
        { pid: 4, id: '33333333', cwd: '/a', kind: 'background', sessionId: 's3', name: 'b', status: 'idle', state: 'done' },
        { pid: 5, id: '44444444', cwd: '/a', kind: 'background', sessionId: 's4', name: 'b', status: 'idle', state: 'weird' },
      ]),
    );
    expect(list!.map((l) => l.state)).toEqual([undefined, 'blocked', 'working', 'done', undefined]);
  });
});
