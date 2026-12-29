import { open } from 'node:fs/promises';
import type { ChatEvent } from '../../shared/types.js';
import { cacheOf, QUEUED_DEDUP_MS, TranscriptParser } from './parse.js';
import type { SkillState } from './skills.js';
import type { TranscriptCache } from '../../shared/promptCache.js';

/** How much of the end of a transcript is read first; four times more on each try that finds nothing usable. */
export const TAIL_BYTES = 64 * 1024;

/**
 * Event kinds whose creation does not depend on what came before and that close the open group of actions.
 * From the first entry that creates one on, parsing the end of the file goes exactly like parsing the whole
 * file. A prompt typed in the terminal is left out: an older Claude Code wrote a queued prompt twice, and
 * the second copy is dropped only when the first one was seen (TranscriptParser.takeQueued).
 */
function syncs(ev: ChatEvent): boolean {
  if (ev.kind === 'user') return ev.origin === 'app' || ev.shell === true;
  return ev.kind === 'assistant' || ev.kind === 'recap' || ev.kind === 'question' || ev.kind === 'toAgent';
}

export type TranscriptTail = {
  /** The last event, as a full read gives it (TranscriptReader.all().at(-1)). */
  last?: ChatEvent;
  /** The raw model id, as TranscriptReader.model() gives it. */
  model?: string;
  /** The latest `custom-title` in the part read (TranscriptReader.customTitle): best effort, older ones are not looked for. */
  title?: string;
  /**
   * The prompt cache facts of the part read (TranscriptReader.cache): the last reply is in it; a cache lifetime
   * written only before it is not looked for (the default applies).
   */
  cache?: TranscriptCache;
  /** The skills and the agent, only when the part read was the whole file. */
  skills?: SkillState;
  /** Bytes read from the end of the file (for tests and measures). */
  bytes: number;
  /** The whole file gave nothing to show and has lines it cannot read (TranscriptReader.unrecognized). */
  unrecognized?: true;
};

type Parsed = {
  last?: ChatEvent;
  model?: string;
  title?: string;
  cache?: TranscriptCache;
  skills?: SkillState;
  settled: boolean;
  unrecognized?: boolean;
  /** Offset in the buffer of the first entry parsed (after the cut first line). */
  from: number;
  /** Ids of the events created before the sync point: they may differ from a full read. */
  hidden: Set<string>;
  /** Epoch ms of the first entry parsed, NaN when none had a time. */
  firstTs: number;
};

/** The largest end of a file a connected session's reader parses before reading the file from its start. */
export const MAX_TAIL_BYTES = 4 * 1024 * 1024;

/**
 * Reads windows of the end of `file`, four times larger each time, until one settles or the whole file is read.
 * With `max`, a window larger than it is not parsed: `start` 0 and `r` unsettled (the caller reads the file).
 */
async function scanTail(file: string, keys: string[] | undefined, first: number, max = Infinity, everyEvent = false, secrets?: () => readonly string[]): Promise<{ r: Parsed; start: number; bytes: number } | null> {
  let fh;
  try {
    fh = await open(file, 'r');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
  try {
    const { size } = await fh.stat();
    for (let len = Math.min(first, size); ; len = Math.min(size, len * 4)) {
      const start = size - len;
      if (len > max && start > 0) return { r: { settled: false, from: 0, hidden: new Set(), firstTs: NaN }, start: 0, bytes: 0 };
      const buf = Buffer.allocUnsafe(len);
      let got = 0;
      while (got < len) {
        const { bytesRead } = await fh.read(buf, got, len - got, start + got);
        if (bytesRead === 0) break;
        got += bytesRead;
      }
      const r = parseTail(buf.subarray(0, got), start === 0, keys, everyEvent, secrets);
      if (r.settled || start === 0) return { r, start: start + r.from, bytes: got };
    }
  } finally {
    await fh.close();
  }
}

/**
 * The last event and the model of a transcript, read from the end of the file (spec 2026-12-01-perf-hub): an
 * ended conversation needs only these for the list, and its transcript may be tens of MB. Gives the same
 * result as reading the whole file: the tail is used only when its last event was created after a sync
 * point (see syncs) and does not depend on older entries, and it holds a model; otherwise four times as much
 * is read, up to the whole file.
 */
export async function readTranscriptTail(file: string, keys?: string[], first = TAIL_BYTES, secrets?: () => readonly string[]): Promise<TranscriptTail> {
  const found = await scanTail(file, keys, first, Infinity, false, secrets);
  if (!found) return { bytes: 0 };
  const { r, bytes } = found;
  const cache = r.cache && Object.keys(r.cache).length > 0 ? { cache: r.cache } : {};
  return { ...(r.last ? { last: r.last } : {}), ...(r.model ? { model: r.model } : {}), ...(r.title ? { title: r.title } : {}), ...cache, ...(r.skills ? { skills: r.skills } : {}), bytes, ...(r.unrecognized ? { unrecognized: true as const } : {}) };
}

/** Where a reader may start in a transcript so that what it gives from there is what a full read gives. */
export type TailStart = {
  /** Byte offset of the first entry to parse (0: the whole file). */
  start: number;
  /** Ids of the events that entries before the sync point create or update: left out by the reader. */
  hidden: Set<string>;
  /** Epoch ms of the first entry from `start` (NaN when none had a time): older user messages are before it. */
  firstTs: number;
};

/**
 * The start of a tail of `file` that a TranscriptReader can parse instead of the whole file (hub start: a
 * connected conversation is read whole only when opened). The same rules as readTranscriptTail, and the events
 * created before the sync point are hidden, so every event shown is exactly the full read's. A tail that does
 * not settle within `max` bytes gives start 0: the reader then parses the file once, from its start. Null for a
 * missing file.
 */
export async function findTailStart(file: string, keys?: string[], first = TAIL_BYTES, max = MAX_TAIL_BYTES): Promise<TailStart | null> {
  const found = await scanTail(file, keys, first, max, true);
  if (!found) return null;
  return found.start === 0 ? { start: 0, hidden: new Set(), firstTs: NaN } : { start: found.start, hidden: found.r.hidden, firstTs: found.r.firstTs };
}

/** @param everyEvent every event after the sync point must be the full read's (a reader keeps them all), not only the last. */
function parseTail(buf: Buffer, whole: boolean, keys?: string[], everyEvent = false, secrets?: () => readonly string[]): Parsed {
  // A cut first line is not an entry; a last line with no newline yet is left out, as TranscriptReader does.
  let from = 0;
  if (!whole) {
    const nl = buf.indexOf(0x0a);
    if (nl === -1) return { settled: false, from: 0, hidden: new Set(), firstTs: NaN };
    from = nl + 1;
  }
  const end = buf.lastIndexOf(0x0a) + 1;
  const lines = end > from ? buf.toString('utf8', from, end).split('\n') : [];
  const parser = new TranscriptParser(keys, secrets ? { secrets } : {});
  const events = new Map<string, ChatEvent>(); // insertion order = first appearance, as TranscriptReader
  const createdAt = new Map<string, number>(); // event id -> index of the entry that created it
  let sync = -1;
  let missesAtSync = 0;
  let firstTs = NaN;
  let entry = 0;
  let skipped = 0;
  for (const raw of lines) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      skipped++;
      continue;
    }
    entry++;
    if (Number.isNaN(firstTs)) {
      const ts = (parsed as { timestamp?: unknown } | null)?.timestamp;
      if (typeof ts === 'string') firstTs = Date.parse(ts);
    }
    for (const ev of parser.push(parsed)) {
      if (!events.has(ev.id)) {
        createdAt.set(ev.id, entry);
        if (sync === -1 && syncs(ev)) {
          sync = entry;
          missesAtSync = parser.agentNameMisses;
        }
      }
      events.set(ev.id, ev);
    }
  }
  const last = [...events.values()].at(-1);
  const model = parser.model;
  const title = parser.customTitle;
  const cache = cacheOf(parser);
  const hidden = new Set([...createdAt].filter(([, at]) => sync === -1 || at < sync).map(([id]) => id));
  const base = { from, hidden, firstTs };
  const no = { ...base, settled: false };
  if (whole) return { ...base, last, model, title, cache, skills: parser.skills.state(), settled: true, unrecognized: events.size === 0 && skipped + parser.unrecognized > 0 };
  if (!last || model === undefined || sync === -1 || createdAt.get(last.id)! <= sync) return no;
  // A subagent's hand-back is named from an earlier Agent call's result.
  if (last.kind === 'agent' || parser.agentNameMisses > missesAtSync) return no;
  // A typed prompt is dropped when a copy was queued in the 30 min before it (see syncs), and a dropped one
  // leaves the open group open: for every prompt after the sync point, the tail must cover those 30 min. An app
  // message recorded twice (queued, then as the turn it starts) is shown once: for a reader, which shows every
  // event, the same bound for its copies (a last event that is such a copy was never seen in real transcripts:
  // ended conversations keep the cheaper rule).
  for (const ev of events.values()) {
    if (ev.kind !== 'user' || ev.shell || createdAt.get(ev.id)! < sync) continue;
    if (ev.origin === 'app' && !everyEvent) continue;
    if (!(Date.parse(ev.ts) - QUEUED_DEDUP_MS >= firstTs)) return no;
  }
  return { ...base, last, model, title, cache, settled: true };
}
