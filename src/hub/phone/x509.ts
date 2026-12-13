import crypto, { type KeyObject } from 'node:crypto';
import { bits, bool, explicit, implicit, implicitConstructed, int, octets, oid, seq, set, time, utf8 } from './der.js';

// The phone access certificates (spec 2026-12-13-phone-access, 2.1): a private CA of this install, limited by name
// constraints to `<hostname>.local` and the private IPv4 ranges, and the server certificate it signs. Both ECDSA
// P-256 with SHA-256.

const OID = {
  ecPublicKey: '1.2.840.10045.2.1',
  prime256v1: '1.2.840.10045.3.1.7',
  ecdsaSha256: '1.2.840.10045.4.3.2',
  commonName: '2.5.4.3',
  organization: '2.5.4.10',
  subjectKeyId: '2.5.29.14',
  keyUsage: '2.5.29.15',
  subjectAltName: '2.5.29.17',
  basicConstraints: '2.5.29.19',
  nameConstraints: '2.5.29.30',
  authorityKeyId: '2.5.29.35',
  extKeyUsage: '2.5.29.37',
  serverAuth: '1.3.6.1.5.5.7.3.1',
};

/** The private IPv4 ranges (RFC 1918) the CA may sign for: address and mask. */
export const PRIVATE_RANGES: [string, string][] = [
  ['10.0.0.0', '255.0.0.0'],
  ['172.16.0.0', '255.240.0.0'],
  ['192.168.0.0', '255.255.0.0'],
];

/**
 * The CA's format, saved next to it: a CA made by an older format is replaced (and phones install the new one).
 * 2: name constraints also exclude every IPv6 address (0.11.1).
 */
export const CA_FORMAT = 2;

export const CA_DAYS = 5 * 365;
/** Inside every browser limit, Apple's 825 days for user-added roots included. */
export const SERVER_DAYS = 397;
const DAY = 86_400_000;
/** Clock skew between the computer and the phone: certificates start an hour early. */
const SKEW_MS = 3600_000;

const ORG = 'AI Chat Center';

function name(cn: string): Buffer {
  return seq(set(seq(oid(OID.organization), utf8(ORG))), set(seq(oid(OID.commonName), utf8(cn))));
}

const ext = (id: string, critical: boolean, value: Buffer): Buffer =>
  critical ? seq(oid(id), bool(true), octets(value)) : seq(oid(id), octets(value));

const ipBytes = (ip: string): Buffer => Buffer.from(ip.split('.').map(Number));

/** The uncompressed EC point of a P-256 public key (what the BIT STRING of its SPKI holds). */
export function publicPoint(key: KeyObject): Buffer {
  const jwk = (key.type === 'private' ? crypto.createPublicKey(key) : key).export({ format: 'jwk' });
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]);
}

/** RFC 5280 4.2.1.2 method 1: SHA-1 of the public key bits. */
export function keyId(key: KeyObject): Buffer {
  return crypto.createHash('sha1').update(publicPoint(key)).digest();
}

function spki(key: KeyObject): Buffer {
  return seq(seq(oid(OID.ecPublicKey), oid(OID.prime256v1)), bits(publicPoint(key)));
}

function sign(tbs: Buffer, signer: KeyObject): Buffer {
  const sigAlg = seq(oid(OID.ecdsaSha256));
  const sig = crypto.sign('sha256', tbs, signer); // DER ECDSA-Sig-Value
  return seq(tbs, sigAlg, bits(sig));
}

function tbs(o: { serial: Buffer; issuer: string; subject: string; notBefore: Date; notAfter: Date; key: KeyObject; extensions: Buffer[] }): Buffer {
  return seq(
    explicit(0, int(2)),
    int(o.serial),
    seq(oid(OID.ecdsaSha256)),
    name(o.issuer),
    seq(time(o.notBefore), time(o.notAfter)),
    name(o.subject),
    spki(o.key),
    explicit(3, seq(...o.extensions)),
  );
}

/** 16 random bytes, positive (the top bit cleared) and never zero. */
function serial(): Buffer {
  const b = crypto.randomBytes(16);
  b[0] = (b[0] & 0x7f) | 0x01;
  return b;
}

export const newKey = (): KeyObject => crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;

/** The host name as a DNS label: lowercase letters, digits and hyphens; null when nothing usable is left. */
export function dnsLabel(hostname: string): string | null {
  const s = hostname
    .toLowerCase()
    .split('.')[0]
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 63)
    .replace(/-$/, '');
  return s ? s : null;
}

export interface CaCert {
  der: Buffer;
  key: KeyObject;
  /** The subject common name, repeated as the issuer of every server certificate. */
  cn: string;
  /** The `.local` name it may sign for (null: IP addresses only). */
  host: string | null;
}

/** A new CA, valid 5 years, limited to `<host>.local` and the private IPv4 ranges (never IPv6). */
export function makeCa(o: { host: string | null; now: number; key?: KeyObject }): CaCert {
  const key = o.key ?? newKey();
  const date = new Date(o.now).toISOString().slice(0, 10);
  const cn = `AI Chat Center local CA (${o.host ?? 'local'} ${date})`;
  const permitted = [
    ...(o.host ? [seq(implicit(2, Buffer.from(`${o.host}.local`, 'ascii')))] : []),
    ...PRIVATE_RANGES.map(([a, m]) => seq(implicit(7, Buffer.concat([ipBytes(a), ipBytes(m)])))),
  ];
  const der = sign(
    tbs({
      serial: serial(),
      issuer: cn,
      subject: cn,
      notBefore: new Date(o.now - SKEW_MS),
      notAfter: new Date(o.now + CA_DAYS * DAY),
      key,
      extensions: [
        ext(OID.basicConstraints, true, seq(bool(true), int(0))),
        // keyCertSign (bit 5) and cRLSign (bit 6): 0b0000_0110, one unused bit.
        ext(OID.keyUsage, true, bits(Buffer.from([0x06]), 1)),
        ext(OID.subjectKeyId, false, octets(keyId(key))),
        // Permitted: the `.local` name and the private IPv4 ranges. Excluded: all of IPv6 (::/0), so a verifier that
        // reads a missing IPv6 subtree as "anything goes" still refuses an IPv6 address.
        ext(OID.nameConstraints, true, seq(implicitConstructed(0, Buffer.concat(permitted)), implicitConstructed(1, seq(implicit(7, Buffer.alloc(32)))))),
      ],
    }),
    key,
  );
  return { der, key, cn, host: o.host };
}

/**
 * A server certificate signed by `ca`, for `<ca.host>.local` and the given private IPv4 addresses, valid 397 days
 * (never past the CA's own end).
 */
export function makeServerCert(o: { ca: CaCert; caNotAfter: number; ips: string[]; now: number; key?: KeyObject }): { der: Buffer; key: KeyObject; notAfter: number } {
  const key = o.key ?? newKey();
  const dns = o.ca.host ? `${o.ca.host}.local` : null;
  const sans = [...(dns ? [implicit(2, Buffer.from(dns, 'ascii'))] : []), ...o.ips.map((ip) => implicit(7, ipBytes(ip)))];
  if (sans.length === 0) throw new Error('a server certificate needs a name or an address');
  const notAfter = Math.min(o.now + SERVER_DAYS * DAY, o.caNotAfter);
  const der = sign(
    tbs({
      serial: serial(),
      issuer: o.ca.cn,
      subject: dns ?? o.ips[0],
      notBefore: new Date(o.now - SKEW_MS),
      notAfter: new Date(notAfter),
      key,
      extensions: [
        ext(OID.basicConstraints, true, seq()),
        // digitalSignature (bit 0): 0b1000_0000, seven unused bits.
        ext(OID.keyUsage, true, bits(Buffer.from([0x80]), 7)),
        ext(OID.extKeyUsage, false, seq(oid(OID.serverAuth))),
        ext(OID.subjectKeyId, false, octets(keyId(key))),
        ext(OID.authorityKeyId, false, seq(implicit(0, keyId(o.ca.key)))),
        ext(OID.subjectAltName, false, seq(...sans)),
      ],
    }),
    o.ca.key,
  );
  return { der, key, notAfter };
}

export const toPem = (der: Buffer, label = 'CERTIFICATE'): string =>
  `-----BEGIN ${label}-----\n${der.toString('base64').replace(/(.{64})/g, '$1\n').replace(/\n$/, '')}\n-----END ${label}-----\n`;

/** The SHA-256 fingerprint as the phones show it: upper-case hex pairs joined by colons. */
export const fingerprint = (der: Buffer): string =>
  crypto.createHash('sha256').update(der).digest('hex').toUpperCase().replace(/(..)(?!$)/g, '$1:');
