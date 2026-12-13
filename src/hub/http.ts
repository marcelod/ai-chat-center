import type http from 'node:http';
import crypto from 'node:crypto';
import type { FolderError } from './folderBrowse.js';
import type { SessionFileError } from './sessionFiles.js';

/** Every JSON body but a message's (MAX_MESSAGE_BODY, sized for the longest text in its worst encoding). */
export const MAX_BODY = 64 * 1024;

export class HttpError extends Error {
  /** `extra`: more fields of the JSON answer (never a secret; a path only where the app already shows it). */
  constructor(public status: number, message: string, public code?: string, public extra?: Record<string, string>) {
    super(message);
  }
}

/** A FolderError as an HTTP error (its message never carries a path). */
const FOLDER_STATUS = { invalid: 400, outside: 403, 'not-found': 404, denied: 403 } as const;
export const folderHttpError = (e: FolderError, status: number = FOLDER_STATUS[e.code]) => new HttpError(status, e.message, `folder-${e.code}`);

/** A SessionFileError as an HTTP error (its message never carries a path). */
const FILE_STATUS = { invalid: 400, type: 415, outside: 403, 'not-found': 404, 'too-large': 413, denied: 403, private: 403 } as const;
export const fileHttpError = (e: SessionFileError) => new HttpError(FILE_STATUS[e.code], e.message, `file-${e.code}`);

export function tokenOk(given: string | null | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Writes a JSON answer. Returns true, so a route can `return sendJson(…)` to say it handled the request. */
export const sendJson = (res: http.ServerResponse, status: number, body: unknown): true => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
  return true;
};

/** Reads at most `max` bytes: over that (declared or while streaming) the rest is discarded and it fails with 413. */
export function readRawBody(req: http.IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > max) {
      req.resume();
      return reject(new HttpError(413, 'body too large'));
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c: Buffer) => {
      if (tooBig) return;
      size += c.length;
      if (size > max) {
        tooBig = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => (tooBig ? reject(new HttpError(413, 'body too large')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

async function readBody(req: http.IncomingMessage, max: number): Promise<string> {
  return (await readRawBody(req, max)).toString('utf8');
}

export async function readJsonBody(req: http.IncomingMessage, max = MAX_BODY): Promise<unknown> {
  const ct = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') {
    req.resume();
    throw new HttpError(415, 'content-type must be application/json');
  }
  const raw = await readBody(req, max);
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}
