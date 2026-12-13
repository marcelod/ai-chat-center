import os from 'node:os';
import { normalizeMac, type Gateway } from './gateway.js';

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

/**
 * The network phone access was turned on in (saved by `/cc phone on`). The range alone is not enough (the same
 * 192.168.x.0/24 is in many homes, cafés and offices): the interface and its router are saved with it.
 */
export interface PhoneNetwork {
  cidr: string;
  /** The interface it was on (`wlp2s0`, `en0`, `Wi-Fi`). */
  iface?: string;
  /** The router's address and hardware address, when they could be read. */
  gateway?: string;
  gatewayMac?: string;
  /**
   * Set by the hub when the computer left a network whose router could not be identified: it cannot tell that
   * network from another one with the same range, so it stays paused until a new `/cc phone on`.
   */
  left?: true;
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

/** The first real private network (null: none): the one `/cc phone on` turns phone access on in. */
export function currentLan(ifaces?: Interfaces): LanAddress | null {
  return lanAddresses(ifaces)[0] ?? null;
}

/** What is saved for a network: its range, its interface and, when it could be read, its router. */
export function networkOf(lan: LanAddress, gw: Gateway | null): PhoneNetwork {
  const mac = normalizeMac(gw?.mac);
  return { cidr: lan.cidr, iface: lan.iface, ...(gw && toInt(gw.ip) !== null ? { gateway: gw.ip, ...(mac ? { gatewayMac: mac } : {}) } : {}) };
}

/** True when the saved network has a router to recognize it by (address and hardware address). */
export const identified = (n: PhoneNetwork): boolean => !!n.gateway && !!n.gatewayMac;

/** The prefix length of a CIDR (`192.168.0.0/16` is 16). */
export const prefixOf = (cidr: string): number => Number(cidr.split('/')[1]);

/** A saved network, cleaned (null: not a valid one). */
export function normalizeNetwork(v: unknown): PhoneNetwork | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { cidr?: unknown; iface?: unknown; gateway?: unknown; gatewayMac?: unknown; left?: unknown };
  if (typeof o.cidr !== 'string') return null;
  const [net, len] = o.cidr.split('/');
  if (!isPrivateIPv4(net) || !/^\d{1,2}$/.test(len ?? '') || Number(len) < 8 || Number(len) > 32) return null;
  const n: PhoneNetwork = { cidr: o.cidr };
  if (typeof o.iface === 'string' && o.iface.length > 0 && o.iface.length <= 64 && !/[\p{C}]/u.test(o.iface)) n.iface = o.iface;
  if (typeof o.gateway === 'string' && toInt(o.gateway) !== null) {
    n.gateway = o.gateway;
    const mac = typeof o.gatewayMac === 'string' ? normalizeMac(o.gatewayMac) : null;
    if (mac) n.gatewayMac = mac;
  }
  if (o.left === true) n.left = true;
  return n;
}

export const validNetwork = (v: unknown): v is PhoneNetwork => normalizeNetwork(v) !== null;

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
