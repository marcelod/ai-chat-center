import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { int, oid, time, tlv } from '../../src/hub/phone/der.js';
import { CA_DAYS, CA_FORMAT, dnsLabel, fingerprint, makeCa, makeServerCert, SERVER_DAYS, toPem } from '../../src/hub/phone/x509.js';
import { ensureTls, readCaInfo, removeTls, RENEW_BEFORE_MS } from '../../src/hub/phone/tlsStore.js';
import { tmpDir } from '../helpers/tmp.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-13T12:00:00Z');

describe('DER writer', () => {
  it('encodes lengths, integers, OIDs and times as DER requires', () => {
    expect(tlv(0x04, Buffer.alloc(3)).toString('hex')).toBe('0403000000');
    expect(tlv(0x04, Buffer.alloc(200)).subarray(0, 3).toString('hex')).toBe('0481c8');
    expect(tlv(0x04, Buffer.alloc(300)).subarray(0, 4).toString('hex')).toBe('0482012c');
    expect(int(0).toString('hex')).toBe('020100');
    expect(int(2).toString('hex')).toBe('020102');
    expect(int(128).toString('hex')).toBe('02020080');
    expect(int(Buffer.from([0, 0, 0x7f])).toString('hex')).toBe('02017f');
    expect(int(Buffer.from([0xff])).toString('hex')).toBe('020200ff');
    expect(oid('1.2.840.10045.4.3.2').toString('hex')).toBe('06082a8648ce3d040302');
    expect(oid('2.5.29.30').toString('hex')).toBe('0603551d1e');
    expect(time(new Date('2026-12-13T12:34:56Z')).toString('latin1')).toBe('\x17\x0d261213123456Z');
    expect(time(new Date('2051-01-02T03:04:05Z')).toString('latin1')).toBe('\x18\x0f20510102030405Z');
  });
});

describe('phone access certificates', () => {
  const ca = makeCa({ host: 'myhost', now: NOW });
  const caX = new crypto.X509Certificate(ca.der);
  const caNotAfter = Date.parse(caX.validTo);
  const server = makeServerCert({ ca, caNotAfter, ips: ['192.168.1.23', '10.0.0.5'], now: NOW });
  const srvX = new crypto.X509Certificate(server.der);

  it('makes a self-signed CA, valid 5 years, with pathLen 0', () => {
    expect(caX.ca).toBe(true);
    expect(caX.verify(caX.publicKey)).toBe(true);
    expect(caX.subject).toContain('AI Chat Center local CA (myhost 2026-12-13)');
    expect(caX.issuer).toBe(caX.subject);
    expect(Date.parse(caX.validFrom)).toBeLessThan(NOW);
    expect(caNotAfter - NOW).toBe(CA_DAYS * DAY);
    expect(caX.publicKey.asymmetricKeyDetails?.namedCurve).toBe('prime256v1');
    expect(caX.serialNumber).toMatch(/^[0-9A-F]{32}$/);
  });

  it('signs a server certificate for <host>.local and the given addresses, 397 days, server auth only', () => {
    expect(srvX.ca).toBe(false);
    expect(srvX.subjectAltName).toBe('DNS:myhost.local, IP Address:192.168.1.23, IP Address:10.0.0.5');
    expect(srvX.checkIssued(caX)).toBe(true);
    expect(srvX.verify(caX.publicKey)).toBe(true);
    expect(srvX.checkIP('192.168.1.23')).toBe('192.168.1.23');
    expect(srvX.checkHost('myhost.local')).toBe('myhost.local');
    expect(srvX.checkHost('example.com')).toBeUndefined();
    expect(srvX.keyUsage).toEqual(['1.3.6.1.5.5.7.3.1']);
    expect(Date.parse(srvX.validTo) - NOW).toBe(SERVER_DAYS * DAY);
    expect(srvX.checkPrivateKey(server.key)).toBe(true);
  });

  it('never outlives the CA', () => {
    const late = makeServerCert({ ca, caNotAfter, ips: ['192.168.1.23'], now: caNotAfter - 10 * DAY });
    expect(Date.parse(new crypto.X509Certificate(late.der).validTo)).toBe(caNotAfter);
  });

  it('a CA without a usable host name signs addresses only', () => {
    expect(dnsLabel('My_Laptop.example.org')).toBe('my-laptop');
    expect(dnsLabel('---')).toBeNull();
    const ipOnly = makeCa({ host: null, now: NOW });
    const s = new crypto.X509Certificate(makeServerCert({ ca: ipOnly, caNotAfter, ips: ['192.168.0.2'], now: NOW }).der);
    expect(s.subjectAltName).toBe('IP Address:192.168.0.2');
  });

  it('the fingerprint is the SHA-256 of the CA certificate, as phones show it', () => {
    expect(fingerprint(ca.der)).toBe(caX.fingerprint256);
  });

  it('a TLS client that trusts the CA accepts the server for a private address, and name constraints refuse a public one', async () => {
    const now = Date.now();
    const ca = makeCa({ host: 'myhost', now });
    const caNotAfter = now + CA_DAYS * DAY;
    const server = makeServerCert({ ca, caNotAfter, ips: ['192.168.1.23'], now });
    const serve = async (der: Buffer, key: crypto.KeyObject) => {
      const s = https.createServer({ cert: toPem(der), key: key.export({ type: 'pkcs8', format: 'pem' }) as string }, (_q, r) => r.end('ok'));
      await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
      return s;
    };
    const connect = (port: number, ip: string) =>
      new Promise<string>((resolve) => {
        const sock = tls.connect({ host: '127.0.0.1', port, ca: toPem(ca.der), checkServerIdentity: (_h, cert) => tls.checkServerIdentity(ip, cert) }, () => {
          sock.end();
          resolve('ok');
        });
        sock.on('error', (e: NodeJS.ErrnoException) => resolve(`${e.code}: ${e.message}`));
      });
    const good = await serve(server.der, server.key);
    expect(await connect((good.address() as AddressInfo).port, '192.168.1.23')).toBe('ok');
    good.close();
    // A server certificate for a public address, signed by the same CA (as a stolen CA key would): refused.
    const outside = makeServerCert({ ca, caNotAfter, ips: ['8.8.8.8'], now });
    const bad = await serve(outside.der, outside.key);
    expect(await connect((bad.address() as AddressInfo).port, '8.8.8.8')).toMatch(/permitted subtree violation/i);
    bad.close();
  });

  it('openssl agrees: the chain verifies and a name outside the constraints is refused', () => {
    let has = true;
    try {
      execFileSync('openssl', ['version'], { stdio: 'ignore' });
    } catch {
      has = false;
    }
    if (!has) return;
    const d = tmpDir();
    fs.writeFileSync(path.join(d, 'ca.pem'), toPem(ca.der));
    fs.writeFileSync(path.join(d, 'srv.pem'), toPem(server.der));
    // Same clock as the CA and `-attime` below: a certificate made "now" would not be valid yet at NOW.
    const other = makeServerCert({ ca, caNotAfter, ips: ['8.8.8.8'], now: NOW });
    fs.writeFileSync(path.join(d, 'bad.pem'), toPem(other.der));
    const verify = (f: string) => {
      try {
        return execFileSync('openssl', ['verify', '-attime', String(Math.floor(NOW / 1000) + 60), '-CAfile', path.join(d, 'ca.pem'), path.join(d, f)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        return String((e as { stdout?: string }).stdout ?? '') + String((e as { stderr?: string }).stderr ?? '');
      }
    };
    expect(verify('srv.pem')).toContain('OK');
    expect(verify('bad.pem')).toMatch(/permitted subtree violation/);
    const text = execFileSync('openssl', ['x509', '-in', path.join(d, 'ca.pem'), '-noout', '-text'], { encoding: 'utf8' });
    expect(text).toMatch(/Name Constraints: critical/);
    expect(text).toMatch(/DNS:myhost\.local/);
    expect(text).toMatch(/IP:192\.168\.0\.0\/255\.255\.0\.0/);
    expect(text).toMatch(/CA:TRUE, pathlen:0/);
    // Every IPv6 address is excluded (::/0), not only left out of the permitted list.
    expect(text).toMatch(/Excluded:\s*\n\s*IP:0:0:0:0:0:0:0:0\/0:0:0:0:0:0:0:0/);
  });

  it('openssl refuses a server certificate for an IPv6 address signed by the CA', () => {
    let has = true;
    try {
      execFileSync('openssl', ['version'], { stdio: 'ignore' });
    } catch {
      has = false;
    }
    if (!has) return;
    const d = tmpDir();
    // A CA made now: openssl x509 -req dates the certificate it signs with the real clock.
    const fresh = makeCa({ host: 'myhost', now: Date.now() });
    const file = (n: string) => path.join(d, n);
    fs.writeFileSync(file('ca.pem'), toPem(fresh.der));
    fs.writeFileSync(file('ca.key'), fresh.key.export({ type: 'pkcs8', format: 'pem' }) as string);
    fs.writeFileSync(file('ext.cnf'), 'subjectAltName=IP:fd00::1\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\n');
    const run = (args: string[]) => execFileSync('openssl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    run(['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', file('v6.key'), '-subj', '/CN=v6', '-out', file('v6.csr')]);
    run(['x509', '-req', '-in', file('v6.csr'), '-CA', file('ca.pem'), '-CAkey', file('ca.key'), '-set_serial', '2', '-days', '30', '-extfile', file('ext.cnf'), '-out', file('v6.pem')]);
    let out: string;
    try {
      out = run(['verify', '-CAfile', file('ca.pem'), file('v6.pem')]);
    } catch (e) {
      out = String((e as { stdout?: string }).stdout ?? '') + String((e as { stderr?: string }).stderr ?? '');
    }
    // OpenSSL already refuses an address type missing from the permitted list; the excluded ::/0 is for verifiers that
    // do not (the CA's text above shows it).
    expect(out).toMatch(/(permitted|excluded) subtree violation/);
  });
});

describe('phone access TLS folder', () => {
  it('makes the CA once, keeps the server certificate, and reissues it on an address change or 30 days before its end', async () => {
    const dir = path.join(tmpDir(), 'tls');
    const a = await ensureTls({ dir, host: 'myhost', ips: ['192.168.1.23'], now: NOW });
    expect(a.caCreated).toBe(true);
    expect(a.reissued).toBe(true);
    if (process.platform !== 'win32') {
      expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
      for (const f of ['ca.key', 'ca.crt', 'server.key', 'server.crt', 'state.json']) expect(fs.statSync(path.join(dir, f)).mode & 0o777).toBe(0o600);
    }
    const b = await ensureTls({ dir, host: 'myhost', ips: ['192.168.1.23'], now: NOW + DAY });
    expect(b.caCreated).toBe(false);
    expect(b.reissued).toBe(false);
    expect(b.material.cert).toBe(a.material.cert);
    expect(b.material.fingerprint).toBe(a.material.fingerprint);
    // The address changed: a new server certificate, same CA.
    const c = await ensureTls({ dir, host: 'myhost', ips: ['192.168.1.40'], now: NOW + 2 * DAY });
    expect(c.reissued).toBe(true);
    expect(c.caCreated).toBe(false);
    expect(c.material.fingerprint).toBe(a.material.fingerprint);
    expect(new crypto.X509Certificate(c.material.cert).subjectAltName).toBe('DNS:myhost.local, IP Address:192.168.1.40');
    // 30 days before its end.
    const end = c.material.serverNotAfter;
    expect((await ensureTls({ dir, host: 'myhost', ips: ['192.168.1.40'], now: end - RENEW_BEFORE_MS - DAY })).reissued).toBe(false);
    const d = await ensureTls({ dir, host: 'myhost', ips: ['192.168.1.40'], now: end - RENEW_BEFORE_MS + DAY });
    expect(d.reissued).toBe(true);
    expect(d.material.serverNotAfter).toBeGreaterThan(end);
    expect((await readCaInfo(dir))?.fingerprint).toBe(a.material.fingerprint);
  });

  it('replaces a CA of the older format (no IPv6 exclusion), once', async () => {
    const dir = path.join(tmpDir(), 'tls');
    const a = await ensureTls({ dir, host: 'h', ips: ['192.168.1.2'], now: NOW });
    const state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
    expect(state.caFormat).toBe(CA_FORMAT);
    delete state.caFormat;
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state));
    const b = await ensureTls({ dir, host: 'h', ips: ['192.168.1.2'], now: NOW });
    expect(b.caCreated).toBe(true);
    expect(b.material.fingerprint).not.toBe(a.material.fingerprint);
    const c = await ensureTls({ dir, host: 'h', ips: ['192.168.1.2'], now: NOW });
    expect(c.caCreated).toBe(false);
    expect(c.material.fingerprint).toBe(b.material.fingerprint);
  });

  it('a damaged CA key makes a new CA (phones install it again); reset removes everything', async () => {
    const dir = path.join(tmpDir(), 'tls');
    const a = await ensureTls({ dir, host: 'h', ips: ['192.168.1.2'], now: NOW });
    fs.writeFileSync(path.join(dir, 'ca.key'), 'garbage');
    const b = await ensureTls({ dir, host: 'h', ips: ['192.168.1.2'], now: NOW });
    expect(b.caCreated).toBe(true);
    expect(b.material.fingerprint).not.toBe(a.material.fingerprint);
    await removeTls(dir);
    expect(fs.existsSync(dir)).toBe(false);
    expect(await readCaInfo(dir)).toBeNull();
  });
});
