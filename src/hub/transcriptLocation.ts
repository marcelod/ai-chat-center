import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { claudeConfigDir, isActive, updateRegistration, type Registration } from '../core/registry.js';
import { findMovedTranscript, transcriptCwd } from './relocateTranscript.js';
import { isFolder, walkBackToCheckout, type FolderCheck } from './sessionFolder.js';
import { sameFolder } from './folders.js';

/** Claude Code creates the transcript with the /cc prompt: still missing this long after connecting, it is not written. */
const TRANSCRIPT_MISSING_AFTER_MS = 15_000;
/** How often the hub searches again for a transcript that is gone (see relocated). */
const RELOCATE_RETRY_MS = 10_000;
/** For an ended session the wait doubles after each search that finds nothing, up to this. */
const RELOCATE_RETRY_MAX_MS = 60 * 60_000;

/** A registration after the moved-transcript check; `exists`: the transcript is there (null: unknown, not ENOENT). */
export type Located = { reg: Registration; exists: boolean | null };

export interface LocatorOptions {
  /** Whether a folder exists (default: stat). */
  isDir?: FolderCheck;
  /** The home folder, never a folder walked back to (default: os.homedir()). */
  home?: string;
  platform?: NodeJS.Platform;
}

/** Where a session's transcript is: found again when Claude Code moved it, and whether it is written at all. */
export class TranscriptLocator {
  /** Per session: when the last search for its moved transcript ran, and how long to wait before the next. */
  private relocateTries = new Map<string, { at: number; wait: number }>();
  /**
   * Per connected session whose transcript was just followed: its size then. Its folder is read once the file has
   * grown, not at once: the line written last before the move may still be from the folder it left (a worktree
   * being exited, then deleted), and that folder was recorded for good (backlog 2026-12-04).
   */
  private followed = new Map<string, number>();
  private readonly isDir: FolderCheck;
  private readonly home: string;
  private readonly platform: NodeJS.Platform;

  constructor(
    private readonly now: () => number,
    o: LocatorOptions = {},
  ) {
    this.isDir = o.isDir ?? isFolder;
    this.home = o.home ?? os.homedir();
    this.platform = o.platform ?? process.platform;
  }

  /**
   * The registered transcript is gone: Claude Code moved it (a session that entered a worktree writes under
   * <project>--claude-worktrees-<name>). Finds <id>.jsonl in the other project folders of its Claude config
   * dir and records the new path, so reading (and the subagents beside it) goes on, and the folder of the
   * transcript's last line once it has grown (see followed). Searched at
   * most every RELOCATE_RETRY_MS per connected session; for an ended one (whose transcript may simply have
   * been deleted) the wait doubles after each miss, up to RELOCATE_RETRY_MAX_MS.
   */
  async relocated(reg: Registration): Promise<Registration> {
    return (await this.locate(reg)).reg;
  }

  /** relocated, also telling whether the transcript is there (one stat serves both, see transcriptMissing). */
  async locate(reg: Registration): Promise<Located> {
    try {
      const st = await fs.stat(reg.transcriptPath);
      this.relocateTries.delete(reg.sessionId);
      const size = this.followed.get(reg.sessionId);
      if (size !== undefined && (st.size > size || !isActive(reg))) {
        this.followed.delete(reg.sessionId);
        return { reg: await this.recordFolder(reg), exists: true };
      }
      return { reg, exists: true };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return { reg, exists: null };
    }
    const sid = reg.sessionId;
    const t = this.now();
    const last = this.relocateTries.get(sid);
    if (last !== undefined && t >= last.at && t - last.at < last.wait) return { reg, exists: false };
    const wait = !isActive(reg) && last ? Math.min(last.wait * 2, RELOCATE_RETRY_MAX_MS) : RELOCATE_RETRY_MS;
    this.relocateTries.set(sid, { at: t, wait });
    const projects = path.join(reg.configDir ? path.resolve(reg.configDir) : claudeConfigDir(), 'projects');
    const found = await findMovedTranscript(reg.transcriptPath, sid, projects).catch(() => null);
    if (!found) return { reg, exists: false };
    this.relocateTries.delete(sid);
    const patch = { transcriptPath: found };
    const next = (await updateRegistration(sid, patch, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {})) ?? { ...reg, ...patch };
    // An ended session writes no more: its last line is final, read now. A running one: at a later lookup.
    if (!isActive(reg)) return { reg: await this.recordFolder(next), exists: true };
    this.followed.set(sid, (await fs.stat(found).catch(() => null))?.size ?? 0);
    return { reg: next, exists: true };
  }

  /**
   * Records the folder of the transcript's last line as the session's folder. When that folder no longer exists (a
   * worktree deleted since), the main checkout it was in, walking back (never the home folder); when none exists,
   * the registered folder stays.
   */
  private async recordFolder(reg: Registration): Promise<Registration> {
    const cwd = await transcriptCwd(reg.transcriptPath);
    if (!cwd) return reg;
    const folder = (await this.isDir(cwd)) ? cwd : await walkBackToCheckout(cwd, this.isDir, this.home, this.platform);
    if (!folder || sameFolder(folder, reg.cwd, this.platform)) return reg;
    const next = await updateRegistration(reg.sessionId, { cwd: folder }, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {});
    return next ?? reg;
  }

  /**
   * The session's transcript does not exist some time after it connected: Claude Code is not writing it
   * (a claude started from a terminal that inherited another session's CLAUDE_CODE_* variables runs as a
   * child session and keeps no transcript). Messages are still delivered, but the app sees neither them nor
   * the replies, so it says why instead of showing them as not delivered.
   */
  transcriptMissing(exists: boolean | null, connectedAt: string): boolean {
    return exists === false && this.now() - (Date.parse(connectedAt) || 0) >= TRANSCRIPT_MISSING_AFTER_MS;
  }

  /** Forgets the sessions no longer registered. */
  prune(known: Set<string>): void {
    for (const sid of [...this.relocateTries.keys()]) if (!known.has(sid)) this.relocateTries.delete(sid);
    for (const sid of [...this.followed.keys()]) if (!known.has(sid)) this.followed.delete(sid);
  }
}
