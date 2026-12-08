// TDD for P0-3: SSRF protection for hospital BMS tunnel URLs.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { assertSafeTunnelUrl, isBlockedIpAddress } from '@/lib/safe-tunnel-url';

const publicLookup = vi.fn(async () => [{ address: '203.0.113.10', family: 4 }]);

describe('isBlockedIpAddress', () => {
  it.each([
    '127.0.0.1',
    '127.255.255.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '240.0.0.1',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:10.0.0.5',
    '::ffff:192.168.0.1',
  ])('blocks private/loopback/link-local/metadata IP %s', (ip) => {
    expect(isBlockedIpAddress(ip)).toBe(true);
  });

  it.each(['203.0.113.10', '8.8.8.8', '172.15.255.255', '172.32.0.1', '2001:4860:4860::8888'])(
    'allows public routable IP %s',
    (ip) => {
      expect(isBlockedIpAddress(ip)).toBe(false);
    },
  );
});

describe('assertSafeTunnelUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    publicLookup.mockClear();
  });

  it('accepts valid HTTPS public BMS tunnel URLs', async () => {
    const res = await assertSafeTunnelUrl('https://10670.tunnel.hosxp.net/', {
      lookupFn: publicLookup,
    });
    expect(res).toEqual({ ok: true, url: 'https://10670.tunnel.hosxp.net' });
  });

  it.each([
    'not-a-url',
    'file:///etc/passwd',
    'ftp://10670.tunnel.hosxp.net',
    'https://user:pass@10670.tunnel.hosxp.net',
    'https://localhost:3000',
    'https://foo.localhost',
    'https://postgres.internal',
    'https://printer.local',
    'https://127.0.0.1:45011',
    'http://127.0.0.1:45011',
    'http://169.254.169.254/latest/meta-data/',
    'https://10.0.0.1/api/sql',
    'https://172.16.0.5/api/sql',
    'https://192.168.1.50/api/sql',
    'https://[::1]/api/sql',
    'https://[::ffff:127.0.0.1]/api/sql',
    'https://[::ffff:169.254.169.254]/api/sql',
  ])('rejects unsafe URL %s', async (raw) => {
    const res = await assertSafeTunnelUrl(raw, { lookupFn: publicLookup });
    expect(res.ok).toBe(false);
  });

  it('rejects plain http:// URLs in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const res = await assertSafeTunnelUrl('http://10670.tunnel.hosxp.net', {
      lookupFn: publicLookup,
    });
    expect(res.ok).toBe(false);
  });

  it('rejects hostnames whose DNS resolves to a private or loopback IP', async () => {
    const privateLookup = vi.fn(async () => [{ address: '169.254.169.254', family: 4 }]);
    const res = await assertSafeTunnelUrl('https://rebind.evil.example', {
      lookupFn: privateLookup,
    });
    expect(res.ok).toBe(false);
  });

  it('rejects hostnames with mixed public + private DNS records', async () => {
    const mixedLookup = vi.fn(async () => [
      { address: '203.0.113.10', family: 4 },
      { address: '10.0.0.2', family: 4 },
    ]);
    const res = await assertSafeTunnelUrl('https://dual.evil.example', {
      lookupFn: mixedLookup,
    });
    expect(res.ok).toBe(false);
  });
});
