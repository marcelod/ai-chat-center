import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths } from './paths.js';
import { ensureDir, FILE_MODE, withFsRetry, type StateReader } from './fsAtomic.js';
import { signMessage } from './secret.js';
import { isAlive } from './lock.js';

/** `sig`: HMAC by the hub (secret.ts); the waiter delivers only messages whose signature checks out. */
export type InboxMessage = { id: string; text: string; createdAt: string; sig?: string };

// File name: <epochMs zero-padded to 15>-<counter zero-padded to 6>-<uuid>.msg.
// Lexical order == time order; the in-process counter breaks ties within the same ms
// (the uuid is only for uniqueness across processes).
let counter = 0;

// ENOENT: already taken by another drain. EPERM/EBUSY: Windows races on a file being deleted/opened.
const isRace = (e: unknown) => ['ENOENT', 'EPERM', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '');

export async function enqueue(sid: string, text: string): Promise<InboxMessage> {
  const dir = paths().inboxDir(sid);
  await ensureDir(dir);
  const now = Date.now();
  const msg = await signMessage(sid, { id: crypto.randomUUID(), text, createdAt: new Date(now).toISOString() });
  counter = (counter + 1) % 1_000_000;
  const name = `${String(now).padStart(15, '0')}-${String(counter).padStart(6, '0')}-${msg.id}.msg`;
  const tmp = path.join(dir, `.${msg.id}.tmp`); // never ends in .msg
  try {
    await fs.writeFile(tmp, JSON.stringify(msg), { encoding: 'utf8', mode: FILE_MODE });
    await withFsRetry(() => fs.rename(tmp, path.join(dir, name)));
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
  return msg;
}

async function list(sid: string): Promise<string[]> {
  const dir = paths().inboxDir(sid);
  try {
    return (await fs.readdir(dir)).filter((n) => n.endsWith('.msg')).sort().map((n) => path.join(dir, n));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

async function readMsg(file: string): Promise<InboxMessage | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as InboxMessage;
  } catch (e) {
    if (isRace(e)) return null;
    if (e instanceof SyntaxError) return null;
    throw e;
  }
}

export async function peek(sid: string): Promise<InboxMessage[]> {
  const out: InboxMessage[] = [];
  for (const f of await list(sid)) {
    const m = await readMsg(f);
    if (m) out.push(m);
  }
  return out;
}

const READ_RETRIES = 3;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Claimed files are named `<name>.msg.claimed-<claim epoch ms>-<uuid>`. */
const CLAIMED_RE = /\.msg\.claimed-(?:(\d{13,})-)?/;

/** Reads a claimed message, retrying a failed read 3 times. 'malformed' for bad JSON, 'unreadable' if every try failed. */
async function readClaimed(file: string): Promise<InboxMessage | 'malformed' | 'unreadable'> {
  for (let attempt = 0; ; attempt++) {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8')) as InboxMessage;
    } catch (e) {
      if (e instanceof SyntaxError) return 'malformed';
      if (attempt >= READ_RETRIES) return 'unreadable';
      await sleep(20 + Math.floor(Math.random() * 31));
    }
  }
}

/** Suffix of the exclusive claim marker of a queued `<name>.msg`. */
const CLAIM_MARK = '.claim';
/** A drain holds a claim marker for one rename (milliseconds): one older than this was left behind. */
const MARKER_STALE_MS = 60_000;

/** A marker that cannot be removed is swept later (sweepClaimed); until then it only delays that message. */
async function removeMarker(marker: string): Promise<void> {
  try {
    await withFsRetry(() => fs.rm(marker, { force: true }));
  } catch {
    /* swept later */
  }
}

/** What a drain does with a claimed message (see drain). */
export type Verdict = 'deliver' | 'unsigned' | 'drop';
/** Suffix of a message that failed its check: kept aside, never delivered (audit R4-M2). */
export const UNSIGNED = '.unsigned';

/**
 * Takes every queued message, in name order. Each file is first CLAIMED with an atomic rename to a
 * unique name; only the drain whose rename succeeds reads and judges it. A failed rename (ENOENT, or
 * EPERM/EBUSY on Windows) means another drain claimed it. Plain read-then-unlink let two drains both
 * read a file before either deleted it (double delivery on macOS and Windows).
 *
 * `judge` decides, BEFORE anything is deleted: 'deliver' returns it; 'unsigned' keeps it aside as
 * `<name>.msg.unsigned` (never delivered, never silently lost: the app says so); 'drop' deletes it (a
 * replay, say). `record` sees the delivered messages before their claimed files are deleted (an error
 * there is the caller's to log: the messages are still returned).
 *
 * Deleting a claimed file is best effort (a leftover is never listed again; sweepClaimed handles it). A
 * claimed file that cannot be read after 3 retries is renamed back to its .msg name for the next pass; it
 * is never dropped silently. A malformed message is dropped (it would fail forever).
 */
export async function drain(
  sid: string,
  judge: (m: InboxMessage) => Verdict | Promise<Verdict> = () => 'deliver',
  record?: (delivered: InboxMessage[]) => Promise<void>,
): Promise<InboxMessage[]> {
  const out: InboxMessage[] = [];
  const toDelete: string[] = [];
  for (const f of await list(sid)) {
    const claimed = `${f}.claimed-${Date.now()}-${crypto.randomUUID()}`;
    // Exclusive marker first (O_EXCL is atomic everywhere): Windows renames through an open handle, so two
    // drains renaming the same file could both succeed (the second moving the first one's claimed file)
    // and both read it. Only the marker's holder renames. It holds this process's pid (see sweepClaimed).
    const marker = `${f}${CLAIM_MARK}`;
    try {
      await fs.writeFile(marker, String(process.pid), { flag: 'wx', mode: FILE_MODE });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') {
        // Held. A marker whose holder died (killed mid-claim) is removed: the next pass claims the message.
        if (!(await markerOwnerAlive(marker))) await removeMarker(marker);
        continue;
      }
      if (isRace(e) || (e as NodeJS.ErrnoException).code === 'EACCES') continue; // held
      if (out.length > 0 || toDelete.length > 0) break;
      throw e;
    }
    try {
      // Transient EPERM/EBUSY/EACCES (antivirus) is retried; ENOENT still means another drain took it.
      await withFsRetry(() => fs.rename(f, claimed));
    } catch (e) {
      await removeMarker(marker);
      if (isRace(e)) continue; // someone else took it
      if (out.length > 0 || toDelete.length > 0) break; // deliver what is already claimed; the rest waits
      throw e;
    }
    await removeMarker(marker);
    const m = await readClaimed(claimed);
    if (m === 'unreadable') {
      try {
        await withFsRetry(() => fs.rename(claimed, f));
      } catch {
        /* still claimed: sweepClaimed is the last resort */
      }
      continue;
    }
    const verdict: Verdict = m === 'malformed' ? 'drop' : await judge(m);
    if (verdict === 'unsigned') {
      try {
        await withFsRetry(() => fs.rename(claimed, `${f}${UNSIGNED}`));
      } catch {
        /* left claimed: sweepClaimed puts it back for another judgment */
      }
      continue;
    }
    if (verdict === 'deliver') out.push(m as InboxMessage);
    toDelete.push(claimed);
  }
  if (record && out.length > 0) await record(out).catch(() => {});
  for (const claimed of toDelete) {
    try {
      await withFsRetry(() => fs.rm(claimed, { force: true }));
    } catch {
      /* delivered anyway; sweepClaimed removes the leftover */
    }
  }
  return out;
}

/** How many messages of this session were kept aside as unsigned (see drain). */
export async function countUnsigned(sid: string): Promise<number> {
  try {
    return (await fs.readdir(paths().inboxDir(sid))).filter((n) => n.endsWith(`.msg${UNSIGNED}`)).length;
  } catch {
    return 0;
  }
}

/** False only when the marker names a pid that is dead (an empty marker, from 0.2.2, counts as alive). */
async function markerOwnerAlive(marker: string): Promise<boolean> {
  try {
    const t = (await fs.readFile(marker, 'utf8')).trim();
    return !/^\d+$/.test(t) || isAlive(Number(t));
  } catch {
    return true;
  }
}

/**
 * Housekeeping, called only while holding the session's waiter lock (at waiter start). Returns how many
 * files it removed or put back.
 * - A claim marker whose holder pid is dead, or older than a minute (or maxAgeMs if shorter), is removed:
 *   never the message it guarded, which becomes claimable again.
 * - A claimed file older than `maxAgeMs` (by the claim time in its name) was left by a drain that died or
 *   could not delete it. It is renamed back to its .msg name (audit R4-L3: a second delivery is safer than a
 *   lost message) only when it is a current message (`current`: its signature checks out) whose id is not
 *   in `delivered`. Anything else is deleted (audit R5-L2): a delivered one; one with no claim time in its
 *   name or another signature, left by a drain of 0.2.2 or older, which claimed only to deliver (putting it
 *   back made the app ask the user to send again a message Claude had already acted on); a malformed one.
 *   `current` is asked once, and only when such a file exists; null (the secret cannot be read) leaves every
 *   claimed file for a later sweep.
 */
export async function sweepClaimed(
  sid: string,
  maxAgeMs: number,
  delivered: ReadonlySet<string> = new Set(),
  current: () => Promise<((m: InboxMessage) => boolean) | null> = async () => null,
): Promise<number> {
  const dir = paths().inboxDir(sid);
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return 0;
  }
  let swept = 0;
  const now = Date.now();
  let judge: ((m: InboxMessage) => boolean) | null | undefined;
  for (const n of names) {
    if (n.endsWith(`.msg${CLAIM_MARK}`)) {
      const marker = path.join(dir, n);
      try {
        const stale = !(await markerOwnerAlive(marker)) || now - (await fs.stat(marker)).mtimeMs > Math.min(maxAgeMs, MARKER_STALE_MS);
        if (!stale) continue;
        await withFsRetry(() => fs.rm(marker, { force: true }));
        swept++;
      } catch {
        /* next time */
      }
      continue;
    }
    const m = CLAIMED_RE.exec(n);
    if (!m) continue;
    const file = path.join(dir, n);
    try {
      const at = m[1] ? Number(m[1]) : (await fs.stat(file)).mtimeMs;
      if (now - at <= maxAgeMs) continue;
      if (judge === undefined) judge = await current().catch(() => null);
      if (judge === null) continue;
      let msg: InboxMessage | null;
      try {
        msg = JSON.parse(await fs.readFile(file, 'utf8')) as InboxMessage;
      } catch (e) {
        if (!(e instanceof SyntaxError)) continue; // unreadable now: next time
        msg = null;
      }
      const putBack = m[1] !== undefined && msg !== null && typeof msg === 'object' && typeof msg.id === 'string' && !delivered.has(msg.id) && judge(msg);
      if (putBack) await withFsRetry(() => fs.rename(file, path.join(dir, n.slice(0, m.index + '.msg'.length))));
      else await withFsRetry(() => fs.rm(file, { force: true }));
      swept++;
    } catch {
      /* gone, or still held: next time */
    }
  }
  return swept;
}

/** Deletes every queued message (and stray temp file) of a session. Used when it disconnects or reconnects. */
export async function clearInbox(sid: string): Promise<void> {
  const dir = paths().inboxDir(sid);
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw e;
  }
  for (const n of names) {
    if (!n.endsWith('.msg') && !n.endsWith('.tmp') && !n.includes('.msg.claimed-') && !n.endsWith(`.msg${CLAIM_MARK}`) && !n.endsWith(`.msg${UNSIGNED}`) && !n.endsWith(EDITING_SUFFIX)) continue;
    try {
      await withFsRetry(() => fs.rm(path.join(dir, n), { force: true }));
    } catch (e) {
      if (!isRace(e)) throw e;
    }
  }
}

// --- Editing and cancelling a queued message (spec 2026-12-01-queue-edit) ---

/**
 * Suffix of a queued message taken out of delivery while the author edits it: `<name>.msg.editing`. list()
 * (and so drain and peek) never sees it, sweepClaimed leaves it alone, clearInbox removes it.
 */
export const EDITING_SUFFIX = '.msg.editing';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A message id as enqueue makes it (a uuid): never a path. */
export const isMessageId = (id: string): boolean => UUID_RE.test(id);

/** Outcome of an edit, cancel, restore or resend. 'gone': not there any more (the drain took it first, say). */
export type QueueResult<T = void> = { ok: true; value: T } | { ok: false; reason: 'gone' };
const GONE = { ok: false, reason: 'gone' } as const;

/** The file of message `id` whose name ends with `suffix` (`.msg`, `.msg.editing`), or null. */
async function findById(sid: string, id: string, suffix: string): Promise<string | null> {
  if (!isMessageId(id)) return null;
  const dir = paths().inboxDir(sid);
  const tail = `-${id}${suffix}`;
  try {
    const n = (await fs.readdir(dir)).find((x) => x.endsWith(tail));
    return n ? path.join(dir, n) : null;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * Takes the queued `.msg` file of `id` away from the drain with the drain's own protocol: the exclusive claim
 * marker first (EEXIST: a drain holds it), then `act` on the file while holding it (ENOENT there: a drain
 * renamed it before the marker was ours). Exactly one side wins; the loser of the race here sees 'gone'.
 */
async function withClaim<T>(sid: string, id: string, act: (file: string) => Promise<T>): Promise<QueueResult<T>> {
  const file = await findById(sid, id, '.msg');
  if (!file) return GONE;
  const marker = `${file}${CLAIM_MARK}`;
  try {
    await fs.writeFile(marker, String(process.pid), { flag: 'wx', mode: FILE_MODE });
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'EEXIST' || code === 'EACCES' || isRace(e)) return GONE;
    throw e;
  }
  try {
    return { ok: true, value: await act(file) };
  } catch (e) {
    if (isRace(e)) return GONE;
    throw e;
  } finally {
    await removeMarker(marker);
  }
}

const readStrict = async (file: string): Promise<InboxMessage> => JSON.parse(await fs.readFile(file, 'utf8')) as InboxMessage;

/**
 * Puts queued message `id` in edit: renamed to `<name>.msg.editing`, out of every drain's reach, until it is
 * sent again (resendEdited) or put back (restoreEdited). One already in edit (another tab, a reload) is returned.
 */
export async function beginEdit(sid: string, id: string): Promise<QueueResult<InboxMessage>> {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (editing) {
    try {
      return { ok: true, value: await readStrict(editing) };
    } catch (e) {
      if (isRace(e)) return GONE;
      throw e;
    }
  }
  return withClaim(sid, id, async (file) => {
    await withFsRetry(() => fs.rename(file, `${file}.editing`));
    return readStrict(`${file}.editing`);
  });
}

/** Removes message `id`, queued or in edit. */
export async function cancelQueued(sid: string, id: string): Promise<QueueResult> {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (editing) {
    try {
      await withFsRetry(() => fs.unlink(editing));
      return { ok: true, value: undefined };
    } catch (e) {
      if (isRace(e)) return GONE;
      throw e;
    }
  }
  return withClaim(sid, id, (file) => withFsRetry(() => fs.unlink(file)));
}

/** Cancels the edit of message `id`: back in the queue exactly as it was, at its old place (its old name). */
export async function restoreEdited(sid: string, id: string): Promise<QueueResult> {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (!editing) return GONE;
  try {
    await withFsRetry(() => fs.rename(editing, editing.slice(0, -'.editing'.length)));
    return { ok: true, value: undefined };
  } catch (e) {
    if (isRace(e)) return GONE;
    throw e;
  }
}

/**
 * Sends message `id` again with `text`: the same id and queue place (its old file name), a new createdAt (now)
 * and a new signature. A new createdAt because the waiter judges a message's age by it (the 30-minute cut on a
 * resume): a long edit must not make the message look stale. The signed content first replaces the editing
 * file (atomic rename), then that file goes back to its .msg name, so a crash never leaves two copies.
 */
export async function resendEdited(sid: string, id: string, text: string): Promise<QueueResult<InboxMessage>> {
  const editing = await findById(sid, id, EDITING_SUFFIX);
  if (!editing) return GONE;
  const msg = await signMessage(sid, { id, text, createdAt: new Date().toISOString() });
  const tmp = path.join(path.dirname(editing), `.${id}-${crypto.randomUUID()}.tmp`); // never ends in .msg
  try {
    await fs.writeFile(tmp, JSON.stringify(msg), { encoding: 'utf8', mode: FILE_MODE });
    // Renaming over a file another request just moved away would create it anew: it must still be there.
    await fs.access(editing);
    await withFsRetry(() => fs.rename(tmp, editing));
    await withFsRetry(() => fs.rename(editing, editing.slice(0, -'.editing'.length)));
    return { ok: true, value: msg };
  } catch (e) {
    if (isRace(e)) return GONE;
    throw e;
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

/** The messages of this session in edit (held back until sent again or put back), in queue order. */
export async function peekEditing(sid: string): Promise<InboxMessage[]> {
  const dir = paths().inboxDir(sid);
  let names: string[];
  try {
    names = (await fs.readdir(dir)).filter((n) => n.endsWith(EDITING_SUFFIX)).sort();
  } catch {
    return [];
  }
  const out: InboxMessage[] = [];
  for (const n of names) {
    const m = await readMsg(path.join(dir, n));
    if (m) out.push(m);
  }
  return out;
}

/**
 * What the app shows of a session's inbox, from one listing of its folder: the queued messages (as peek), the
 * ones in edit (as peekEditing) and the count kept aside as unsigned (as countUnsigned). For the hub's cached
 * reader; a message that cannot be read is skipped.
 */
export async function inboxState(sid: string, read: StateReader): Promise<{ queued: InboxMessage[]; editing: InboxMessage[]; unsigned: number }> {
  const dir = paths().inboxDir(sid);
  let names: string[];
  try {
    names = (await read.dir(dir)).sort();
  } catch {
    return { queued: [], editing: [], unsigned: 0 };
  }
  const load = async (suffix: string) => {
    const out: InboxMessage[] = [];
    for (const n of names) {
      if (!n.endsWith(suffix)) continue;
      const m = await read.json<InboxMessage>(path.join(dir, n));
      if (m) out.push(m);
    }
    return out;
  };
  return {
    queued: await load('.msg'),
    editing: await load(EDITING_SUFFIX),
    unsigned: names.filter((n) => n.endsWith(`.msg${UNSIGNED}`)).length,
  };
}
