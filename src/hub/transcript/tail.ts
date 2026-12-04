import { open } from 'node:fs/promises';
import type { ChatEvent } from '../../shared/types.js';
import { QUEUED_DEDUP_MS, TranscriptParser } from './parse.js';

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
  /** Bytes read from the end of the file (for tests and measures). */
  bytes: number;
  /** The whole file gave nothing to show and has lines it cannot read (TranscriptReader.unrecognized). */
  unrecognized?: true;
};

/**
 * The last event and the model of a transcript, read from the end of the file (spec 2026-12-01-perf-hub): an
 * ended conversation needs only these for the list, and its transcript may be tens of MB. Gives the same
 * result as reading the whole file: the tail is used only when its last event was created after a sync
 * point (see syncs) and does not depend on older entries, and it holds a model; otherwise four times as much
 * is read, up to the whole file.
 */
export async function readTranscriptTail(file: string, keys?: string[], first = TAIL_BYTES): Promise<TranscriptTail> {
  let fh;
  try {
    fh = await open(file, 'r');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { bytes: 0 };
    throw err;
  }
  try {
    const { size } = await fh.stat();
    for (let len = Math.min(first, size); ; len = Math.min(size, len * 4)) {
      const start = size - len;
      const buf = Buffer.allocUnsafe(len);
      let got = 0;
      while (got < len) {
        const { bytesRead } = await fh.read(buf, got, len - got, start + got);
        if (bytesRead === 0) break;
        got += bytesRead;
      }
      const r = parseTail(buf.subarray(0, got), start === 0, keys);
      if (r.settled || start === 0) return { ...(r.last ? { last: r.last } : {}), ...(r.model ? { model: r.model } : {}), bytes: got, ...(r.unrecognized ? { unrecognized: true as const } : {}) };
    }
  } finally {
    await fh.close();
  }
}

function parseTail(buf: Buffer, whole: boolean, keys?: string[]): { last?: ChatEvent; model?: string; settled: boolean; unrecognized?: boolean } {
  // A cut first line is not an entry; a last line with no newline yet is left out, as TranscriptReader does.
  let from = 0;
  if (!whole) {
    const nl = buf.indexOf(0x0a);
    if (nl === -1) return { settled: false };
    from = nl + 1;
  }
  const end = buf.lastIndexOf(0x0a) + 1;
  const lines = end > from ? buf.toString('utf8', from, end).split('\n') : [];
  const parser = new TranscriptParser(keys);
  const events = new Map<string, ChatEvent>(); // insertion order = first appearance, as TranscriptReader
  const createdAt = new Map<string, number>(); // event id -> index of the entry that created it
  let sync = -1;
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
        if (sync === -1 && syncs(ev)) sync = entry;
      }
      events.set(ev.id, ev);
    }
  }
  const last = [...events.values()].at(-1);
  const model = parser.model;
  if (whole) return { last, model, settled: true, unrecognized: events.size === 0 && skipped + parser.unrecognized > 0 };
  if (!last || model === undefined || sync === -1 || createdAt.get(last.id)! <= sync) return { settled: false };
  // A subagent's hand-back is named from the earlier Agent call's result.
  if (last.kind === 'agent') return { settled: false };
  // A typed prompt is dropped when a copy was queued in the 30 min before it (see syncs), and a dropped one
  // leaves the open group open: for every prompt after the sync point, the tail must cover those 30 min.
  for (const ev of events.values()) {
    if (ev.kind !== 'user' || ev.origin !== 'terminal' || ev.shell || createdAt.get(ev.id)! <= sync) continue;
    if (!(Date.parse(ev.ts) - QUEUED_DEDUP_MS >= firstTs)) return { settled: false };
  }
  return { last, model, settled: true };
}
