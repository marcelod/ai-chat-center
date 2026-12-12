// What the system scheduler runs a little before a scheduled task (spec 2026-12-12-scheduled-tasks), through
// <state>/bin/wake.sh (wake.cmd on Windows): starts the hub if it is not running (or replaces an older one) and
// exits. The hub's own check then fires the run; this never runs anything else. One line in logs/schedule.log.
import { ensureHub } from './ensureHub.js';
import { logLine } from '../core/logFile.js';
import { isScheduleId } from '../shared/schedules.js';

export interface WakeDeps {
  ensureHub?: (notice: (msg: string) => void) => Promise<string>;
  log?: (msg: string) => void;
}

export async function wake(arg: unknown, deps: WakeDeps = {}): Promise<'ok' | 'failed'> {
  const log = deps.log ?? ((m: string) => logLine('schedule.log', m));
  const id = isScheduleId(arg) ? arg : 'unknown';
  try {
    // The URL carries the token: never logged.
    await (deps.ensureHub ?? ((notice) => ensureHub({ notice })))(log);
    log(`wake for schedule ${id}: the hub runs`);
    return 'ok';
  } catch (e) {
    log(`wake for schedule ${id} failed: ${e instanceof Error ? e.message : String(e)}`);
    return 'failed';
  }
}
