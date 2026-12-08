/* @vitest-environment jsdom */
// Phase 1 Hook Reliability tests (P0-11 & P1-A1):
// - useOnboardHosxpSync never sends confirmReonboard: true and does not poll GET every 5s
// - useHosxpBrowserSync surfaces live browser-poll progress/errors instead of dead 0/0 server cycles
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOnboardHosxpSync } from '@/hooks/useOnboardHosxpSync';
import { useHosxpBrowserSync } from '@/hooks/useHosxpBrowserSync';

const mocks = vi.hoisted(() => ({
  bms: {} as Record<string, unknown>,
  session: { user: { authProvider: 'bms', accessMode: 'readwrite' } } as unknown,
  poll: {
    isReady: true,
    isRunning: false,
    lastRunAt: null as string | null,
    lastResult: null as { error?: string; pushedToServer: boolean } | null,
    lastError: null as string | null,
    cycleCount: 0,
    permanentlyBlocked: false,
  },
  runNow: vi.fn(async () => null),
}));

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: mocks.session }) }));
vi.mock('@/contexts/BmsSessionContext', () => ({ useBmsSession: () => mocks.bms }));
vi.mock('@/hooks/useBrowserPoll', () => ({
  useBrowserPoll: () => ({ state: mocks.poll, runNow: mocks.runNow }),
}));
vi.mock('@/hooks/useOnboardHosxpWebhook', () => ({
  useOnboardHosxpWebhook: () => ({ state: null }),
}));

describe('P0-11 & P1-A1: useOnboardHosxpSync cleanup', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    mocks.session = { user: { authProvider: 'bms', accessMode: 'readwrite' } };
    mocks.bms = {
      isReady: true,
      config: { apiUrl: 'https://hosp.example/api', bearerToken: 'JWT' },
      userInfo: { hospcode: '11004' },
      marketplaceToken: 'MT',
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = origFetch;
  });

  it('omits confirmReonboard from passive onboarding POST and does NOT poll GET every 5s', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined });
      return new Response(JSON.stringify({ started: true, hcode: '11004' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    renderHook(() => useOnboardHosxpSync());

    // Let POST + initial GET resolve
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const postCall = calls.find((c) => c.method === 'POST');
    expect(postCall).toBeDefined();
    expect(JSON.parse(postCall!.body ?? '{}').confirmReonboard).toBeUndefined();

    const getCountBefore = calls.filter((c) => c.method === 'GET').length;
    expect(getCountBefore).toBeLessThanOrEqual(1);

    // Advance 30 seconds — a 5-second interval would have fired 6 more GETs!
    await act(async () => {
      vi.advanceTimersByTime(30_000);
      await Promise.resolve();
    });

    const getCountAfter = calls.filter((c) => c.method === 'GET').length;
    expect(getCountAfter).toBe(getCountBefore);
  });
});

describe('P0-11: useHosxpBrowserSync overlays live useBrowserPoll state', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    mocks.session = { user: { authProvider: 'bms', accessMode: 'readwrite' } };
    mocks.bms = {
      isReady: true,
      config: { apiUrl: 'https://hosp.example/api', bearerToken: 'JWT' },
      userInfo: { hospcode: '11004' },
      marketplaceToken: 'MT',
    };
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ started: true, hcode: '11004', phase: 'scheduled', cycleCount: 0, successCount: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('surfaces QUERYING when browser poll is running, live cycle count on success, and ERROR on poll failure', async () => {
    mocks.poll = {
      isReady: true,
      isRunning: true,
      lastRunAt: null,
      lastResult: null,
      lastError: null,
      cycleCount: 0,
      permanentlyBlocked: false,
    };

    const { result, rerender } = renderHook(() => useHosxpBrowserSync());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.hosxpStatus).toBe('QUERYING');

    mocks.poll = {
      isReady: true,
      isRunning: false,
      lastRunAt: '2026-12-08T07:00:00.000Z',
      lastResult: { pushedToServer: true },
      lastError: null,
      cycleCount: 3,
      permanentlyBlocked: false,
    };
    rerender();
    expect(result.current.hosxpStatus).toBe('RUNNING');
    expect(result.current.hosxpSyncState?.cycleCount).toBe(3);
    expect(result.current.hosxpSyncState?.lastRunAt).toBe('2026-12-08T07:00:00.000Z');

    mocks.poll = {
      isReady: true,
      isRunning: false,
      lastRunAt: '2026-12-08T07:01:00.000Z',
      lastResult: { pushedToServer: false, error: 'gateway_timeout' },
      lastError: 'gateway_timeout',
      cycleCount: 4,
      permanentlyBlocked: false,
    };
    rerender();
    expect(result.current.hosxpStatus).toBe('ERROR');
    expect(result.current.hosxpDetail).toContain('gateway_timeout');
  });
});
