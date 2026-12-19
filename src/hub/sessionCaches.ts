import type { Registration } from '../core/registry.js';
import { branchOfHead, gitHeadFile, readProjectRoot, type ProjectRoot } from '../core/gitBranch.js';
import { runningSubagents, subagentsDir } from './subagents.js';
import type { FileCache } from './fileCache.js';

/** How old the count of a session's working subagents may be (it stats their files: kept cheap). */
export const AGENTS_TTL_MS = 5000;
/** How long the HEAD file found for a folder is reused before the folder is searched again (its content is checked every time). */
const GIT_HEAD_TTL_MS = 10_000;

/** The git branch of each session folder. */
export class GitBranches {
  /** Per folder: its git HEAD file, found at `at` (see branch). */
  private gitHeads = new Map<string, { at: number; head: string | null }>();

  constructor(
    private readonly files: FileCache,
    private readonly now: () => number,
  ) {}

  /**
   * The git branch of `cwd`. Finding the HEAD file walks up the folders (a stat each, plus the `.git` file
   * of a worktree): done every GIT_HEAD_TTL_MS. The HEAD file itself is checked on every build, so a
   * checkout shows at once.
   */
  async branch(cwd: string): Promise<string | null> {
    const t = this.now();
    let g = this.gitHeads.get(cwd);
    if (!g || t < g.at || t - g.at >= GIT_HEAD_TTL_MS) {
      g = { at: t, head: await gitHeadFile(cwd, this.files) };
      if (this.gitHeads.size > 500) this.gitHeads.clear();
      this.gitHeads.set(cwd, g);
    }
    if (g.head === null) return null;
    const branch = await branchOfHead(g.head, this.files);
    if (branch === null) this.gitHeads.delete(cwd); // HEAD gone (worktree removed): search again next time
    return branch;
  }
}

/** How long the project found for a folder is reused before the folder is searched again. */
const PROJECT_ROOT_TTL_MS = 60_000;

/** The project (main checkout, linked worktree) of each session folder, for grouping by project. */
export class ProjectRoots {
  private roots = new Map<string, { at: number; project: ProjectRoot | null }>();

  constructor(
    private readonly files: FileCache,
    private readonly now: () => number,
  ) {}

  /** The project of `cwd` (see readProjectRoot): searched at most every PROJECT_ROOT_TTL_MS per folder. */
  async project(cwd: string): Promise<ProjectRoot | null> {
    const t = this.now();
    const c = this.roots.get(cwd);
    if (c && t >= c.at && t - c.at < PROJECT_ROOT_TTL_MS) return c.project;
    const project = await readProjectRoot(cwd, this.files);
    if (this.roots.size > 500) this.roots.clear();
    this.roots.set(cwd, { at: t, project });
    return project;
  }
}

/** How many subagents of each active session are working. */
export class WorkingAgents {
  private agentCounts = new Map<string, { at: number; n: number }>();

  constructor(private readonly now: () => number) {}

  /**
   * Subagents of an active session still working (spec 2026-11-26-side-panel): not finished, with a new line
   * in their transcript in the last STALE_MS (an orphan never holds the state). Looked up at most every
   * AGENTS_TTL_MS per session.
   */
  async count(reg: Registration): Promise<number> {
    const t = this.now();
    const c = this.agentCounts.get(reg.sessionId);
    if (c && t >= c.at && t - c.at < AGENTS_TTL_MS) return c.n;
    const n = await runningSubagents(subagentsDir(reg.transcriptPath, reg.sessionId), this.now).catch(() => 0);
    this.agentCounts.set(reg.sessionId, { at: t, n });
    return n;
  }

  /** Forgets the sessions no longer registered. */
  prune(known: Set<string>): void {
    for (const sid of [...this.agentCounts.keys()]) if (!known.has(sid)) this.agentCounts.delete(sid);
  }
}
