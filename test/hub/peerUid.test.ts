import { describe, expect, it, vi } from 'vitest';
import { addressKey, createPeerCheck, lookupPeerUid, matchingUids, procAddressKey, type ProcReader } from '../../src/hub/peerUid.js';

// The hub on 127.0.0.1:7777 (0x1E61), a client on port 54321 (0xD431), as a little-endian machine prints them.
const HEADER4 = '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode';
const HEADER6 = '  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode';
const LO4 = '0100007F';
const LO6_MAPPED = '0000000000000000FFFF00000100007F';
const LO6 = '00000000000000000000000001000000'; // ::1

function line(n: number, local: string, remote: string, st: string, uid: number, inode = 1000 + n): string {
  return `  ${n}: ${local} ${remote} ${st} 00000000:00000000 00:00000000 00000000 ${String(uid).padStart(5)}        0 ${inode} 1 0000000000000000 100 0 0 10 0`;
}

/** The hub's listening and accepted sockets (always the hub's uid) plus the client's socket with `clientUid`. */
function tcp4(clientUid: number | null, extra: string[] = []): string {
  return [
    HEADER4,
    line(0, `${LO4}:1E61`, '00000000:0000', '0A', 1000),
    line(1, `${LO4}:1E61`, `${LO4}:D431`, '01', 1000),
    ...(clientUid === null ? [] : [line(2, `${LO4}:D431`, `${LO4}:1E61`, '01', clientUid)]),
    ...extra,
  ].join('\n') + '\n';
}

const conn = { remoteAddress: '127.0.0.1', remotePort: 54321, localAddress: '127.0.0.1', localPort: 7777 };
const reader = (files: Record<string, string>): ProcReader => async (f) => {
  if (!(f in files)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  return files[f];
};

describe('addresses', () => {
  it('Node addresses and /proc hex agree, IPv4 and IPv4-mapped alike', () => {
    expect(addressKey('127.0.0.1')).toBe(procAddressKey('0100007F', true));
    expect(addressKey('::ffff:127.0.0.1')).toBe(addressKey('127.0.0.1'));
    expect(procAddressKey(LO6_MAPPED, true)).toBe(addressKey('127.0.0.1'));
    expect(procAddressKey(LO6, true)).toBe(addressKey('::1'));
    expect(addressKey('::1')).toBe('00000000000000000000000000000001');
    expect(addressKey('0:0:0:0:0:0:0:1')).toBe(addressKey('::1'));
  });
  it('a big-endian machine prints the bytes in network order', () => {
    expect(procAddressKey('7F000001', false)).toBe(addressKey('127.0.0.1'));
    expect(procAddressKey('0100007F', false)).toBe(addressKey('1.0.0.127'));
  });
  it('nonsense does not parse', () => {
    for (const a of ['', 'localhost', '256.0.0.1', '1::2::3', '1:2:3:4:5:6:7:8:9', '::ffff:300.0.0.1']) expect(addressKey(a)).toBeNull();
    for (const h of ['', '0100007', 'ZZ00007F', '0100007F00']) expect(procAddressKey(h, true)).toBeNull();
  });
});

describe('lookupPeerUid', () => {
  it("finds the client's own socket, not the hub's accepted or listening one", async () => {
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': tcp4(1000) }), true)).toEqual({ status: 'found', uid: 1000 });
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': tcp4(4242) }), true)).toEqual({ status: 'found', uid: 4242 });
  });
  it('a connection that is not there is not-found, even though the hub side of it is', async () => {
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': tcp4(null) }), true)).toEqual({ status: 'not-found' });
    expect(await lookupPeerUid({ ...conn, remotePort: 54322 }, reader({ '/proc/net/tcp': tcp4(1000) }), true)).toEqual({ status: 'not-found' });
  });
  it('TIME_WAIT lines and sockets no process holds (inode 0) do not count', async () => {
    const tw = line(3, `${LO4}:D431`, `${LO4}:1E61`, '06', 0, 0);
    const orphan = line(4, `${LO4}:D431`, `${LO4}:1E61`, '05', 1000, 0);
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': tcp4(null, [tw, orphan]) }), true)).toEqual({ status: 'not-found' });
    // a client that shut down its sending side after the body (FIN_WAIT2, still held) counts
    const half = line(5, `${LO4}:D431`, `${LO4}:1E61`, '05', 1000);
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': tcp4(null, [half]) }), true)).toEqual({ status: 'found', uid: 1000 });
  });
  it('a dual-stack client socket shows up in tcp6 as ::ffff:127.0.0.1', async () => {
    const tcp6 = [HEADER6, line(0, `${LO6_MAPPED}:D431`, `${LO6_MAPPED}:1E61`, '01', 4242)].join('\n');
    const r = reader({ '/proc/net/tcp': tcp4(null), '/proc/net/tcp6': tcp6 });
    expect(await lookupPeerUid(conn, r, true)).toEqual({ status: 'found', uid: 4242 });
    // and the hub seen through a mapped address finds it too
    expect(await lookupPeerUid({ ...conn, remoteAddress: '::ffff:127.0.0.1', localAddress: '::ffff:127.0.0.1' }, r, true)).toEqual({ status: 'found', uid: 4242 });
  });
  it('::1 matches in tcp6', async () => {
    const tcp6 = [HEADER6, line(0, `${LO6}:D431`, `${LO6}:1E61`, '01', 1000)].join('\n');
    expect(await lookupPeerUid({ ...conn, remoteAddress: '::1', localAddress: '::1' }, reader({ '/proc/net/tcp6': tcp6 }), true)).toEqual({ status: 'found', uid: 1000 });
  });
  it('a big-endian /proc text', async () => {
    const text = [HEADER4, line(0, '7F000001:D431', '7F000001:1E61', '01', 1000)].join('\n');
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': text }), false)).toEqual({ status: 'found', uid: 1000 });
  });
  it('two owners for one connection: refuse rather than guess', async () => {
    const twice = tcp4(1000, [line(9, `${LO4}:D431`, `${LO4}:1E61`, '01', 4242)]);
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp': twice }), true)).toEqual({ status: 'not-found' });
  });
  it('unreadable only when neither file can be read; a missing tcp6 alone is fine', async () => {
    expect(await lookupPeerUid(conn, reader({}), true)).toEqual({ status: 'unreadable' });
    expect(await lookupPeerUid(conn, reader({ '/proc/net/tcp6': HEADER6 }), true)).toEqual({ status: 'not-found' });
  });
  it('missing ends (a destroyed socket) find nothing', async () => {
    expect(await lookupPeerUid({}, reader({ '/proc/net/tcp': tcp4(1000) }), true)).toEqual({ status: 'not-found' });
  });
  it('matchingUids skips the header and malformed lines', () => {
    const text = tcp4(1000, ['garbage', '  9: nothing here']);
    expect(matchingUids(text, [addressKey('127.0.0.1')!, 54321], [addressKey('127.0.0.1')!, 7777], true)).toEqual([1000]);
  });
});

describe('createPeerCheck', () => {
  const base = { platform: 'linux' as const, wsl: () => false, uid: () => 1000, littleEndian: true };

  it('same account: allowed; another account: refused, logged once per uid with no secret', async () => {
    const log = vi.fn();
    expect(await createPeerCheck({ ...base, read: reader({ '/proc/net/tcp': tcp4(1000) }), log })(conn)).toBe('allowed');
    const check = createPeerCheck({ ...base, read: reader({ '/proc/net/tcp': tcp4(4242) }), log });
    expect(await check(conn)).toBe('refused');
    expect(await check(conn)).toBe('refused');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatch(/another account \(uid 4242\)/);
  });
  it('not found: looks once more, then refuses', async () => {
    const read = vi.fn(reader({ '/proc/net/tcp': tcp4(null) }));
    expect(await createPeerCheck({ ...base, read })(conn)).toBe('refused');
    expect(read.mock.calls.filter(([f]) => f === '/proc/net/tcp')).toHaveLength(2);
    // a line missed by the first read and present in the second is found
    let n = 0;
    const flaky: ProcReader = async (f) => {
      if (f !== '/proc/net/tcp') throw new Error('ENOENT');
      return ++n === 1 ? tcp4(null) : tcp4(1000);
    };
    expect(await createPeerCheck({ ...base, read: flaky })(conn)).toBe('allowed');
  });
  it('unreadable /proc: unchecked (the old behaviour) and a single log line', async () => {
    const log = vi.fn();
    const check = createPeerCheck({ ...base, read: reader({}), log });
    expect(await check(conn)).toBe('unchecked');
    expect(await check(conn)).toBe('unchecked');
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatch(/cannot be read/);
  });
  it('off on WSL, macOS and Windows, without reading anything; WSL is asked once', async () => {
    const read = vi.fn(reader({ '/proc/net/tcp': tcp4(4242) }));
    const wsl = vi.fn(() => true);
    const onWsl = createPeerCheck({ ...base, wsl, read });
    expect(await onWsl(conn)).toBe('unchecked');
    expect(await onWsl(conn)).toBe('unchecked');
    expect(wsl).toHaveBeenCalledTimes(1);
    for (const platform of ['darwin', 'win32'] as const) expect(await createPeerCheck({ ...base, platform, read })(conn)).toBe('unchecked');
    expect(read).not.toHaveBeenCalled();
  });
  it('no getuid (not POSIX): unchecked', async () => {
    expect(await createPeerCheck({ ...base, uid: () => undefined, read: reader({ '/proc/net/tcp': tcp4(4242) }) })(conn)).toBe('unchecked');
  });
});
