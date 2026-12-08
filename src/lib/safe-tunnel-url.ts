// Shared SSRF guard for hospital BMS tunnel URLs (P0-3).
// Rejects non-HTTP(S) schemes, plain HTTP in production, embedded credentials,
// loopback/private/link-local/CGNAT/metadata IP literals, local hostnames, and
// DNS records resolving to any blocked IP range.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export type TunnelDnsLookup = (
  hostname: string,
  options: { all: true },
) => Promise<Array<{ address: string; family: number }>>;

export type SafeTunnelUrlResult = { ok: true; url: string } | { ok: false; reason: string };

const BLOCKED_HOSTNAMES = new Set(['localhost', 'metadata.google.internal', 'metadata']);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa'];

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 ("this network")
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 (IETF protocol)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a >= 224) return true; // multicast & reserved (224.0.0.0/4, 240.0.0.0/4)
  return false;
}

function isBlockedIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split('%')[0];
  if (ip === '::' || ip === '::1') return true;

  // IPv4-mapped IPv6 addresses, e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  const mappedDotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mappedDotted) {
    return isBlockedIpv4(mappedDotted[1]);
  }
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isBlockedIpv4(ipv4);
  }

  // Extract leading 16-bit group (handles compressed prefixes like fc00::1, fe80::1, ff02::1)
  const firstGroupHex = ip.split(':')[0];
  if (!firstGroupHex) {
    // Leading '::' other than :: and ::1 (e.g., ::127.0.0.1 IPv4-compatible)
    const rest = ip.slice(2);
    if (isIP(rest) === 4) return isBlockedIpv4(rest);
    return true;
  }
  const firstGroup = parseInt(firstGroupHex, 16);
  if (Number.isNaN(firstGroup)) return true;

  // fc00::/7 (Unique Local Address: fc00..fdff)
  if ((firstGroup & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-Local: fe80..febf)
  if ((firstGroup & 0xffc0) === 0xfe80) return true;
  // ff00::/8 (Multicast)
  if ((firstGroup & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  const family = isIP(ip);
  if (family === 4) return isBlockedIpv4(ip);
  if (family === 6) return isBlockedIpv6(ip);
  return true;
}

export async function assertSafeTunnelUrl(
  rawUrl: string,
  options?: { lookupFn?: TunnelDnsLookup },
): Promise<SafeTunnelUrlResult> {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, reason: 'URL is required' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Invalid URL format' };
  }

  const isProd = process.env.NODE_ENV === 'production';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && !isProd)) {
    return {
      ok: false,
      reason: isProd ? 'Only https:// tunnel URLs are allowed in production' : 'Unsupported URL scheme',
    };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded credentials are not allowed in tunnel URLs' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return { ok: false, reason: 'Tunnel URL must include a hostname' };
  }

  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    return { ok: false, reason: 'Local or internal hostnames are not allowed' };
  }

  if (isIP(host) !== 0) {
    if (isBlockedIpAddress(host)) {
      return { ok: false, reason: 'Private, loopback, or link-local IP addresses are not allowed' };
    }
    return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
  }

  // DNS resolution check: always run when a lookupFn is supplied or outside unit tests.
  // In NODE_ENV=test without an explicit lookupFn, skip live external DNS so offline
  // tests using fictional tunnel hostnames do not hit the network.
  if (options?.lookupFn || process.env.NODE_ENV !== 'test') {
    const resolveFn: TunnelDnsLookup = options?.lookupFn ?? (lookup as TunnelDnsLookup);
    try {
      const records = await resolveFn(host, { all: true });
      if (!records || records.length === 0) {
        return { ok: false, reason: 'Tunnel hostname did not resolve' };
      }
      for (const rec of records) {
        if (isBlockedIpAddress(rec.address)) {
          return {
            ok: false,
            reason: 'Tunnel hostname resolves to a private, loopback, or link-local IP address',
          };
        }
      }
    } catch {
      return { ok: false, reason: 'Failed to resolve tunnel hostname' };
    }
  }

  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}
