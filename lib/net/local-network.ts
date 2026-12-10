import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';

/**
 * Whether a client address belongs to this computer or its local network:
 * loopback, private/link-local ranges, or the same subnet as one of this
 * machine's own network interfaces (which covers home IPv6 addresses handed
 * out from the router's public prefix).
 */

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function ipv6ToBigInt(ip: string): bigint {
  let addr = ip.split('%')[0].toLowerCase();
  // Embedded IPv4 tail (e.g. ::ffff:192.168.1.5) → two hex groups.
  const v4 = addr.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    addr = addr.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = addr.split('::');
  const headParts = head ? head.split(':') : [];
  const tailParts = tail !== undefined && tail !== '' ? tail.split(':') : [];
  const missing = 8 - headParts.length - tailParts.length;
  const parts = [...headParts, ...Array(Math.max(0, missing)).fill('0'), ...tailParts];
  return parts.reduce(
    (acc, part) => (acc << BigInt(16)) + BigInt(parseInt(part || '0', 16)),
    BigInt(0),
  );
}

function inV4(ip: string, base: string, bits: number): boolean {
  if (bits === 0) return true;
  const mask = (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

function inV6(ip: string, base: string, bits: number): boolean {
  const shift = BigInt(128 - bits);
  return ipv6ToBigInt(ip) >> shift === ipv6ToBigInt(base) >> shift;
}

const PRIVATE_V4: [string, number][] = [
  ['127.0.0.0', 8],
  ['10.0.0.0', 8],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['169.254.0.0', 16],
];
const PRIVATE_V6: [string, number][] = [
  ['::1', 128],
  ['fe80::', 10], // link-local
  ['fc00::', 7], // unique local
];

function cidrBits(netmask: string, family: 4 | 6): number {
  if (family === 4) {
    return ipv4ToInt(netmask).toString(2).replace(/0+$/, '').length;
  }
  return ipv6ToBigInt(netmask).toString(2).replace(/0+$/, '').length;
}

/** This machine's own subnets, refreshed at most once a minute (addresses can change). */
let cached: { at: number; v4: [string, number][]; v6: [string, number][] } | null = null;
function ownSubnets() {
  if (cached && Date.now() - cached.at < 60_000) return cached;
  const v4: [string, number][] = [];
  const v6: [string, number][] = [];
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4') v4.push([a.address, cidrBits(a.netmask, 4)]);
      else v6.push([a.address, cidrBits(a.netmask, 6)]);
    }
  }
  cached = { at: Date.now(), v4, v6 };
  return cached;
}

export function isLocalNetworkAddress(address: string | null | undefined): boolean {
  if (!address) return false;
  let ip = address.trim().replace(/^\[|\]$/g, '');
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) ip = mapped[1];

  const family = isIP(ip.split('%')[0]);
  if (family === 4) {
    return (
      PRIVATE_V4.some(([base, bits]) => inV4(ip, base, bits)) ||
      ownSubnets().v4.some(([base, bits]) => inV4(ip, base, bits))
    );
  }
  if (family === 6) {
    return (
      PRIVATE_V6.some(([base, bits]) => inV6(ip, base, bits)) ||
      ownSubnets().v6.some(([base, bits]) => bits > 0 && inV6(ip, base, bits))
    );
  }
  return false;
}
