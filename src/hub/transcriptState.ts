import type { ChatEvent } from '../shared/types.js';
import { trustedKeys, type Registration } from '../core/registry.js';
import { TranscriptReader } from './transcript/reader.js';
import { readTranscriptTail, TAIL_BYTES } from './transcript/tail.js';
import type { SkillState } from './transcript/skills.js';
import type { TranscriptCache } from '../shared/promptCache.js';

export type Entry = { reader: TranscriptReader; read: boolean; /** Ids already sent by the reader this one replaced. */ seen?: Set<string> };

/**
 * What the hub has read of each transcript: a cached reader per active session, the events read but not yet sent
 * by a poll, and for an ended session only its last event, model and whether it had lines the hub cannot read.
 */
export class TranscriptState {
  private readers = new Map<string, Entry>(); // active sessions only
  private pending = new Map<string, ChatEvent[]>(); // read but not yet emitted by poll
  private lastEvents = new Map<string, ChatEvent | undefined>(); // disconnected sessions
  private lastModels = new Map<string, string | undefined>(); // disconnected sessions
  private lastTitles = new Map<string, string | undefined>(); // disconnected sessions
  private lastCaches = new Map<string, TranscriptCache | undefined>(); // disconnected sessions
  private lastSkills = new Map<string, SkillState | undefined>(); // disconnected sessions
  /** Light passes over the beginning of transcripts read from their end, one at a time (see skills). */
  private skillScans: Promise<unknown> = Promise.resolve();
  private toScan: { sid: string; reader: TranscriptReader }[] = [];
  private scanned = new WeakSet<TranscriptReader>();
  /** Disconnected sessions whose transcript gave nothing and has lines the hub cannot read. */
  private unrecognizedEnded = new Map<string, boolean>();

  /** @param secrets the hub's secrets hidden in action outputs by value (the token, the install secret). */
  constructor(private readonly secrets?: () => readonly string[]) {}

  /** Cached reader of an active session; replaced when its transcript (resume) or keys change. */
  entry(reg: Registration): Entry {
    const sid = reg.sessionId;
    const keys = trustedKeys(reg);
    let e = this.readers.get(sid);
    let seen: Set<string> | undefined;
    if (e && (e.reader.path !== reg.transcriptPath || (e.reader.keys ?? []).join() !== keys.join())) {
      // Same keys, new path: the transcript moved (a worktree) or the session resumed. Events already sent
      // are not sent again (they would come back as unread); the pending ones still go out.
      if ((e.reader.keys ?? []).join() === keys.join()) seen = new Set(e.reader.all().map((ev) => ev.id));
      else this.pending.delete(sid);
      this.readers.delete(sid);
      e = undefined;
    }
    if (!e) {
      // Only the end of a large transcript until the conversation is opened (events): the list needs little.
      e = { reader: new TranscriptReader(reg.transcriptPath, keys, { tail: TAIL_BYTES, ...(this.secrets ? { secrets: this.secrets } : {}) }), read: false, ...(seen ? { seen } : {}) };
      this.readers.set(sid, e);
    }
    return e;
  }

  /** Read new events, buffering them for the next poll so no consumer steals them. */
  async refresh(sid: string, e: Entry): Promise<void> {
    let evs = await e.reader.readNew();
    e.read = true;
    if (e.seen) {
      const seen = e.seen;
      const pendingIds = new Set((this.pending.get(sid) ?? []).map((ev) => ev.id));
      evs = evs.filter((ev) => !seen.has(ev.id) && !pendingIds.has(ev.id));
      delete e.seen;
    }
    if (evs.length) this.pending.set(sid, [...(this.pending.get(sid) ?? []), ...evs]);
  }

  async lastEventOf(reg: Registration): Promise<ChatEvent | undefined> {
    const sid = reg.sessionId;
    if (this.lastEvents.has(sid)) return this.lastEvents.get(sid);
    const existing = this.readers.get(sid);
    if (existing) {
      await this.refresh(sid, existing);
      return existing.reader.all().at(-1); // poll evicts and caches it
    }
    // An ended conversation: only its last event and model, from the end of the file (spec 2026-12-01-perf-hub).
    const { last, model, title, cache, skills, unrecognized } = await readTranscriptTail(reg.transcriptPath, trustedKeys(reg), undefined, this.secrets);
    this.lastEvents.set(sid, last);
    this.lastModels.set(sid, model);
    this.lastTitles.set(sid, title);
    this.lastCaches.set(sid, cache);
    this.lastSkills.set(sid, skills);
    this.unrecognizedEnded.set(sid, unrecognized === true);
    return last;
  }

  /** The cached reader of a session, if it has one (active, or ended since the last poll). */
  reader(sid: string): TranscriptReader | undefined {
    return this.readers.get(sid)?.reader;
  }

  /** The model of an ended session (its tail, or the reader not yet evicted). */
  endedModel(sid: string): string | undefined {
    return this.lastModels.get(sid) ?? this.readers.get(sid)?.reader.model();
  }

  /** The name given in Claude Code (`-n`, `/rename`) of an ended session, if its transcript holds one. */
  endedTitle(sid: string): string | undefined {
    return this.lastTitles.get(sid) ?? this.readers.get(sid)?.reader.customTitle();
  }

  /** The prompt cache facts of an ended session's transcript (see shared/promptCache.ts). */
  endedCache(sid: string): TranscriptCache | undefined {
    return this.lastCaches.get(sid) ?? this.readers.get(sid)?.reader.cache();
  }

  /**
   * The skills and the agent of a session's transcript; undefined when they are not known without reading more. For
   * an active session read from its end, that reading is asked for here, once, and done by scanSkills: the answer
   * comes with a later list. An ended one is never read for this.
   */
  skills(sid: string, ended: boolean): SkillState | undefined {
    const reader = this.readers.get(sid)?.reader;
    if (ended) return this.lastSkills.get(sid) ?? reader?.skills();
    const known = reader?.skills();
    if (reader && !known && !this.scanned.has(reader)) {
      this.scanned.add(reader);
      this.toScan.push({ sid, reader });
    }
    return known;
  }

  /**
   * Starts the readings skills() asked for, in the background: called once a list is built, so none delays it. `then`
   * runs after them, in the same queue (see SkillRecovery).
   */
  scanSkills(then?: () => Promise<void>): void {
    for (const { sid, reader } of this.toScan.splice(0)) {
      this.skillScans = this.skillScans.then(() => (this.readers.get(sid)?.reader === reader ? reader.readHeadSkills() : undefined)).catch(() => {});
    }
    if (then) this.skillScans = this.skillScans.then(then).catch(() => {});
  }

  /** Whether an ended session's transcript has lines the hub cannot read. */
  endedUnrecognized(sid: string): boolean {
    return this.unrecognizedEnded.get(sid) ?? this.readers.get(sid)?.reader.unrecognized() ?? false;
  }

  /** Whether the session has a cached reader. */
  hasReader(sid: string): boolean {
    return this.readers.has(sid);
  }

  /**
   * A session that just disconnected (it has a reader): its final read, then its reader is evicted (its last
   * event, model and unreadable lines are kept).
   */
  async evict(sid: string): Promise<void> {
    // final read of a just-disconnected session, then evict its reader
    const e = this.readers.get(sid)!;
    await this.refresh(sid, e);
    this.lastEvents.set(sid, e.reader.all().at(-1));
    this.lastModels.set(sid, e.reader.model());
    this.lastTitles.set(sid, e.reader.customTitle());
    this.lastCaches.set(sid, e.reader.cache());
    this.lastSkills.set(sid, e.reader.skills());
    this.unrecognizedEnded.set(sid, e.reader.unrecognized());
    this.readers.delete(sid);
  }

  /** The events read since the last poll, taken (the next call gets only newer ones). */
  takePending(sid: string): ChatEvent[] | undefined {
    const events = this.pending.get(sid);
    this.pending.delete(sid);
    return events;
  }

  /** Forgets the sessions no longer registered. */
  prune(known: Set<string>): void {
    for (const m of [this.readers, this.pending, this.lastEvents, this.lastModels, this.lastTitles, this.lastCaches, this.lastSkills, this.unrecognizedEnded] as Map<string, unknown>[]) {
      for (const sid of [...m.keys()]) if (!known.has(sid)) m.delete(sid);
    }
  }
}
