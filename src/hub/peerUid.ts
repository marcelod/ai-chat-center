// Which local account opened a TCP connection to the hub, read from /proc/net/tcp and /proc/net/tcp6 (Linux).
// The pairing route uses it so a pairing code read from another account's view of `ps` (the browser's command line)
// cannot be traded for the token: only connections from the hub's own account get past it. Any account can read
// these files, and each line carries the uid of the socket's owner.
import fsp from 'node:fs/promises';
import os from 'node:os';
import { isWsl } from '../core/wsl.js';

/** Reads a /proc file as text; rejects when it cannot. */
export type ProcReader = (file: string) => Promise<string>;

/** The two ends of a connection as the hub's socket sees them (`req.socket`). */
export interface ConnectionEnds {
  remoteAddress?: string;
  remotePort?: number;
  localAddress?: string;
  localPort?: number;
}

export type PeerLookup = { status: 'found'; uid: number } | { status: 'not-found' } | { status: 'unreadable' };

const PROC_FILES = ['/proc/net/tcp', '/proc/net/tcp6'];
/**
 * Socket states of a client still waiting for the answer: ESTABLISHED, and FIN_WAIT1/FIN_WAIT2 for a client that
 * shut down its sending side after the body. TIME_WAIT and the other closing states are left out (their lines
 * carry uid 0 and no inode).
 */
const LIVE_STATES = new Set(['01', '02', '05']);

const hostLittleEndian = os.endianness() === 'LE';

/** 16 bytes as 32 lowercase hex digits: the key both sides are compared by. An IPv4 address becomes ::ffff:a.b.c.d. */
function ipv4Key(bytes: number[]): string {
  return '00000000000000000000ffff' + bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The key of an address as Node gives it ("127.0.0.1", "::1", "::ffff:127.0.0.1"), or null when it does not parse. */
export function addressKey(addr: string): string | null {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(addr);
  if (v4) {
    const bytes = v4.slice(1).map(Number);
    return bytes.every((b) => b <= 255) ? ipv4Key(bytes) : null;
  }
  let text = addr.replace(/%.*$/, ''); // a zone id (fe80::1%eth0) does not matter here
  // A trailing dotted IPv4 (::ffff:127.0.0.1): turn it into two hex groups.
  const tail = /^(.*:)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(text);
  if (tail) {
    const k = addressKey(tail[2]);
    if (!k) return null;
    text = `${tail[1]}${k.slice(24, 28)}:${k.slice(28)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const groups = (s: string) => (s === '' ? [] : s.split(':'));
  const head = groups(halves[0]);
  const rest = halves.length === 2 ? groups(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest];
  if (!all.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return all.map((g) => g.toLowerCase().padStart(4, '0')).join('');
}

/**
 * The key of an address as /proc/net/tcp{,6} prints it: 8 or 32 hex digits, each 32-bit word in the host's byte
 * order (127.0.0.1 is 0100007F on a little-endian machine).
 */
export function procAddressKey(hex: string, littleEndian: boolean = hostLittleEndian): string | null {
  if (!/^[0-9A-Fa-f]+$/.test(hex) || (hex.length !== 8 && hex.length !== 32)) return null;
  const bytes: number[] = [];
  for (let w = 0; w < hex.length; w += 8) {
    const word = [0, 2, 4, 6].map((i) => parseInt(hex.slice(w + i, w + i + 2), 16));
    bytes.push(...(littleEndian ? word.reverse() : word));
  }
  if (bytes.length === 4) return ipv4Key(bytes);
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** "ADDR:PORT" from a /proc line into [address key, port], or null. */
function procEndpoint(field: string, littleEndian: boolean): [string, number] | null {
  const i = field.lastIndexOf(':');
  if (i < 0) return null;
  const key = procAddressKey(field.slice(0, i), littleEndian);
  const portHex = field.slice(i + 1);
  if (!key || !/^[0-9A-Fa-f]{4}$/.test(portHex)) return null;
  return [key, parseInt(portHex, 16)];
}

/**
 * The uids of the live sockets in a /proc/net/tcp{,6} text whose local end is `local` and remote end is `remote`.
 * For a connection to the hub, the client's own socket is the one whose local end is the client's address and port
 * and whose remote end is the hub's: the hub's accepted socket (the reverse) and its listening socket never match.
 */
export function matchingUids(text: string, local: [string, number], remote: [string, number], littleEndian: boolean = hostLittleEndian): number[] {
  const uids: number[] = [];
  for (const line of text.split('\n').slice(1)) {
    // sl local_address rem_address st tx_queue:rx_queue tr:tm->when retrnsmt uid timeout inode ...
    const f = line.trim().split(/\s+/);
    if (f.length < 10) continue;
    if (!LIVE_STATES.has(f[3].toUpperCase())) continue;
    if (f[9] === '0') continue; // no inode: no process holds the socket any more
    const l = procEndpoint(f[1], littleEndian);
    const r = procEndpoint(f[2], littleEndian);
    if (!l || !r) continue;
    if (l[0] !== local[0] || l[1] !== local[1] || r[0] !== remote[0] || r[1] !== remote[1]) continue;
    const uid = Number(f[7]);
    if (Number.isInteger(uid) && uid >= 0) uids.push(uid);
  }
  return uids;
}

/**
 * The uid of the account that opened the connection whose ends the hub sees as `conn`: `found` with the uid,
 * `not-found` (the files were read but no single owner was there), or `unreadable` (neither file could be read).
 */
export async function lookupPeerUid(conn: ConnectionEnds, read: ProcReader = (f) => fsp.readFile(f, 'utf8'), littleEndian: boolean = hostLittleEndian): Promise<PeerLookup> {
  const { remoteAddress, remotePort, localAddress, localPort } = conn;
  const clientKey = remoteAddress ? addressKey(remoteAddress) : null;
  const hubKey = localAddress ? addressKey(localAddress) : null;
  let readAny = false;
  const uids = new Set<number>();
  for (const file of PROC_FILES) {
    let text: string;
    try {
      text = await read(file);
    } catch {
      continue; // tcp6 is missing on a kernel without IPv6; only both missing counts as unreadable
    }
    readAny = true;
    if (!clientKey || !hubKey || !remotePort || !localPort) continue;
    for (const uid of matchingUids(text, [clientKey, remotePort], [hubKey, localPort], littleEndian)) uids.add(uid);
  }
  if (!readAny) return { status: 'unreadable' };
  // Two owners for the same four-tuple should not happen; refuse rather than guess.
  if (uids.size !== 1) return { status: 'not-found' };
  return { status: 'found', uid: [...uids][0] };
}

/** allowed: same account; refused: another account, or no owner found; unchecked: the check does not apply here. */
export type PeerVerdict = 'allowed' | 'refused' | 'unchecked';
export type PeerCheck = (conn: ConnectionEnds) => Promise<PeerVerdict>;

export interface PeerCheckOptions {
  /** Default: process.platform. The check runs on Linux only. */
  platform?: NodeJS.Platform;
  /** Default: isWsl() (asked once). Off on WSL: the Windows browser arrives through WSL's port relay. */
  wsl?: () => boolean;
  /** The hub's uid. Default: process.getuid(). */
  uid?: () => number | undefined;
  /** Default: fs.promises.readFile. */
  read?: ProcReader;
  littleEndian?: boolean;
}

/** At most this many distinct refusal lines in the log (one per uid or reason): a loop of attempts cannot fill it. */
const MAX_REFUSAL_LINES = 20;

/**
 * The pairing route's peer check (backlog item "Código de pareamento na linha de comando do navegador", option v):
 * on Linux outside WSL a connection must belong to the hub's own account. When /proc/net/tcp cannot be read at all,
 * it says `unchecked` (the route keeps its old behaviour) and logs that once. Never logs a code or the token.
 */
export function createPeerCheck(o: PeerCheckOptions & { log?: (msg: string) => void } = {}): PeerCheck {
  const platform = o.platform ?? process.platform;
  const log = o.log ?? (() => {});
  let wsl: boolean | undefined;
  let warnedUnreadable = false;
  const refusals = new Set<string>();
  const refuse = (reason: string): PeerVerdict => {
    if (!refusals.has(reason) && refusals.size < MAX_REFUSAL_LINES) {
      refusals.add(reason);
      log(`pairing refused: ${reason}`);
    }
    return 'refused';
  };

  return async (conn) => {
    if (platform !== 'linux') return 'unchecked';
    wsl ??= (o.wsl ?? (() => isWsl()))();
    if (wsl) return 'unchecked';
    const mine = (o.uid ?? (() => process.getuid?.()))();
    if (mine === undefined) return 'unchecked';
    const lookup = () => lookupPeerUid(conn, o.read, o.littleEndian);
    let r = await lookup();
    // A seq_file read can miss a line when the socket table changes under it: look once more before refusing.
    if (r.status === 'not-found') r = await lookup();
    if (r.status === 'unreadable') {
      if (!warnedUnreadable) {
        warnedUnreadable = true;
        log('pairing: /proc/net/tcp cannot be read, so the pairing code is not limited to this account');
      }
      return 'unchecked';
    }
    if (r.status === 'not-found') return refuse('the connection was not found in /proc/net/tcp');
    if (r.uid !== mine) return refuse(`the connection belongs to another account (uid ${r.uid})`);
    return 'allowed';
  };
}
