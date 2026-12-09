import type { SessionView } from '@shared/types';

// Grouping of the session list by project (specs 2026-11-27-group-by-project and 2026-12-09-group-by-git-project):
// the hub gives each folder its git project (main checkout), so worktrees and subfolders join their project.

export type SessionGroup = {
  /** The project folder without trailing separators; identifies the group (and its open/closed state). */
  key: string;
  /** Last part of the project path (the main repository's name). */
  name: string;
  /** Full project path, as the first conversation reports it. */
  path: string;
  sessions: SessionView[];
};

/** What placing a folder in its project needs (SessionView and OtherSession both have it). */
export type Placed = { cwd: string; projectRoot?: string; worktreeRoot?: string };

/** The folder path without trailing `/` or `\` (a root keeps its separator). */
export function folderKey(cwd: string): string {
  const trimmed = cwd.replace(/[\\/]+$/, '');
  return trimmed === '' || /^[A-Za-z]:$/.test(trimmed) ? cwd : trimmed;
}

/** Last part of a folder path; the path itself for a root, `?` when empty. */
export function folderName(cwd: string): string {
  if (!cwd) return '?';
  const key = folderKey(cwd);
  const parts = key.split(/[\\/]/);
  const last = parts[parts.length - 1];
  return last && !/^[A-Za-z]:$/.test(last) ? last : cwd;
}

/** The project of a folder: the hub's projectRoot, or the folder itself outside git. */
export const projectPath = (s: Placed): string => s.projectRoot ?? s.cwd;
/** The group key of a folder (see projectPath). */
export const projectKey = (s: Placed): string => folderKey(projectPath(s));

/** `p` relative to `base` ('' when equal), or null when `p` is not inside it. Both trimmed (folderKey). */
function inside(base: string, p: string): string | null {
  if (p === base) return '';
  if (/[\\/]$/.test(base)) return p.startsWith(base) ? p.slice(base.length) : null;
  return p.startsWith(base) && /[\\/]/.test(p.charAt(base.length)) ? p.slice(base.length + 1) : null;
}

/**
 * Where a conversation sits inside its project, for the chip next to its name: the worktree (`google-chat` for
 * `.claude/worktrees/google-chat`, `investigacao-recebidas` for a sibling `meetaone-v4-investigacao-recebidas`)
 * and the subfolder (`backend`), joined by `/`. Null at the project's root or outside git.
 */
export function placeLabel(s: Placed): string | null {
  if (!s.projectRoot) return null;
  const root = folderKey(s.projectRoot);
  const parts: string[] = [];
  let base = root;
  if (s.worktreeRoot) {
    base = folderKey(s.worktreeRoot);
    const rel = inside(root, base);
    if (rel) {
      parts.push(rel.replace(/^\.claude[\\/]worktrees[\\/]/, ''));
    } else {
      // A sibling folder: its name without the project's name in front ("meetaone-v4-x" gives "x").
      const name = folderName(base);
      const rest = name.startsWith(folderName(root)) ? name.slice(folderName(root).length) : '';
      parts.push(/^[-_.]./.test(rest) ? rest.slice(1) : name);
    }
  }
  // The hub writes the drive letter in upper case (Windows); the folder comes as Claude Code gives it.
  const cwd = folderKey(s.cwd).replace(/^[a-z]:/, (d) => d.toUpperCase());
  const sub = inside(base, cwd);
  // Without worktreeRoot, a `.claude/worktrees/x` folder is a worktree removed since (an ended conversation).
  if (sub) parts.push(s.worktreeRoot ? sub : sub.replace(/^\.claude[\\/]worktrees[\\/]/, ''));
  return parts.join('/').replace(/\\/g, '/') || null;
}

/**
 * Pinned conversations apart, the rest grouped by project. The input is the hub's order (most recent first),
 * so keeping it orders the groups by their most recent conversation and each group's members too.
 */
export function groupByProject(sessions: SessionView[]): { pinned: SessionView[]; groups: SessionGroup[] } {
  const pinned: SessionView[] = [];
  const groups = new Map<string, SessionGroup>();
  for (const s of sessions) {
    if (s.pinned) {
      pinned.push(s);
      continue;
    }
    const key = projectKey(s);
    let g = groups.get(key);
    if (!g) {
      g = { key, name: folderName(projectPath(s)), path: projectPath(s), sessions: [] };
      groups.set(key, g);
    }
    g.sessions.push(s);
  }
  return { pinned, groups: [...groups.values()] };
}

/** What a closed group shows: a conversation working, subagents working, new messages. */
export function groupActivity(g: SessionGroup, unread: Record<string, number>): { busy: boolean; agents: number; unread: number } {
  let busy = false;
  let agents = 0;
  let total = 0;
  for (const s of g.sessions) {
    if (s.state === 'busy') busy = true;
    if (s.state !== 'disconnected') agents += s.agentsWorking ?? 0;
    total += unread[s.sessionId] ?? 0;
  }
  return { busy, agents, unread: total };
}
