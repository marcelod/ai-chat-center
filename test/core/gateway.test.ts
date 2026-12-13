import { describe, expect, it } from 'vitest';
import { normalizeMac, parseLinux, parseMacArp, parseMacRoute, parseWindows, readGateway, WINDOWS_SCRIPT } from '../../src/core/gateway.js';

// Canned outputs only: no test reads the machine's routes or runs a network command.

const ROUTE = [
  'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT',
  'tun0\t00000000\t0100080A\t0003\t0\t0\t50\t00000000\t0\t0\t0',
  'wlp2s0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0',
  'eth0\t00000000\t0100A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0',
  'wlp2s0\t0001A8C0\t00000000\t0001\t0\t0\t600\t00FFFFFF\t0\t0\t0',
  'docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0',
].join('\n');
const ARP = [
  'IP address       HW type     Flags       HW address            Mask     Device',
  '192.168.1.1      0x1         0x2         a4:2b:b0:11:22:33     *        wlp2s0',
  '192.168.0.1      0x1         0x0         00:00:00:00:00:00     *        eth0',
  '192.168.1.1      0x1         0x2         de:ad:be:ef:00:01     *        eth0',
].join('\n');

describe('reading the router (phone access network pause)', () => {
  it('normalizes hardware addresses', () => {
    expect(normalizeMac('A4-2B-B0-1-2-3')).toBe('a4:2b:b0:01:02:03');
    expect(normalizeMac('a4:2b:b0:11:22:33')).toBe('a4:2b:b0:11:22:33');
    expect(normalizeMac('00:00:00:00:00:00')).toBeNull();
    expect(normalizeMac('(incomplete)')).toBeNull();
    expect(normalizeMac(undefined)).toBeNull();
  });

  it('Linux: the default route of the interface and its complete ARP entry on that interface', () => {
    expect(parseLinux(ROUTE, ARP, 'wlp2s0')).toEqual({ ip: '192.168.1.1', mac: 'a4:2b:b0:11:22:33' });
    // An incomplete entry gives the address only.
    expect(parseLinux(ROUTE, ARP, 'eth0')).toEqual({ ip: '192.168.0.1' });
    // No interface: the lowest metric (here the VPN tunnel); no ARP on a tunnel.
    expect(parseLinux(ROUTE, ARP)).toEqual({ ip: '10.8.0.1' });
    expect(parseLinux(ROUTE, ARP, 'enp3s0')).toBeNull();
    expect(parseLinux('garbage', '', 'wlp2s0')).toBeNull();
  });

  it('macOS: route and arp outputs', () => {
    const route = '   route to: default\ndestination: default\n       mask: default\n    gateway: 192.168.1.1\n  interface: en0\n      flags: <UP,GATEWAY,DONE,STATIC,PRCLONING>\n';
    expect(parseMacRoute(route, 'en0')).toBe('192.168.1.1');
    expect(parseMacRoute(route, 'en1')).toBeNull();
    expect(parseMacRoute('    gateway: link#14\n  interface: utun3\n')).toBeNull();
    expect(parseMacArp('? (192.168.1.1) at a4:2b:b0:1:2:3 on en0 ifscope [ethernet]\n', '192.168.1.1')).toBe('a4:2b:b0:01:02:03');
    expect(parseMacArp('? (192.168.1.1) at (incomplete) on en0 ifscope [ethernet]\n', '192.168.1.1')).toBeNull();
    expect(parseMacArp('? (192.168.1.10) at a4:2b:b0:1:2:3 on en0\n', '192.168.1.1')).toBeNull();
  });

  it('Windows: the default route of the interface alias, with its neighbor', () => {
    const out = '25\t192.168.1.1\tA4-2B-B0-11-22-33\tWi-Fi\r\n5\t10.0.0.1\t\tEthernet 2\r\n';
    expect(parseWindows(out, 'Wi-Fi')).toEqual({ ip: '192.168.1.1', mac: 'a4:2b:b0:11:22:33' });
    expect(parseWindows(out, 'Ethernet 2')).toEqual({ ip: '10.0.0.1' });
    expect(parseWindows(out)).toEqual({ ip: '10.0.0.1' });
    expect(parseWindows(out, 'Wi-Fi 2')).toBeNull();
  });

  it('runs only fixed programs with a fixed argv and a timeout; the interface name never reaches a shell', async () => {
    const calls: { file: string; args: string[]; timeoutMs: number }[] = [];
    const run = async (file: string, args: string[], timeoutMs: number) => {
      calls.push({ file, args, timeoutMs });
      if (file === '/sbin/route') return '    gateway: 192.168.1.1\n  interface: en0\n';
      if (file === '/usr/sbin/arp') return '? (192.168.1.1) at a4:2b:b0:11:22:33 on en0 ifscope [ethernet]\n';
      return '25\t192.168.1.1\tA4-2B-B0-11-22-33\tWi-Fi; rm -rf ~\r\n';
    };
    expect(await readGateway('en0', { platform: 'darwin', run })).toEqual({ ip: '192.168.1.1', mac: 'a4:2b:b0:11:22:33' });
    expect(calls.map((c) => [c.file, ...c.args])).toEqual([
      ['/sbin/route', '-n', 'get', '-ifscope', 'en0', 'default'],
      ['/usr/sbin/arp', '-n', '192.168.1.1'],
    ]);
    calls.length = 0;
    // A name that is not a plain identifier is not passed to route at all (only the unscoped route, then compared).
    expect(await readGateway('en0; reboot', { platform: 'darwin', run })).toBeNull();
    expect(calls.map((c) => c.args)).toEqual([['-n', 'get', 'default']]);
    calls.length = 0;
    expect(await readGateway('Wi-Fi; rm -rf ~', { platform: 'win32', run, env: { SystemRoot: 'C:\\Windows' } })).toEqual({ ip: '192.168.1.1', mac: 'a4:2b:b0:11:22:33' });
    expect(calls[0].file).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    expect(calls[0].args).toEqual(['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT]);
    expect(calls.every((c) => c.timeoutMs > 0 && c.timeoutMs <= 10_000)).toBe(true);
  });

  it('Linux reads /proc only; any failure gives null, never a throw', async () => {
    const files: string[] = [];
    const readFile = async (f: string) => (files.push(f), f.endsWith('route') ? ROUTE : ARP);
    expect(await readGateway('wlp2s0', { platform: 'linux', readFile })).toEqual({ ip: '192.168.1.1', mac: 'a4:2b:b0:11:22:33' });
    expect(files.sort()).toEqual(['/proc/net/arp', '/proc/net/route']);
    expect(await readGateway('wlp2s0', { platform: 'linux', readFile: async () => Promise.reject(new Error('EACCES')) })).toBeNull();
    expect(await readGateway('en0', { platform: 'darwin', run: async () => Promise.reject(new Error('ETIMEDOUT')) })).toBeNull();
    expect(await readGateway('x', { platform: 'freebsd' })).toBeNull();
  });
});
