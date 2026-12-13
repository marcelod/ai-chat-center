import os from 'node:os';

// The computer's addresses on the local network, for phone access (spec 2026-12-13-phone-access, 3.3 and 3.5).
// Only private IPv4 addresses (RFC 1918) on what looks like Wi-Fi or Ethernet: Docker and VM bridges, VPN tunnels
// and loopback are left out by interface name.

export type Interfaces = ReturnType<typeof os.networkInterfaces>;

/** A private address of this computer and its network. */
export interface LanAddress {
  address: string;
  netmask: string;
  /** The network in CIDR form, e.g. 192.168.1.0/24. */
  cidr: string;
  iface: string;
}

/** The network phone access was turned on in (saved by `/cc phone on`). */
export interface PhoneNetwork {
  cidr: string;
}

const VIRTUAL = /^(lo|docker|br-|veth|virbr|vboxnet|vmnet|vnet|lxcbr|lxdbr|cni|flannel|cali|weave|kube|podman|tun|tap|wg|tailscale|zt|utun|ppp|ipsec|gif|stf|awdl|llw|anpi|bridge|vEthernet|VirtualBox|VMware|Hyper-V)/i;

const toInt = (ip: string): number | null => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
};
const fromInt = (n: number): string => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

/** An IPv4 address in 10/8, 172.16/12 or 192.168/16. */
export function isPrivateIPv4(ip: string): boolean {
  const n = toInt(ip);
  if (n === null) return false;
  return n >>> 24 === 10 || n >>> 20 === (172 << 4) + 1 || n >>> 16 === (192 << 8) + 168;
}

/** `::ffff:192.168.1.5` (an IPv4 client on a dual-stack socket) as `192.168.1.5`; anything else as it is. */
export const plainIPv4 = (ip: string | undefined): string => (ip ?? '').replace(/^::ffff:/i, '');

function prefixLength(mask: number): number | null {
  let bits = 0;
  while (bits < 32 && mask & (0x80000000 >>> bits)) bits++;
  // A mask must be contiguous ones then zeros.
  return ((bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0) === mask) ? bits : null;
}

export function cidrOf(address: string, netmask: string): string | null {
  const a = toInt(address);
  const m = toInt(netmask);
  if (a === null || m === null) return null;
  const len = prefixLength(m);
  if (len === null || len < 8) return null;
  return `${fromInt((a & m) >>> 0)}/${len}`;
}

/** True when `ip` is inside `cidr`. */
export function inCidr(ip: string, cidr: string): boolean {
  const [net, lenS] = cidr.split('/');
  const a = toInt(ip);
  const n = toInt(net);
  const len = Number(lenS);
  if (a === null || n === null || !Number.isInteger(len) || len < 0 || len > 32) return false;
  const mask = len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0;
  return ((a & mask) >>> 0) === ((n & mask) >>> 0);
}

/** The private IPv4 addresses of the real network interfaces. */
export function lanAddresses(ifaces: Interfaces = os.networkInterfaces()): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [iface, list] of Object.entries(ifaces)) {
    if (!list || VIRTUAL.test(iface)) continue;
    for (const a of list) {
      if (a.internal || a.family !== 'IPv4' || !isPrivateIPv4(a.address)) continue;
      const cidr = cidrOf(a.address, a.netmask);
      if (cidr) out.push({ address: a.address, netmask: a.netmask, cidr, iface });
    }
  }
  return out;
}

/** The network phone access is turned on in: the first real private network (null: none). */
export function currentNetwork(ifaces?: Interfaces): PhoneNetwork | null {
  const first = lanAddresses(ifaces)[0];
  return first ? { cidr: first.cidr } : null;
}

export function validNetwork(v: unknown): v is PhoneNetwork {
  if (!v || typeof v !== 'object') return false;
  const cidr = (v as { cidr?: unknown }).cidr;
  if (typeof cidr !== 'string') return false;
  const [net, len] = cidr.split('/');
  return isPrivateIPv4(net) && /^\d{1,2}$/.test(len) && Number(len) >= 8 && Number(len) <= 32;
}

/**
 * The phone listener's port: fixed, because the port is part of the phone's origin (its cookie, installed app and push
 * subscription). 7800: outside the 7777–7787 range the computer's own listener tries; its IANA entry (Apple Software
 * Restore) is nothing a desktop runs. AI_CHAT_CENTER_PHONE_PORT overrides it (0: any free port, for tests).
 */
export const PHONE_PORT = 7800;

export function phonePort(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.AI_CHAT_CENTER_PHONE_PORT;
  if (raw === undefined || raw === '') return PHONE_PORT;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : PHONE_PORT;
}
