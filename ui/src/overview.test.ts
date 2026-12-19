import { describe, expect, it } from 'vitest';
import type { LiveSession, ParkedSession, SessionView } from '@shared/types';
import { countRows, otherState, overviewGroups, overviewRows, rowSummary, sessionState, shortPath, sortRows, startsClosed, waitingCount } from './overview';
import { formatAgo, formatDuration } from './format';
import { translate } from './i18n';

const t = (k: string, v?: Record<string, string | number>) => translate('en', k, v);
const sv = (o: Partial<SessionView> & { sessionId: string }): SessionView => ({ name: o.sessionId, cwd: '/home/me/a', state: 'idle', pendingAppMessageIds: [], ...o });
const at = (min: number) => new Date(Date.UTC(2026, 11, 2, 12, min)).toISOString();
const msg = (min: number) => ({ kind: 'assistant' as const, id: `e${min}`, ts: at(min), text: `m${min}` });
const lv = (o: Partial<LiveSession> & { sessionId: string }): LiveSession => ({ pid: 1, cwd: '/home/me/a', kind: 'interactive', name: 'x', status: 'idle', ...o });

describe('overview states (spec 2026-12-02-overview-panel)', () => {
  it('waiting: a question, a permission, an input prompt, or Claude Code\'s needs input', () => {
    expect(sessionState(sv({ sessionId: 'a', state: 'waiting', waitingKind: 'question' }))).toBe('waiting');
    expect(sessionState(sv({ sessionId: 'a', state: 'waiting', waitingKind: 'permission' }))).toBe('waiting');
    expect(sessionState(sv({ sessionId: 'a', state: 'idle', needsInput: true }))).toBe('waiting');
  });
  it('working: busy, or idle with subagents working', () => {
    expect(sessionState(sv({ sessionId: 'a', state: 'busy' }))).toBe('working');
    expect(sessionState(sv({ sessionId: 'a', state: 'idle', agentsWorking: 2 }))).toBe('working');
  });
  it('stopped: idle, or ended (even with a stale agents count)', () => {
    expect(sessionState(sv({ sessionId: 'a', state: 'idle' }))).toBe('stopped');
    expect(sessionState(sv({ sessionId: 'a', state: 'disconnected', agentsWorking: 1 }))).toBe('stopped');
  });
  it('sessions not connected: by their status, and blocked for an idle background one', () => {
    expect(otherState(lv({ sessionId: 'o', status: 'waiting' }))).toBe('waiting');
    expect(otherState(lv({ sessionId: 'o', kind: 'background', state: 'blocked' }))).toBe('waiting');
    expect(otherState(lv({ sessionId: 'o', status: 'busy' }))).toBe('working');
    expect(otherState(lv({ sessionId: 'o', kind: 'background', state: 'done' }))).toBe('stopped');
  });
  it('an ended session Claude Code keeps stopped at "Needs input" waits; an ended one without it is stopped', () => {
    expect(sessionState(sv({ sessionId: 'a', state: 'disconnected', needsInput: true }))).toBe('waiting');
    expect(sessionState(sv({ sessionId: 'a', state: 'disconnected' }))).toBe('stopped');
  });
  it('Claude Code\'s busy wins over blocked: working (liveBusy), not waiting', () => {
    expect(sessionState(sv({ sessionId: 'a', state: 'idle', liveBusy: true }))).toBe('working');
    expect(otherState(lv({ sessionId: 'o', kind: 'background', status: 'busy', state: 'blocked' }))).toBe('working');
  });
  it('a session not connected stopped at "Needs input" (no process) waits when the app can resume it (short id)', () => {
    const p: ParkedSession = { cwd: '/home/me/a', kind: 'background', bgId: 'abcdef01', sessionId: 'p', name: 'Teste', status: 'idle', state: 'blocked', stopped: true };
    expect(otherState(p)).toBe('waiting');
    const { bgId: _b, ...noId } = p;
    expect(otherState(noId)).toBe('stopped'); // nothing the app can do: neutral, out of the count
    expect(waitingCount([], [noId])).toBe(0);
    expect(waitingCount([], [p])).toBe(1);
  });
  it('the live report of 2026-12-02: Claude Code\'s "5 awaiting input", and the badge says the same', () => {
    const parked = (sessionId: string): ParkedSession => ({ cwd: '/home/me/m', kind: 'background', bgId: 'abcdef99', sessionId, name: sessionId, status: 'idle', state: 'blocked', stopped: true });
    const connected = [
      sv({ sessionId: 'teste', state: 'disconnected', needsInput: true }), // known, ended in the app
      sv({ sessionId: 'gold', state: 'idle', liveBusy: true, bgId: 'abcdef12' }), // busy + blocked
      sv({ sessionId: 'connect', state: 'busy', bgId: 'abcdef13' }),
      sv({ sessionId: 'ended', state: 'disconnected' }),
    ];
    const others = [
      parked('prs'),
      parked('session'),
      lv({ sessionId: 'list-agents', kind: 'background', status: 'idle', state: 'blocked' }),
      lv({ sessionId: 'finished', kind: 'background', status: 'idle', state: 'done' }),
      lv({ sessionId: 'term' }),
    ];
    const rows = overviewRows(connected, others);
    expect(Object.fromEntries(rows.map((r) => [r.key.replace('other:', ''), r.state]))).toEqual({
      teste: 'waiting', gold: 'working', connect: 'working', ended: 'stopped',
      prs: 'waiting', session: 'waiting', 'list-agents': 'waiting', finished: 'stopped', term: 'stopped',
    });
    expect(countRows(rows)).toEqual({ all: 9, waiting: 4, working: 2, stopped: 3 });
    expect(waitingCount(connected, others)).toBe(countRows(rows).waiting);
  });
  it('counts, and the badge equals the waiting filter (connected and not connected)', () => {
    const connected = [sv({ sessionId: 'a', state: 'waiting' }), sv({ sessionId: 'b', state: 'busy' }), sv({ sessionId: 'c' }), sv({ sessionId: 'd', needsInput: true })];
    const others = [lv({ sessionId: 'o1', status: 'waiting' }), lv({ sessionId: 'o2' }), lv({ sessionId: 'a', status: 'waiting' })];
    const rows = overviewRows(connected, others);
    expect(rows).toHaveLength(6); // `a` is not listed twice
    expect(countRows(rows)).toEqual({ all: 6, waiting: 3, working: 1, stopped: 2 });
    expect(waitingCount(connected, others)).toBe(3);
  });
});

describe('overview order and groups', () => {
  it('waiting, working, stopped; idle before ended, connected before not; newest first', () => {
    const rows = overviewRows(
      [
        sv({ sessionId: 'old-idle', lastEvent: msg(1) }),
        sv({ sessionId: 'ended', state: 'disconnected', lastEvent: msg(9) }),
        sv({ sessionId: 'new-idle', lastEvent: msg(5) }),
        sv({ sessionId: 'busy', state: 'busy', lastEvent: msg(0) }),
        sv({ sessionId: 'wait', state: 'waiting' }),
      ],
      [lv({ sessionId: 'nc' })],
    );
    expect(sortRows(rows).map((r) => r.key)).toEqual(['wait', 'busy', 'new-idle', 'old-idle', 'ended', 'other:nc']);
  });
  it('groups by project, pinned ones included, ordered by best state then newest', () => {
    const rows = overviewRows(
      [
        sv({ sessionId: 'p', cwd: '/home/me/x/', pinned: true, lastEvent: msg(9) }),
        sv({ sessionId: 'x', cwd: '/home/me/x', lastEvent: msg(3) }),
        sv({ sessionId: 'y', cwd: '/home/me/y', state: 'busy', lastEvent: msg(1) }),
        sv({ sessionId: 'z', cwd: '/home/me/z', state: 'waiting' }),
      ],
      [],
    );
    const groups = overviewGroups(rows);
    expect(groups.map((g) => g.key)).toEqual(['/home/me/z', '/home/me/y', '/home/me/x']);
    expect(groups[2].rows.map((r) => r.key)).toEqual(['p', 'x']);
    expect(groups.map(startsClosed)).toEqual([false, false, true]);
  });
  it('shortPath puts ~ for the home folder on Linux, macOS and Windows', () => {
    expect(shortPath('/home/me/Programas/x')).toBe('~/Programas/x');
    expect(shortPath('/home/me')).toBe('~');
    expect(shortPath('/Users/me/p')).toBe('~/p');
    expect(shortPath('C:\\Users\\me\\p')).toBe('~\\p');
    expect(shortPath('/var/www/html')).toBe('/var/www/html');
    expect(shortPath('/')).toBe('/');
  });
});

describe('overview texts', () => {
  it('summary: the question asked, the permission prompt, else the last message', () => {
    const q = { toolUseId: 'q', createdAt: at(0), questions: [{ question: 'Which  one?', options: [] }] };
    expect(rowSummary(sv({ sessionId: 'a', state: 'waiting', waitingKind: 'question', pendingQuestion: q }), t)).toBe('Which one?');
    expect(rowSummary(sv({ sessionId: 'a', state: 'waiting', waitingKind: 'permission', lastEvent: msg(1) }), t)).toBe('Waiting for you in the terminal');
    expect(rowSummary(sv({ sessionId: 'a', needsInput: true, lastEvent: { ...msg(1), text: 'Shall I\nalso check it?' } }), t)).toBe('Shall I also check it?');
  });
  it('formatAgo and formatDuration', () => {
    const now = Date.parse(at(0));
    expect(formatAgo(new Date(now - 20_000).toISOString(), t, now)).toBe('now');
    expect(formatAgo(new Date(now - 4 * 60_000).toISOString(), t, now)).toBe('4 min');
    expect(formatAgo(new Date(now - 6 * 3600_000).toISOString(), t, now)).toBe('6 h');
    expect(formatAgo(new Date(now - 3 * 86400_000).toISOString(), t, now)).toBe('3 d');
    expect(formatAgo('nope', t, now)).toBe('');
    expect(formatDuration(45_000, t)).toBe('45 s');
    expect(formatDuration(12 * 60_000, t)).toBe('12 min');
    expect(formatDuration(65 * 60_000, t)).toBe('1 h 05');
  });
});
