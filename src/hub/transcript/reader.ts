import { open, stat } from 'node:fs/promises';
import { StringDecoder } from 'node:string_decoder';
import type { ChatEvent, RejectedCommand } from '../../shared/types.js';
import { cacheOf, TranscriptParser, type ParserOptions } from './parse.js';
import { readSkills, type SkillState } from './skills.js';
import { findTailStart } from './tail.js';
import type { TranscriptCache } from '../../shared/promptCache.js';

const CHUNK = 64 * 1024;

export class TranscriptReader {
  private offset = 0;
  /** Pieces of the current incomplete line (joined only once its newline arrives: linear time). */
  private partial: string[] = [];
  private decoder = new StringDecoder('utf8');
  private parser: TranscriptParser;
  private events = new Map<string, ChatEvent>(); // insertion order = first appearance (replaced by readAll)
  private chain: Promise<unknown> = Promise.resolve();
  /** Number of non-empty lines that were not valid JSON. */
  skipped = 0;
  /** The first read may start near the end (opts.tail); done once per reader. */
  private tailTried = false;
  /** Offset where reading started: the bytes before it (the head) are not read yet. */
  private headEnd = 0;
  /** Ids of events that the entries of the tail before its sync point create or update (see findTailStart). */
  private hidden = new Set<string>();
  /** Epoch ms of the first entry of the tail (NaN: unknown), while the head is not read. */
  private tailFirstTs = NaN;
  /** Bytes read from the file so far, the head included once read (for tests and measures). */
  private read = 0;

  /**
   * @param opts.tail when the transcript is larger than this many bytes, the first read parses only its end (from
   * a point where the result is the full read's, see findTailStart) and `readAll` reads the rest when the
   * conversation is opened. Without it the whole file is read.
   */
  constructor(
    readonly path: string,
    readonly keys?: string[],
    private readonly opts: ParserOptions & { tail?: number } = {},
  ) {
    this.parser = new TranscriptParser(keys, opts);
  }

  /** The beginning of the transcript is not read yet (a tail start): `all()` holds only the latest events. */
  headUnread(): boolean {
    return this.headEnd > 0;
  }

  /** Epoch ms before which every unread event lies, while partial; undefined otherwise. */
  unreadBefore(): number | undefined {
    return this.headEnd > 0 && !Number.isNaN(this.tailFirstTs) ? this.tailFirstTs : undefined;
  }

  /** Bytes read so far. */
  bytesRead(): number {
    return this.read;
  }

  /**
   * Reads the beginning left out by a tail start, so that `all()` and the session details are the full read's.
   * Emits nothing: the events it finds are older than those already given (the next `readNew` goes on from where
   * reading stopped). Runs in turn with readNew.
   */
  readAll(): Promise<void> {
    const run = this.chain.then(() => this.doReadAll());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async doReadAll(): Promise<void> {
    if (this.headEnd === 0) return;
    // Parsed on the side and swapped in one step: a list built meanwhile still sees the tail's state, never a
    // half-read one.
    const fresh = new TranscriptReader(this.path, this.keys, { diffs: this.opts.diffs, sidechain: this.opts.sidechain, secrets: this.opts.secrets });
    await fresh.doRead(this.offset);
    if (fresh.offset !== this.offset) return; // the file shrank meanwhile: the next readNew starts over
    this.partial = fresh.partial;
    this.decoder = fresh.decoder;
    this.parser = fresh.parser;
    this.events = fresh.events;
    this.skipped = fresh.skipped;
    this.read += fresh.read;
    this.headEnd = 0;
    this.hidden = new Set();
    this.tailFirstTs = NaN;
  }

  /** Events produced since the last call (updated events keep their id). */
  readNew(): Promise<ChatEvent[]> {
    const run = this.chain.then(() => this.doRead());
    this.chain = run.catch(() => undefined);
    return run;
  }

  /** Consolidated list: first-appearance order, latest version of each id. */
  all(): ChatEvent[] {
    return [...this.events.values()];
  }

  /** Raw model id of the latest assistant reply, if any. */
  model(): string | undefined {
    return this.parser.model;
  }

  /** When the latest turn ended by Esc or an API error, if any. */
  turnEndedAt(): string | undefined {
    return this.parser.turnEndedAt;
  }

  /** Effort level of the latest `/effort`, while no reply came after it (see TranscriptParser.effortCommand). */
  effortCommand(): string | undefined {
    return this.parser.effortCommand;
  }

  /** Effort level the latest reply ran at, when it says so (see TranscriptParser.effort). */
  effort(): string | undefined {
    return this.parser.effort;
  }

  /** The latest command Claude Code rejected as unknown, if any. */
  rejectedCommand(): RejectedCommand | undefined {
    return this.parser.rejectedCommand;
  }

  /** The name the person gave the conversation in Claude Code (`-n`, `/rename`), if any (see TranscriptParser). */
  customTitle(): string | undefined {
    return this.parser.customTitle;
  }

  /** Claude Code version recorded in the latest transcript lines, if any. */
  claudeVersion(): string | undefined {
    return this.parser.claudeVersion;
  }

  /**
   * Nothing could be shown and some lines were of a shape the parser does not know (not JSON, or user and
   * assistant entries it cannot read): most likely a newer Claude Code transcript format. The app says so
   * instead of showing an empty chat. Bookkeeping lines alone (a new session) do not count.
   */
  unrecognized(): boolean {
    return this.events.size === 0 && this.skipped + this.parser.unrecognized > 0;
  }

  /** What the prompt cache warning needs (see shared/promptCache.ts). */
  cache(): TranscriptCache {
    return cacheOf(this.parser);
  }

  /** The skills loaded and the agent; undefined while the beginning is not read (see readSkills). */
  skills(): SkillState | undefined {
    return this.parser.skills.state();
  }

  /** Reads only the skills of the part left out by a tail start (one light pass, see transcript/skills.ts). */
  async readHeadSkills(): Promise<void> {
    if (this.skills()) return;
    const { parser, headEnd } = this;
    const head = await readSkills(this.path, headEnd);
    // Not when the conversation was opened (readAll) or the file started over meanwhile: that parser read it all.
    if (this.parser === parser && !parser.skills.state()) parser.skills.join(head);
  }

  /** Tokens in the context now, and the last compaction (see TranscriptParser). */
  context(): { tokens?: number; lastCompactAt?: string } {
    const { contextTokens: tokens, lastCompact } = this.parser;
    return { ...(tokens !== undefined ? { tokens } : {}), ...(lastCompact ? { lastCompactAt: lastCompact.at } : {}) };
  }

  private reset(): void {
    this.offset = 0;
    this.partial = [];
    this.decoder = new StringDecoder('utf8');
    this.parser = new TranscriptParser(this.keys, this.opts);
    this.events.clear();
    this.skipped = 0;
    this.headEnd = 0;
    this.hidden.clear();
    this.tailFirstTs = NaN;
  }

  /** On the first read of a large transcript (opts.tail), where to start instead of 0. */
  private async startTail(): Promise<void> {
    this.tailTried = true;
    const limit = this.opts.tail;
    if (limit === undefined) return;
    try {
      if ((await stat(this.path)).size <= limit) return;
    } catch {
      return; // missing: the read below says so
    }
    const t = await findTailStart(this.path, this.keys, limit);
    if (!t || t.start === 0) return;
    this.offset = t.start;
    this.headEnd = t.start;
    this.parser.skills.hold();
    this.hidden = t.hidden;
    this.tailFirstTs = t.firstTs;
  }

  /** @param until read up to this offset only (readAll), not to the end of the file. */
  private async doRead(until?: number): Promise<ChatEvent[]> {
    if (!this.tailTried && this.offset === 0) await this.startTail();
    if (this.offset > 0 && until === undefined) {
      // Nothing new (most polls): one stat instead of open, stat and close. A shorter file is handled below.
      try {
        if ((await stat(this.path)).size === this.offset) return [];
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw err;
      }
    }
    let handle;
    try {
      handle = await open(this.path, 'r');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
    const out = new Map<string, ChatEvent>();
    try {
      const { size: fileSize } = await handle.stat();
      if (fileSize < this.offset) this.reset();
      const size = until === undefined ? fileSize : Math.min(until, fileSize);
      const buf = Buffer.allocUnsafe(CHUNK);
      while (this.offset < size) {
        const { bytesRead } = await handle.read(buf, 0, Math.min(CHUNK, size - this.offset), this.offset);
        if (bytesRead === 0) break;
        this.offset += bytesRead;
        this.read += bytesRead;
        // Scan only the newly decoded text for newlines.
        const text = this.decoder.write(buf.subarray(0, bytesRead));
        let start = 0;
        for (let nl = text.indexOf('\n'); nl !== -1; nl = text.indexOf('\n', start)) {
          this.partial.push(text.slice(start, nl));
          const raw = this.partial.join('');
          this.partial = [];
          this.consume(raw, out);
          start = nl + 1;
        }
        if (start < text.length) this.partial.push(text.slice(start));
      }
    } finally {
      await handle.close();
    }
    return [...out.values()];
  }

  private consume(raw: string, out: Map<string, ChatEvent>): void {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (!line.trim()) return;
    let entry: unknown;
    try {
      entry = JSON.parse(line);
    } catch {
      this.skipped++;
      return;
    }
    for (const ev of this.parser.push(entry)) {
      if (this.hidden.has(ev.id)) continue;
      this.events.set(ev.id, ev);
      out.delete(ev.id); // keep latest version, ordered by last update
      out.set(ev.id, ev);
    }
  }
}
