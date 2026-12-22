// Side questions (`/btw`) of a session: side-questions/<sid>.json, written by the hub only. Also the hand-over from
// the SubagentStop hook, which gives the hub the answer: side-answers/<sid>/ask.json says a question is under way,
// and the hook leaves the texts it sees meanwhile next to it.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, plainReader, readJson, removeFile, writeJsonAtomic, type StateReader } from './fsAtomic.js';
import { paths } from './paths.js';
import { MAX_SIDE_QUESTIONS, type SideQuestion, type SideSummary } from '../shared/sideQuestions.js';

/** A longer answer is cut: the list is read whole. */
export const MAX_SIDE_ANSWER = 200_000;

/** Questions this hub is waiting on. Memory only: an `asking` entry not here was cut short with its hub. */
export const activeSides = new Set<string>();

/** `claude agents` may be read a moment before the panel closed, and its answer is kept for a few seconds. */
const PANEL_GRACE_MS = 5000;
const panels = new Map<string, number>();
/** The hub has a side question's panel open in the session (`open`), or has just closed it. */
export const markSidePanel = (sid: string, open: boolean, now = Date.now()) => void panels.set(sid, open ? Infinity : now + PANEL_GRACE_MS);
/**
 * Whether a session's "waiting" may only be that panel: `claude agents` calls the overlay an open dialog. The app
 * must not take it for something Claude asks.
 */
export const sidePanelOpen = (sid: string, now = Date.now()): boolean => (panels.get(sid) ?? 0) > now;

const isEntry = (e: unknown): e is SideQuestion => {
  const q = e as Partial<SideQuestion> | null;
  return !!q && typeof q === 'object' && typeof q.id === 'string' && typeof q.at === 'string' && typeof q.question === 'string'
    && (q.status === 'asking' || q.status === 'answered' || q.status === 'failed');
};

/** The questions of a session, oldest first. */
export async function listSides(sid: string, read: StateReader = plainReader): Promise<SideQuestion[]> {
  const d = await read.json<{ items?: unknown }>(paths().sideQuestionsFile(sid));
  if (!Array.isArray(d?.items)) return [];
  return d.items.filter(isEntry).map((q) => (q.status === 'asking' && !activeSides.has(q.id) ? { ...q, status: 'failed' as const, reason: 'interrupted' as const } : q));
}

export async function sideSummary(sid: string, read: StateReader = plainReader): Promise<SideSummary | null> {
  const list = await listSides(sid, read);
  const last = list[list.length - 1];
  return last ? { n: list.length, rev: `${last.id}:${last.status}` } : null;
}

const chains = new Map<string, Promise<unknown>>();
/** One read-modify-write of a session's file at a time (only the hub writes it). */
function change(sid: string, fn: (list: SideQuestion[]) => SideQuestion[]): Promise<void> {
  const file = paths().sideQuestionsFile(sid);
  const run = (chains.get(sid) ?? Promise.resolve()).then(async () => {
    const next = fn(await listSides(sid)).slice(-MAX_SIDE_QUESTIONS);
    if (next.length) await writeJsonAtomic(file, { items: next });
    else await removeFile(file);
  });
  const tail = run.catch(() => {}).finally(() => {
    if (chains.get(sid) === tail) chains.delete(sid);
  });
  chains.set(sid, tail);
  return run;
}

export const addSide = (sid: string, q: SideQuestion) => change(sid, (l) => [...l, q]);
/** Changes one entry; one deleted meanwhile stays deleted. */
export const updateSide = (sid: string, id: string, p: Partial<SideQuestion>) => change(sid, (l) => l.map((q) => (q.id === id ? { ...q, ...p } : q)));
export const deleteSide = (sid: string, id: string) => change(sid, (l) => l.filter((q) => q.id !== id));
export const deleteSides = (sid: string) => change(sid, () => []);

/** A Resume that became a copy takes the list along. */
export async function copySides(from: string, to: string): Promise<void> {
  const old = await listSides(from);
  if (!old.length) return;
  await change(to, (l) => [...old.filter((q) => !l.some((x) => x.id === q.id)), ...l].sort((a, b) => a.at.localeCompare(b.at)));
}

const askFile = (sid: string) => path.join(paths().sideAnswersDir(sid), 'ask.json');

/** Tells the hook a question is under way, until `until` (epoch ms). */
export async function openAsk(sid: string, until: number): Promise<void> {
  await closeAsk(sid);
  await writeJsonAtomic(askFile(sid), { until });
}

export async function closeAsk(sid: string): Promise<void> {
  await fs.rm(paths().sideAnswersDir(sid), { recursive: true, force: true });
}

export async function askOpen(sid: string, now = Date.now()): Promise<boolean> {
  const a = await readJson<{ until?: unknown }>(askFile(sid));
  return typeof a?.until === 'number' && a.until > now;
}

/** From the hook: a text (secrets already masked) that may be the answer. */
export async function putCandidate(sid: string, text: string): Promise<void> {
  const dir = paths().sideAnswersDir(sid);
  await ensureDir(dir);
  await writeJsonAtomic(path.join(dir, `${crypto.randomUUID()}.json`), { text });
}

export async function candidates(sid: string): Promise<string[]> {
  const dir = paths().sideAnswersDir(sid);
  const out: string[] = [];
  for (const n of await fs.readdir(dir).catch(() => [] as string[])) {
    if (n === 'ask.json' || !n.endsWith('.json')) continue;
    const c = await readJson<{ text?: unknown }>(path.join(dir, n));
    if (typeof c?.text === 'string') out.push(c.text);
  }
  return out;
}
