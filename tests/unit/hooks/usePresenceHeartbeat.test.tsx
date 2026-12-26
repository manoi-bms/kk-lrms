import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePresenceHeartbeat } from '@/hooks/usePresenceHeartbeat';

const answer = (body: unknown, ok = true) => ({ ok, json: async () => body });
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const comeBack = () => act(async () => void window.dispatchEvent(new Event('focus')));

describe('usePresenceHeartbeat', () => {
  it('learns which build the server runs, and hears of a new one on coming back to the page', async () => {
    fetchMock.mockResolvedValue(answer({ ok: true, build: 'aaa1111' }));
    const { result } = renderHook(() => usePresenceHeartbeat('/', 'u1'));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe('aaa1111'));

    fetchMock.mockResolvedValue(answer({ ok: true, build: 'bbb2222' }));
    await comeBack();
    expect(result.current).toBe('bbb2222');
  });

  it('keeps what it knew when the server fails, is away, or answers without a build', async () => {
    fetchMock.mockResolvedValue(answer({ ok: true, build: 'aaa1111' }));
    const { result } = renderHook(() => usePresenceHeartbeat('/', 'u1'));
    await waitFor(() => expect(result.current).toBe('aaa1111'));

    fetchMock.mockResolvedValue(answer({ error: 'x', build: 'zzz' }, false));
    await comeBack();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await comeBack();
    fetchMock.mockResolvedValue(answer({ ok: true }));
    await comeBack();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(result.current).toBe('aaa1111');
  });

  it('asks nothing before someone is signed in', () => {
    renderHook(() => usePresenceHeartbeat('/', undefined));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
