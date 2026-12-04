import fs from 'node:fs/promises';
import path from 'node:path';
import { claudeConfigDir, isActive, updateRegistration, type Registration } from '../core/registry.js';
import { findMovedTranscript, transcriptCwd } from './relocateTranscript.js';

/** Claude Code creates the transcript with the /cc prompt: still missing this long after connecting, it is not written. */
const TRANSCRIPT_MISSING_AFTER_MS = 15_000;
/** How often the hub searches again for a transcript that is gone (see relocated). */
const RELOCATE_RETRY_MS = 10_000;
/** For an ended session the wait doubles after each search that finds nothing, up to this. */
const RELOCATE_RETRY_MAX_MS = 60 * 60_000;

/** A registration after the moved-transcript check; `exists`: the transcript is there (null: unknown, not ENOENT). */
export type Located = { reg: Registration; exists: boolean | null };

/** Where a session's transcript is: found again when Claude Code moved it, and whether it is written at all. */
export class TranscriptLocator {
  /** Per session: when the last search for its moved transcript ran, and how long to wait before the next. */
  private relocateTries = new Map<string, { at: number; wait: number }>();

  constructor(private readonly now: () => number) {}

  /**
   * The registered transcript is gone: Claude Code moved it (a session that entered a worktree writes under
   * <project>--claude-worktrees-<name>). Finds <id>.jsonl in the other project folders of its Claude config
   * dir and records the new path and folder, so reading (and the subagents beside it) goes on. Searched at
   * most every RELOCATE_RETRY_MS per connected session; for an ended one (whose transcript may simply have
   * been deleted) the wait doubles after each miss, up to RELOCATE_RETRY_MAX_MS.
   */
  async relocated(reg: Registration): Promise<Registration> {
    return (await this.locate(reg)).reg;
  }

  /** relocated, also telling whether the transcript is there (one stat serves both, see transcriptMissing). */
  async locate(reg: Registration): Promise<Located> {
    try {
      await fs.stat(reg.transcriptPath);
      this.relocateTries.delete(reg.sessionId);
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
    const cwd = await transcriptCwd(found);
    const patch = { transcriptPath: found, ...(cwd ? { cwd } : {}) };
    const next = await updateRegistration(sid, patch, isActive(reg) ? { ifConnectedAt: reg.connectedAt } : {});
    return { reg: next ?? { ...reg, ...patch }, exists: true };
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
  }
}
