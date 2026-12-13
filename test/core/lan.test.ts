import { describe, expect, it } from 'vitest';
import { cidrOf, currentLan, identified, inCidr, isPrivateIPv4, lanAddresses, networkOf, normalizeNetwork, phonePort, plainIPv4, prefixOf, validNetwork, type Interfaces } from '../../src/core/lan.js';

const v4 = (address: string, netmask: string, internal = false) => ({ address, netmask, family: 'IPv4' as const, mac: '', internal, cidr: `${address}/24` });

describe('local network addresses (phone access)', () => {
  it('knows the private IPv4 ranges', () => {
    for (const ip of ['10.1.2.3', '172.16.0.1', '172.31.255.254', '192.168.1.23']) expect(isPrivateIPv4(ip)).toBe(true);
    for (const ip of ['172.15.0.1', '172.32.0.1', '8.8.8.8', '100.64.0.1', '127.0.0.1', '169.254.1.1', '192.169.0.1', 'x', '300.1.1.1']) expect(isPrivateIPv4(ip)).toBe(false);
  });

  it('computes networks and membership', () => {
    expect(cidrOf('192.168.1.23', '255.255.255.0')).toBe('192.168.1.0/24');
    expect(cidrOf('10.5.6.7', '255.255.0.0')).toBe('10.5.0.0/16');
    expect(cidrOf('10.5.6.7', '255.0.255.0')).toBeNull();
    expect(inCidr('192.168.1.200', '192.168.1.0/24')).toBe(true);
    expect(inCidr('192.168.2.1', '192.168.1.0/24')).toBe(false);
    expect(plainIPv4('::ffff:192.168.1.5')).toBe('192.168.1.5');
  });

  it('keeps Wi-Fi and Ethernet, drops loopback, Docker, VM bridges, VPN tunnels and public addresses', () => {
    const ifaces: Interfaces = {
      lo: [v4('127.0.0.1', '255.0.0.0', true)],
      docker0: [v4('172.17.0.1', '255.255.0.0')],
      'br-1234': [v4('172.18.0.1', '255.255.0.0')],
      virbr0: [v4('192.168.122.1', '255.255.255.0')],
      tailscale0: [v4('100.101.1.2', '255.255.255.255')],
      wg0: [v4('10.8.0.2', '255.255.255.0')],
      eth0: [v4('203.0.113.5', '255.255.255.0')],
      wlp2s0: [v4('192.168.1.23', '255.255.255.0'), { address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: '', internal: false, cidr: 'fe80::1/64', scopeid: 2 }],
    };
    expect(lanAddresses(ifaces)).toEqual([{ address: '192.168.1.23', netmask: '255.255.255.0', cidr: '192.168.1.0/24', iface: 'wlp2s0' }]);
    expect(currentLan(ifaces)).toEqual({ address: '192.168.1.23', netmask: '255.255.255.0', cidr: '192.168.1.0/24', iface: 'wlp2s0' });
    expect(currentLan({ lo: [v4('127.0.0.1', '255.0.0.0', true)] })).toBeNull();
  });

  it('a saved network must be private', () => {
    expect(validNetwork({ cidr: '192.168.1.0/24' })).toBe(true);
    expect(validNetwork({ cidr: '8.8.8.0/24' })).toBe(false);
    expect(validNetwork({ cidr: '192.168.1.0/4' })).toBe(false);
    expect(validNetwork('x')).toBe(false);
  });

  it('saves the range with its interface and router; identified only with the router hardware address', () => {
    const lan = { address: '192.168.1.23', netmask: '255.255.255.0', cidr: '192.168.1.0/24', iface: 'wlp2s0' };
    const full = networkOf(lan, { ip: '192.168.1.1', mac: 'A4-2B-B0-01-02-03' });
    expect(full).toEqual({ cidr: '192.168.1.0/24', iface: 'wlp2s0', gateway: '192.168.1.1', gatewayMac: 'a4:2b:b0:01:02:03' });
    expect(identified(full)).toBe(true);
    expect(identified(networkOf(lan, { ip: '192.168.1.1' }))).toBe(false);
    expect(networkOf(lan, null)).toEqual({ cidr: '192.168.1.0/24', iface: 'wlp2s0' });
    expect(identified(networkOf(lan, null))).toBe(false);
    expect(prefixOf('10.0.0.0/8')).toBe(8);
  });

  it('cleans a saved network: keeps the known fields, drops broken ones', () => {
    expect(normalizeNetwork({ cidr: '192.168.1.0/24', iface: 'en0', gateway: '192.168.1.1', gatewayMac: 'A4:2B:B0:1:2:3', left: true, extra: 1 })).toEqual({ cidr: '192.168.1.0/24', iface: 'en0', gateway: '192.168.1.1', gatewayMac: 'a4:2b:b0:01:02:03', left: true });
    expect(normalizeNetwork({ cidr: '192.168.1.0/24', iface: 'a\nb', gateway: 'x', gatewayMac: 'zz', left: 'yes' })).toEqual({ cidr: '192.168.1.0/24' });
    // A hardware address without the router address means nothing.
    expect(normalizeNetwork({ cidr: '192.168.1.0/24', gatewayMac: 'a4:2b:b0:01:02:03' })).toEqual({ cidr: '192.168.1.0/24' });
    expect(normalizeNetwork({ cidr: '8.8.8.0/24' })).toBeNull();
  });

  it('the phone port is 7800 unless the environment says otherwise', () => {
    expect(phonePort({})).toBe(7800);
    expect(phonePort({ AI_CHAT_CENTER_PHONE_PORT: '0' })).toBe(0);
    expect(phonePort({ AI_CHAT_CENTER_PHONE_PORT: '8443' })).toBe(8443);
    expect(phonePort({ AI_CHAT_CENTER_PHONE_PORT: 'nope' })).toBe(7800);
  });
});
