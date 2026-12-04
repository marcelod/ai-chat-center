// Files the side panel shows (specs 2026-11-26-side-panel and 2026-11-27-side-panel-file-types): Markdown,
// images, code and plain text, and PDFs cited in a conversation, read
// only from the session folder and the session's attachments folder. Every check is made on real paths
// (fs.realpath), so a link never leads out of those folders; the type comes from the name and, for images,
// is confirmed by the bytes (images, PDFs; a text file must not be binary). Errors never carry a path.
// Also the file explorer's listing of one folder of the session, under the same rules.
import fs from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import { isInside } from './folderBrowse.js';
import { sniffImage } from '../core/background.js';
import { panelFileKind, type FolderEntries, type FolderEntry, type PanelFileKind } from '../shared/fileTypes.js';

export const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_TEXT_BYTES = 1024 * 1024;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
/** How much of a text file is looked at for a NUL byte (a binary file named `.ts` is refused). */
const BINARY_SNIFF = 8000;
const MAX_PATH = 4096;
/** Most paths one existence check answers. */
export const MAX_EXISTS = 200;

type FileType = { kind: PanelFileKind; type: string; max: number; image?: string };
const MARKDOWN: FileType = { kind: 'markdown', type: 'text/markdown; charset=utf-8', max: MAX_MARKDOWN_BYTES };
const TEXT: FileType = { kind: 'text', type: 'text/plain; charset=utf-8', max: MAX_TEXT_BYTES };
const PDF: FileType = { kind: 'pdf', type: 'application/pdf', max: MAX_PDF_BYTES };
const IMAGES: Record<string, FileType> = {
  '.png': { kind: 'image', type: 'image/png', max: MAX_IMAGE_BYTES, image: 'png' },
  '.jpg': { kind: 'image', type: 'image/jpeg', max: MAX_IMAGE_BYTES, image: 'jpg' },
  '.jpeg': { kind: 'image', type: 'image/jpeg', max: MAX_IMAGE_BYTES, image: 'jpg' },
  '.gif': { kind: 'image', type: 'image/gif', max: MAX_IMAGE_BYTES, image: 'gif' },
  '.webp': { kind: 'image', type: 'image/webp', max: MAX_IMAGE_BYTES, image: 'webp' },
};

export type SessionFileErrorCode = 'invalid' | 'type' | 'outside' | 'not-found' | 'too-large' | 'denied' | 'private';
const MESSAGES: Record<SessionFileErrorCode, string> = {
  invalid: 'invalid file path',
  type: 'file type not supported',
  outside: 'file outside the session folder',
  'not-found': 'no such file',
  'too-large': 'file too large',
  denied: 'permission denied',
  private: 'private file',
};
export class SessionFileError extends Error {
  constructor(public code: SessionFileErrorCode) {
    super(MESSAGES[code]);
    this.name = 'SessionFileError';
  }
}

/**
 * `base`: the folder a relative path is taken from (the session folder); `roots`: the folders files may be in.
 * `home`: the user's home, whose dot folders and dot files are never shown (a session may run in `~`);
 * `open`: folders exempt from the private-file rules (the app's own attachments).
 * `platform`: picks the home's system folder that is never shown (default process.platform; see SYSTEM_FOLDER).
 */
export type FileRoots = { base: string; roots: string[]; home?: string; open?: string[]; platform?: NodeJS.Platform };
export type SessionFile = { data: Buffer; type: string; kind: FileType['kind'] };

const errCode = (e: unknown) => (e as NodeJS.ErrnoException | null)?.code;
function typeOf(p: string): FileType | undefined {
  const ext = path.extname(p).toLowerCase();
  switch (ext && panelFileKind(ext)) {
    case 'markdown':
      return MARKDOWN;
    case 'text':
      return TEXT;
    case 'pdf':
      return PDF;
    case 'image':
      return IMAGES[ext];
    default:
      return undefined;
  }
}

const isPdf = (b: Buffer) => b.subarray(0, 5).toString('latin1') === '%PDF-';

type Root = { given: string; real: string };
async function realRoots(folders: string[]): Promise<Root[]> {
  const out: Root[] = [];
  for (const g of folders) {
    try {
      out.push({ given: path.resolve(g), real: await fs.realpath(g) });
    } catch {
      /* a folder that does not exist holds no file */
    }
  }
  return out;
}

/**
 * Names that hold secrets wherever they are: `.env*`, keys and certificates, SSH keys, credentials files,
 * and the dot files with tokens of npm, pip and netrc.
 */
const SECRET_NAME = /^\.env(?:\.|$)|\.(?:pem|key)(?:\.|$)|^id_(?:rsa|dsa|ecdsa|ed25519)|credentials|^\.(?:netrc|npmrc|pypirc)(?:\.|$)/i;

/**
 * A file the panel never shows: anything in a dot folder right in the home (`~/.ssh`, `~/.config`, `~/.claude`,
 * `~/.ai-chat-center`…), a dot file right in the home, or a file with a secret's name anywhere. `homes`: the
 * home as given and as real path.
 */
function isPrivate(p: string, homes: string[]): boolean {
  if (SECRET_NAME.test(path.basename(p))) return true;
  for (const h of homes) {
    if (!isInside(h, p)) continue;
    const first = path.relative(h, p).split(path.sep)[0];
    if (first.startsWith('.') && first !== '.' && first !== '..') return true;
  }
  return false;
}

/**
 * The folder of the home where the system keeps app data, tokens and browser profiles: `~/AppData` on Windows,
 * `~/Library` on macOS. Both file systems ignore case by default, so the name is compared without case.
 */
const SYSTEM_FOLDER: Partial<Record<NodeJS.Platform, string>> = { win32: 'appdata', darwin: 'library' };

/** The home's system folder (as given or real path) that holds `p`, or null. */
function systemFolderOf(p: string, ctx: Ctx): string | null {
  const name = SYSTEM_FOLDER[ctx.platform];
  if (!name) return null;
  for (const h of ctx.homes) {
    if (!isInside(h, p)) continue;
    const first = path.relative(h, p).split(path.sep)[0];
    if (first.toLowerCase() === name) return path.join(h, first);
  }
  return null;
}

type Ctx = { roots: Root[]; open: Root[]; homes: string[]; platform: NodeJS.Platform };
async function context(r: FileRoots): Promise<Ctx> {
  const homes: string[] = [];
  if (r.home) {
    homes.push(path.resolve(r.home));
    try {
      homes.push(await fs.realpath(r.home));
    } catch {
      /* no home: only the given path */
    }
  }
  return { roots: await realRoots(r.roots), open: await realRoots(r.open ?? []), homes, platform: r.platform ?? process.platform };
}

/** Refuses a private file (see isPrivate), unless it is in an `open` folder. */
function assertNotPrivate(p: string, ctx: Ctx, which: 'given' | 'real'): void {
  if (insideAny(ctx.open, p, which)) return;
  if (isPrivate(p, ctx.homes)) throw new SessionFileError('private');
  // A session whose own folder is inside ~/Library (iCloud Drive, CloudStorage) still opens its files: only
  // a file inside a root that is itself inside the system folder.
  const sys = systemFolderOf(p, ctx);
  const own = (root: string) => isInside(sys!, root) && isInside(root, p);
  if (sys && !ctx.roots.some((r) => own(r.given) || own(r.real))) throw new SessionFileError('private');
}

const insideAny = (roots: Root[], p: string, which: 'given' | 'real' | 'both') =>
  roots.some((r) => (which !== 'real' && isInside(r.given, p)) || (which !== 'given' && isInside(r.real, p)));

/** Like folderBrowse: a missing file is judged by the deepest ancestor that exists, so a link out is never probed. */
async function assertAncestorInside(given: string, roots: Root[]): Promise<void> {
  let dir = path.dirname(given);
  for (;;) {
    try {
      const real = await fs.realpath(dir);
      if (!insideAny(roots, real, 'real')) throw new SessionFileError('outside');
      return;
    } catch (e) {
      if (e instanceof SessionFileError) throw e;
      const parent = path.dirname(dir);
      if (parent === dir) return;
      dir = parent;
    }
  }
}

async function resolve(p: unknown, r: FileRoots, ctx: Ctx): Promise<{ real: string; ft: FileType; size: number }> {
  const roots = ctx.roots;
  if (typeof p !== 'string' || !p || p.length > MAX_PATH || p.includes('\0')) throw new SessionFileError('invalid');
  const given = path.resolve(r.base, p);
  const ft = typeOf(given);
  if (!ft) throw new SessionFileError('type');
  // Nothing outside the folders is even looked at (the answer must not tell whether it exists).
  if (!insideAny(roots, given, 'both')) throw new SessionFileError('outside');
  assertNotPrivate(given, ctx, 'given');
  let real: string;
  try {
    real = await fs.realpath(given);
  } catch (e) {
    if (errCode(e) === 'EACCES' || errCode(e) === 'EPERM') throw new SessionFileError('denied');
    await assertAncestorInside(given, roots);
    throw new SessionFileError('not-found');
  }
  if (!insideAny(roots, real, 'real')) throw new SessionFileError('outside');
  // A link named `x.md` that points to `.env` is still a `.env`.
  if (typeOf(real) !== ft) throw new SessionFileError('type');
  // A link to a private file is private.
  assertNotPrivate(real, ctx, 'real');
  let size: number;
  try {
    const st = await fs.stat(real);
    if (!st.isFile()) throw new SessionFileError('not-found');
    size = st.size;
  } catch (e) {
    if (e instanceof SessionFileError) throw e;
    throw new SessionFileError(errCode(e) === 'EACCES' ? 'denied' : 'not-found');
  }
  if (size > ft.max) throw new SessionFileError('too-large');
  return { real, ft, size };
}

/**
 * Reads at most `max` bytes (the size seen by the stat, already within the type's limit). A file that grew
 * since (a log being written) is shown as it was at the stat, never refused; only the size seen is judged
 * against the limit.
 */
export async function readCapped(file: string, max: number): Promise<Buffer> {
  const fh = await fs.open(file, 'r');
  try {
    const buf = Buffer.alloc(max);
    let n = 0;
    while (n < max) {
      const { bytesRead } = await fh.read(buf, n, max - n, n);
      if (bytesRead === 0) break;
      n += bytesRead;
    }
    return buf.subarray(0, n);
  } finally {
    await fh.close();
  }
}

/** A file of the session the panel shows (Markdown, image, text, PDF). Rejects with SessionFileError. */
export async function readSessionFile(p: unknown, r: FileRoots): Promise<SessionFile> {
  const { real, ft, size } = await resolve(p, r, await context(r));
  let data: Buffer;
  try {
    // Never more than the size seen (a 20 MB buffer for a small PDF is not allocated).
    data = await readCapped(real, Math.min(ft.max, size));
  } catch (e) {
    if (e instanceof SessionFileError) throw e;
    throw new SessionFileError(errCode(e) === 'EACCES' ? 'denied' : 'not-found');
  }
  if (ft.image && sniffImage(data) !== ft.image) throw new SessionFileError('type');
  if (ft === PDF && !isPdf(data)) throw new SessionFileError('type');
  if (ft === TEXT && data.subarray(0, BINARY_SNIFF).includes(0)) throw new SessionFileError('type');
  return { data, type: ft.type, kind: ft.kind };
}

/**
 * The paths among `ps` (at most MAX_EXISTS, duplicates once) that the panel could open: files of a known
 * type inside the folders, within the size limit. The app turns only these into links.
 */
export async function existingSessionFiles(ps: unknown, r: FileRoots): Promise<string[]> {
  if (!Array.isArray(ps)) return [];
  const ctx = await context(r);
  const asked = [...new Set(ps.slice(0, MAX_EXISTS).filter((p): p is string => typeof p === 'string'))];
  const out: string[] = [];
  for (const p of asked) {
    try {
      await resolve(p, r, ctx);
      out.push(p);
    } catch {
      /* not a file the panel can show */
    }
  }
  return out;
}

/** Most entries one folder of the file explorer returns (the answer says when it was cut). */
export const MAX_LIST_ENTRIES = 500;


/**
 * A name the file explorer never lists nor enters: hidden (`.x`, so `.git` too), `node_modules`, or a
 * secret's name (the panel's own rule, see SECRET_NAME).
 */
const isUnlisted = (name: string) => name.startsWith('.') || name === 'node_modules' || SECRET_NAME.test(name);

/** Whether any segment of `p` below `root` is unlisted (a link named `vendor` that leads into `node_modules`). */
function hasUnlistedSegment(root: string, p: string): boolean {
  if (!isInside(root, p)) return false;
  const rel = path.relative(root, p);
  return rel !== '' && rel.split(path.sep).some(isUnlisted);
}

const byDirThenName = (a: FolderEntry, b: FolderEntry) => {
  if (a.dir !== b.dir) return a.dir ? -1 : 1;
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
};

/**
 * One folder of the session's file explorer: the children of `rel` (a path relative to `r.base`, '' for the
 * session folder itself), folders first, by name, at most `limit`. Nothing outside `r.base` is listed or
 * entered (`..`, absolute paths and links that leave it are refused, judged on real paths); hidden entries,
 * `node_modules`, secret names and the home's private files (isPrivate) are left out and refused. Paths in
 * the answer are relative to `r.base`, joined with `/`, ready for readSessionFile. Rejects with SessionFileError.
 */
export async function listSessionFolder(rel: unknown, r: FileRoots, limit: number = MAX_LIST_ENTRIES): Promise<FolderEntries> {
  if (typeof rel !== 'string' || rel.length > MAX_PATH || rel.includes('\0')) throw new SessionFileError('invalid');
  if (path.isAbsolute(rel) || path.win32.isAbsolute(rel)) throw new SessionFileError('outside');
  const ctx = await context({ ...r, roots: [r.base], open: [] });
  const root = ctx.roots[0];
  if (!root) throw new SessionFileError('not-found');
  const given = path.resolve(r.base, rel);
  // Nothing outside the folder is even looked at (the answer must not tell whether it exists).
  if (!isInside(root.given, given) && !isInside(root.real, given)) throw new SessionFileError('outside');
  if (hasUnlistedSegment(root.given, given) || hasUnlistedSegment(root.real, given) || isPrivate(given, ctx.homes)) {
    throw new SessionFileError('private');
  }
  let dir: string;
  try {
    dir = await fs.realpath(given);
  } catch (e) {
    if (errCode(e) === 'EACCES' || errCode(e) === 'EPERM') throw new SessionFileError('denied');
    await assertAncestorInside(given, ctx.roots);
    throw new SessionFileError('not-found');
  }
  if (!isInside(root.real, dir)) throw new SessionFileError('outside');
  if (hasUnlistedSegment(root.real, dir) || isPrivate(dir, ctx.homes)) throw new SessionFileError('private');
  let dirents: Dirent[];
  try {
    if (!(await fs.stat(dir)).isDirectory()) throw new SessionFileError('not-found');
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    if (e instanceof SessionFileError) throw e;
    throw new SessionFileError(errCode(e) === 'EACCES' || errCode(e) === 'EPERM' ? 'denied' : 'not-found');
  }
  // The path as asked (a folder reached through a link inside keeps the link's name, like the tree shows it).
  const relDir = path.relative(root.given, given).split(path.sep).filter(Boolean).join('/');
  const entries: FolderEntry[] = [];
  for (const d of dirents) {
    if (isUnlisted(d.name)) continue;
    const full = path.join(dir, d.name);
    if (isPrivate(full, ctx.homes)) continue;
    let isDir: boolean;
    if (d.isDirectory()) isDir = true;
    else if (d.isFile()) isDir = false;
    else if (d.isSymbolicLink()) {
      // A link is listed only when it leads to a folder or file that could be listed itself.
      try {
        const target = await fs.realpath(full);
        if (!isInside(root.real, target) || hasUnlistedSegment(root.real, target) || isPrivate(target, ctx.homes)) continue;
        const st = await fs.stat(target);
        if (st.isDirectory()) isDir = true;
        else if (st.isFile()) isDir = false;
        else continue;
      } catch {
        continue; // a broken or unreadable link
      }
    } else continue;
    entries.push({ name: d.name, path: relDir ? `${relDir}/${d.name}` : d.name, dir: isDir });
  }
  entries.sort(byDirThenName);
  return { path: relDir, entries: entries.slice(0, limit), truncated: entries.length > limit };
}
