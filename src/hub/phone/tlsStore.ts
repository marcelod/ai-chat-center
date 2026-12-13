import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureDir, readJson, writeFileAtomic, writeJsonAtomic } from '../../core/fsAtomic.js';
import { CA_FORMAT, fingerprint, makeCa, makeServerCert, toPem, type CaCert } from './x509.js';

// Where the phone access certificates live (spec 2026-12-13-phone-access, 2.3): `<state>/tls/`, folder 0700, files
// 0600, written atomically. The CA key stays on disk so the hub can reissue the server certificate on its own. Never
// logged, never served: only the CA certificate (public) goes to the phones.

/** The server certificate is reissued when fewer days than this are left. */
export const RENEW_BEFORE_MS = 30 * 86_400_000;

interface TlsState {
  /** CA_FORMAT of the CA (absent: 0.11.0, before IPv6 was excluded). */
  caFormat?: number;
  caCn: string;
  caHost: string | null;
  caNotAfter: number;
  serverIps: string[];
  serverNotAfter: number;
}

export interface TlsMaterial {
  /** PEM of the server certificate and its key, for https.createServer. */
  cert: string;
  key: string;
  /** The CA certificate (DER): what a phone downloads and installs. */
  caDer: Buffer;
  /** SHA-256 of the CA certificate, as the phones show it. */
  fingerprint: string;
  /** The `.local` name the CA may sign for (null: addresses only). */
  host: string | null;
  caNotAfter: number;
  serverNotAfter: number;
  serverIps: string[];
}

const files = (dir: string) => ({
  state: path.join(dir, 'state.json'),
  caCrt: path.join(dir, 'ca.crt'),
  caKey: path.join(dir, 'ca.key'),
  serverCrt: path.join(dir, 'server.crt'),
  serverKey: path.join(dir, 'server.key'),
});

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');

async function readCa(dir: string, st: TlsState | null, now: number): Promise<{ ca: CaCert; notAfter: number } | null> {
  // A CA of an older format (weaker name constraints) is replaced too.
  if (!st || st.caFormat !== CA_FORMAT) return null;
  const f = files(dir);
  try {
    const der = await fs.readFile(f.caCrt);
    const key = crypto.createPrivateKey(await fs.readFile(f.caKey, 'utf8'));
    const x = new crypto.X509Certificate(der);
    const notAfter = Date.parse(x.validTo);
    // A CA that ended (or a key that does not match it) is replaced: the phones must install the new one.
    if (!(notAfter > now) || !x.checkPrivateKey(key)) return null;
    return { ca: { der, key, cn: st.caCn, host: st.caHost }, notAfter };
  } catch {
    return null;
  }
}

/**
 * The certificates for `ips` (the computer's current private addresses): a CA made once (for `host`), and a server
 * certificate reissued when missing, when the address set changed, or 30 days before it ends. `caCreated` is true
 * when a new CA was made (every phone needs to install it).
 */
export async function ensureTls(o: { dir: string; host: string | null; ips: string[]; now: number }): Promise<{ material: TlsMaterial; caCreated: boolean; reissued: boolean }> {
  const f = files(o.dir);
  await ensureDir(o.dir);
  await fs.chmod(o.dir, 0o700).catch(() => {});
  let st = await readJson<TlsState>(f.state);
  let caCreated = false;
  let loaded = await readCa(o.dir, st, o.now);
  if (!loaded) {
    const ca = makeCa({ host: o.host, now: o.now });
    const notAfter = Date.parse(new crypto.X509Certificate(ca.der).validTo);
    await writeFileAtomic(f.caKey, ca.key.export({ type: 'pkcs8', format: 'pem' }) as string);
    await writeFileAtomic(f.caCrt, ca.der);
    loaded = { ca, notAfter };
    st = { caFormat: CA_FORMAT, caCn: ca.cn, caHost: ca.host, caNotAfter: notAfter, serverIps: [], serverNotAfter: 0 };
    caCreated = true;
  }
  const { ca, notAfter: caNotAfter } = loaded;
  let cert: string | null = null;
  let key: string | null = null;
  if (!caCreated && st && sameSet(st.serverIps, o.ips) && st.serverNotAfter - o.now > RENEW_BEFORE_MS) {
    try {
      cert = await fs.readFile(f.serverCrt, 'utf8');
      key = await fs.readFile(f.serverKey, 'utf8');
      const x = new crypto.X509Certificate(cert);
      if (!x.checkIssued(new crypto.X509Certificate(ca.der)) || !x.verify(crypto.createPublicKey(ca.key)) || !x.checkPrivateKey(crypto.createPrivateKey(key))) cert = key = null;
    } catch {
      cert = key = null;
    }
  }
  let reissued = false;
  let serverNotAfter = st!.serverNotAfter;
  if (!cert || !key) {
    const s = makeServerCert({ ca, caNotAfter, ips: o.ips, now: o.now });
    key = s.key.export({ type: 'pkcs8', format: 'pem' }) as string;
    cert = toPem(s.der);
    await writeFileAtomic(f.serverKey, key);
    await writeFileAtomic(f.serverCrt, cert);
    serverNotAfter = s.notAfter;
    reissued = true;
  }
  const next: TlsState = { caFormat: CA_FORMAT, caCn: ca.cn, caHost: ca.host, caNotAfter, serverIps: [...o.ips], serverNotAfter };
  if (JSON.stringify(next) !== JSON.stringify(st)) await writeJsonAtomic(f.state, next);
  return {
    material: { cert, key, caDer: ca.der, fingerprint: fingerprint(ca.der), host: ca.host, caNotAfter, serverNotAfter, serverIps: [...o.ips] },
    caCreated,
    reissued,
  };
}

/** The CA's fingerprint and end date without making anything (null: no CA yet). */
export async function readCaInfo(dir: string): Promise<{ fingerprint: string; notAfter: number; host: string | null } | null> {
  const st = await readJson<TlsState>(files(dir).state);
  if (!st) return null;
  try {
    const der = await fs.readFile(files(dir).caCrt);
    return { fingerprint: fingerprint(der), notAfter: Date.parse(new crypto.X509Certificate(der).validTo), host: st.caHost };
  } catch {
    return null;
  }
}

/** "Reset phone access": the whole folder goes (a new CA next time). */
export async function removeTls(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
}
