import { describe, expect, it } from 'vitest';
import type { SessionView } from '@shared/types';
import { folderName, folderKey, groupActivity, groupByProject, placeLabel } from './groups';

const s = (id: string, cwd: string, extra: Partial<SessionView> = {}): SessionView =>
  ({ sessionId: id, name: id, cwd, state: 'idle', pendingAppMessageIds: [], ...extra }) as SessionView;

describe('folderName', () => {
  it('takes the last part of the path', () => {
    expect(folderName('/home/me/ai-chat-center')).toBe('ai-chat-center');
    expect(folderName('/home/me/proj/')).toBe('proj');
    expect(folderName('C:\\Users\\me\\proj')).toBe('proj');
    expect(folderName('C:\\Users\\me\\proj\\')).toBe('proj');
  });
  it('falls back to the path itself for a root or an empty path', () => {
    expect(folderName('/')).toBe('/');
    expect(folderName('C:\\')).toBe('C:\\');
    expect(folderName('')).toBe('?');
  });
});

describe('folderKey', () => {
  it('ignores trailing separators', () => {
    expect(folderKey('/a/b/')).toBe('/a/b');
    expect(folderKey('/a/b')).toBe('/a/b');
    expect(folderKey('/')).toBe('/');
  });
});

describe('groupByProject', () => {
  it('groups by folder keeping the input order (most recent first) for groups and members', () => {
    const list = [s('1', '/p/a'), s('2', '/p/b'), s('3', '/p/a/'), s('4', '/p/c'), s('5', '/p/b')];
    const { pinned, groups } = groupByProject(list);
    expect(pinned).toEqual([]);
    expect(groups.map((g) => [g.key, g.name, g.sessions.map((x) => x.sessionId)])).toEqual([
      ['/p/a', 'a', ['1', '3']],
      ['/p/b', 'b', ['2', '5']],
      ['/p/c', 'c', ['4']],
    ]);
  });

  it('keeps pinned conversations out of the groups', () => {
    const list = [s('1', '/p/a'), s('2', '/p/a', { pinned: true }), s('3', '/p/b', { pinned: true })];
    const { pinned, groups } = groupByProject(list);
    expect(pinned.map((x) => x.sessionId)).toEqual(['2', '3']);
    expect(groups.map((g) => g.key)).toEqual(['/p/a']);
    expect(groups[0].sessions.map((x) => x.sessionId)).toEqual(['1']);
  });

  it('gives the full path of the first member as the group path', () => {
    const { groups } = groupByProject([s('1', '/p/a/')]);
    expect(groups[0].path).toBe('/p/a/');
  });
});

describe('groupByProject with git projects', () => {
  const root = '/home/me/meetaone-v4';
  it('puts the worktrees (inside and sibling) and the subfolders in the project of their main checkout', () => {
    const { groups } = groupByProject([
      s('wt', `${root}/.claude/worktrees/google-chat`, { projectRoot: root, worktreeRoot: `${root}/.claude/worktrees/google-chat` }),
      s('other', '/home/me/sky-trigger-nice', { projectRoot: '/home/me/sky-trigger-nice' }),
      s('sib', '/home/me/meetaone-v4-investigacao-recebidas', { projectRoot: root, worktreeRoot: '/home/me/meetaone-v4-investigacao-recebidas' }),
      s('sub', `${root}/backend`, { projectRoot: root }),
      s('main', root, { projectRoot: root }),
      s('nogit', '/tmp/x'),
    ]);
    expect(groups.map((g) => [g.key, g.name, g.path, g.sessions.map((x) => x.sessionId)])).toEqual([
      [root, 'meetaone-v4', root, ['wt', 'sib', 'sub', 'main']],
      ['/home/me/sky-trigger-nice', 'sky-trigger-nice', '/home/me/sky-trigger-nice', ['other']],
      ['/tmp/x', 'x', '/tmp/x', ['nogit']],
    ]);
  });
  it('keeps the old key of a main folder, so a group closed before stays closed', () => {
    expect(groupByProject([s('1', `${root}/x`, { projectRoot: root })]).groups[0].key).toBe(folderKey(root));
  });
});

describe('placeLabel', () => {
  const root = '/home/me/meetaone-v4';
  it('is null at the root of the project and outside git', () => {
    expect(placeLabel({ cwd: root, projectRoot: root })).toBeNull();
    expect(placeLabel({ cwd: `${root}/`, projectRoot: root })).toBeNull();
    expect(placeLabel({ cwd: '/tmp/x' })).toBeNull();
  });
  it('names a worktree inside the project without .claude/worktrees', () => {
    const wt = `${root}/.claude/worktrees/google-chat`;
    expect(placeLabel({ cwd: wt, projectRoot: root, worktreeRoot: wt })).toBe('google-chat');
    expect(placeLabel({ cwd: `${wt}/backend`, projectRoot: root, worktreeRoot: wt })).toBe('google-chat/backend');
    expect(placeLabel({ cwd: `${root}/wt/a`, projectRoot: root, worktreeRoot: `${root}/wt/a` })).toBe('wt/a');
  });
  it('names a sibling worktree without the project name in front', () => {
    const wt = '/home/me/meetaone-v4-investigacao-recebidas';
    expect(placeLabel({ cwd: wt, projectRoot: root, worktreeRoot: wt })).toBe('investigacao-recebidas');
    expect(placeLabel({ cwd: '/home/me/feature', projectRoot: root, worktreeRoot: '/home/me/feature' })).toBe('feature');
    expect(placeLabel({ cwd: '/home/me/meetaone-v4x', projectRoot: root, worktreeRoot: '/home/me/meetaone-v4x' })).toBe('meetaone-v4x');
  });
  it('names a subfolder of the main checkout', () => {
    expect(placeLabel({ cwd: `${root}/backend`, projectRoot: root })).toBe('backend');
    expect(placeLabel({ cwd: `${root}/backend/app/`, projectRoot: root })).toBe('backend/app');
  });
  it('works with Windows paths', () => {
    const r = 'C:\\src\\proj';
    expect(placeLabel({ cwd: `${r}\\.claude\\worktrees\\x\\ui`, projectRoot: r, worktreeRoot: `${r}\\.claude\\worktrees\\x` })).toBe('x/ui');
    expect(placeLabel({ cwd: 'C:\\src\\proj-fix', projectRoot: r, worktreeRoot: 'C:\\src\\proj-fix' })).toBe('fix');
    expect(placeLabel({ cwd: 'c:\\src\\proj\\backend', projectRoot: r })).toBe('backend');
  });
  it('names a worktree removed since (no worktreeRoot) without .claude/worktrees', () => {
    expect(placeLabel({ cwd: `${root}/.claude/worktrees/google-chat`, projectRoot: root })).toBe('google-chat');
  });
});

describe('groupActivity', () => {
  it('sums what a closed group must show', () => {
    const { groups } = groupByProject([
      s('1', '/p', { state: 'busy' }),
      s('2', '/p', { agentsWorking: 2 }),
      s('3', '/p', { agentsWorking: 1, state: 'disconnected' }),
      s('4', '/p'),
    ]);
    expect(groupActivity(groups[0], { '2': 3, '4': 1, x: 9 })).toEqual({ busy: true, agents: 2, unread: 4 });
  });
  it('reports nothing for a quiet group', () => {
    const { groups } = groupByProject([s('1', '/p')]);
    expect(groupActivity(groups[0], {})).toEqual({ busy: false, agents: 0, unread: 0 });
  });
});
