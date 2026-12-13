import type http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sendJson } from './http.js';

export const CSP =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src blob:; object-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const FALLBACK_PAGE =
  '<!doctype html><html><head><meta charset="utf-8"><title>AI Chat Center</title></head><body><h1>UI not built</h1><p>Run the build to generate the web UI.</p></body></html>';

/** Serves the built web app from `staticDir` (GET and HEAD only, never outside it; the SPA routes get index.html). */
export function createStaticHandler(staticDir: string) {
  // `csp`: the phone listener's own policy (it may also reach the computer's `.local` name, spec 2026-12-13-phone-access).
  return async (req: http.IncomingMessage, res: http.ServerResponse, pathname: string, csp: string = CSP) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 404, { error: 'not found' });
    let rel: string;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      return sendJson(res, 404, { error: 'not found' });
    }
    if (rel.includes('\0')) return sendJson(res, 404, { error: 'not found' });
    const root = path.resolve(staticDir);
    const target = path.resolve(root, '.' + path.sep + rel);
    if (target !== root && !target.startsWith(root + path.sep)) return sendJson(res, 404, { error: 'not found' });

    const send = async (file: string): Promise<boolean> => {
      try {
        const st = await fs.stat(file);
        if (!st.isFile()) return false;
        const data = await fs.readFile(file);
        const ext = path.extname(file).toLowerCase();
        const type = MIME[ext] ?? 'application/octet-stream';
        const headers: Record<string, string | number> = { 'Content-Type': type, 'Content-Length': data.length };
        if (ext === '.html') headers['Content-Security-Policy'] = csp;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : data);
        return true;
      } catch {
        return false;
      }
    };

    let rootExists = true;
    try {
      rootExists = (await fs.stat(root)).isDirectory();
    } catch {
      rootExists = false;
    }
    const accepts = String(req.headers.accept ?? '').includes('text/html');
    const spaEligible = req.method === 'GET' && accepts && path.extname(pathname) === '';
    const isRoot = pathname === '/';
    if (!rootExists) {
      if (isRoot || spaEligible) {
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Security-Policy': csp });
        return void res.end(FALLBACK_PAGE);
      }
      return sendJson(res, 404, { error: 'not found' });
    }
    if (target !== root && (await send(target))) return;
    if (isRoot || spaEligible) {
      if (await send(path.join(root, 'index.html'))) return;
    }
    sendJson(res, 404, { error: 'not found' });
  };
}
