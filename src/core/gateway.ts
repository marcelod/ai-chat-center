import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

// The router of the local network (spec 2026-12-13-phone-access, 3.3): its address and hardware address tell one
// home network from a café or office that uses the same private range (192.168.1.0/24 is everywhere). Read with no
// shell: Linux from /proc, macOS with `route` and `arp`, Windows (experimental) with one fixed PowerShell script.
// Every reader gives up quietly (null) and never throws.

/** The default gateway of an interface. */
export interface Gateway {
  ip: string;
  /** Its hardware address, `aa:bb:cc:dd:ee:ff` lower-case (absent: not readable now). */
  mac?: string;
}

export interface GatewayDeps {
  platform?: NodeJS.Platform;
  /** Reads a text file (Linux /proc). */
  readFile?: (file: string) => Promise<string>;
  /** Runs a program with a fixed argv (no shell) and gives its stdout. */
  run?: (file: string, args: string[], timeoutMs: number) => Promise<string>;
  env?: NodeJS.ProcessEnv;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const isIPv4 = (s: string) => IPV4.test(s) && s.split('.').every((p) => Number(p) <= 255);
/** An interface name safe to pass as an argument (macOS `-ifscope`). */
const SAFE_IFACE = /^[A-Za-z0-9._-]{1,32}$/;

/** `A4-2B-B0-1-2-3`, `a4:2b:b0:01:02:03` and the like as `a4:2b:b0:01:02:03`; null for an empty or broken one. */
export function normalizeMac(raw: string | undefined): string | null {
  const parts = (raw ?? '').trim().toLowerCase().split(/[:-]/);
  if (parts.length !== 6 || parts.some((p) => !/^[0-9a-f]{1,2}$/.test(p))) return null;
  const mac = parts.map((p) => p.padStart(2, '0')).join(':');
  return mac === '00:00:00:00:00:00' || mac === 'ff:ff:ff:ff:ff:ff' ? null : mac;
}

/** A little-endian hex IPv4 address from /proc/net/route (`0101A8C0` is 192.168.1.1). */
const procIp = (hex: string): string | null => {
  if (!/^[0-9A-Fa-f]{8}$/.test(hex)) return null;
  const n = parseInt(hex, 16);
  return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24].join('.');
};

/** Linux: the default route of `iface` (lowest metric) in /proc/net/route, then its entry in /proc/net/arp. */
export function parseLinux(route: string, arp: string, iface?: string): Gateway | null {
  let best: { ip: string; metric: number; dev: string } | null = null;
  for (const line of route.split('\n').slice(1)) {
    const f = line.trim().split(/\s+/);
    if (f.length < 8) continue;
    const [dev, dest, gw, flags, , , metric, mask] = f;
    // RTF_UP (1) and RTF_GATEWAY (2), destination and mask 0: a default route through a router.
    if (dest !== '00000000' || mask !== '00000000' || (parseInt(flags, 16) & 3) !== 3) continue;
    if (iface && dev !== iface) continue;
    const ip = procIp(gw);
    const m = Number(metric);
    if (!ip || ip === '0.0.0.0' || !Number.isFinite(m)) continue;
    if (!best || m < best.metric) best = { ip, metric: m, dev };
  }
  if (!best) return null;
  let mac: string | null = null;
  for (const line of arp.split('\n').slice(1)) {
    const f = line.trim().split(/\s+/);
    if (f.length < 6) continue;
    const [ip, , flags, hw, , dev] = f;
    // ATF_COM (2): a complete entry.
    if (ip === best.ip && dev === best.dev && (parseInt(flags, 16) & 2) === 2) mac = normalizeMac(hw);
  }
  return mac ? { ip: best.ip, mac } : { ip: best.ip };
}

/** macOS `route -n get default`: the gateway, if it is an IPv4 router on `iface` (when given). */
export function parseMacRoute(out: string, iface?: string): string | null {
  const gw = /^\s*gateway:\s*(\S+)\s*$/m.exec(out)?.[1];
  const dev = /^\s*interface:\s*(\S+)\s*$/m.exec(out)?.[1];
  if (!gw || !isIPv4(gw) || (iface && dev !== iface)) return null;
  return gw;
}

/** macOS `arp -n <ip>`: `? (192.168.1.1) at a4:2b:b0:1:2:3 on en0 ifscope [ethernet]`. */
export function parseMacArp(out: string, ip: string): string | null {
  for (const line of out.split('\n')) {
    const m = /\(([\d.]+)\)\s+at\s+(\S+)/.exec(line);
    if (m && m[1] === ip) return normalizeMac(m[2]);
  }
  return null;
}

/**
 * Windows: one line per default route, `<metric>\t<next hop>\t<MAC of the next hop>\t<interface alias>`. Fixed text:
 * nothing from outside goes into it (the interface is matched here, in JS).
 */
export const WINDOWS_SCRIPT =
  "$ErrorActionPreference='SilentlyContinue'; " +
  "Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' | ForEach-Object { " +
  '$n = Get-NetNeighbor -AddressFamily IPv4 -IPAddress $_.NextHop -InterfaceIndex $_.ifIndex | Select-Object -First 1; ' +
  '"$($_.RouteMetric)`t$($_.NextHop)`t$($n.LinkLayerAddress)`t$($_.InterfaceAlias)" }';

export function parseWindows(out: string, iface?: string): Gateway | null {
  let best: { g: Gateway; metric: number } | null = null;
  for (const line of out.split(/\r?\n/)) {
    const [metric, ip, mac, alias] = line.split('\t');
    if (!ip || !isIPv4(ip.trim()) || ip.trim() === '0.0.0.0') continue;
    if (iface && (alias ?? '').trim() !== iface) continue;
    const m = Number(metric);
    const hw = normalizeMac(mac);
    const g: Gateway = hw ? { ip: ip.trim(), mac: hw } : { ip: ip.trim() };
    if (!best || (Number.isFinite(m) ? m : Infinity) < best.metric) best = { g, metric: Number.isFinite(m) ? m : Infinity };
  }
  return best?.g ?? null;
}

const runFile = (file: string, args: string[], timeoutMs: number): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 256 * 1024, windowsHide: true, encoding: 'utf8' }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });

/** The default gateway of `iface` (the interface of the phone network), or null when it cannot be read. */
export async function readGateway(iface?: string, deps: GatewayDeps = {}): Promise<Gateway | null> {
  const platform = deps.platform ?? process.platform;
  const readFile = deps.readFile ?? ((f: string) => fs.readFile(f, 'utf8'));
  const run = deps.run ?? runFile;
  try {
    if (platform === 'linux') {
      const [route, arp] = await Promise.all([readFile('/proc/net/route'), readFile('/proc/net/arp').catch(() => '')]);
      return parseLinux(route, arp, iface);
    }
    if (platform === 'darwin') {
      // Scoped to the interface first: with a VPN on, the plain default route goes through the tunnel.
      let ip: string | null = null;
      if (iface && SAFE_IFACE.test(iface)) ip = parseMacRoute(await run('/sbin/route', ['-n', 'get', '-ifscope', iface, 'default'], 3000).catch(() => ''), iface);
      ip ??= parseMacRoute(await run('/sbin/route', ['-n', 'get', 'default'], 3000), iface);
      if (!ip) return null;
      const mac = parseMacArp(await run('/usr/sbin/arp', ['-n', ip], 3000).catch(() => ''), ip);
      return mac ? { ip, mac } : { ip };
    }
    if (platform === 'win32') {
      const root = (deps.env ?? process.env).SystemRoot || 'C:\\Windows';
      const ps = path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      return parseWindows(await run(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT], 8000), iface);
    }
    return null;
  } catch {
    return null;
  }
}
