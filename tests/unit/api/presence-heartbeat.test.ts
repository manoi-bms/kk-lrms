import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ auth: authMock }));
vi.mock('@/lib/presence', () => ({ recordOnlineUser: vi.fn(async () => ({ id: 'u1' })) }));
vi.mock('@/config/build', () => ({ BUILD_ID: 'abc1234' }));

import { POST } from '@/app/api/presence/heartbeat/route';

const beat = () =>
  POST(
    new NextRequest('http://localhost/api/presence/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ path: '/' }),
    }),
  );

describe('POST /api/presence/heartbeat', () => {
  beforeEach(() => authMock.mockResolvedValue({ user: { id: 'u1' } }));

  it('tells an open page which build the server runs', async () => {
    const res = await beat();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, build: 'abc1234' });
  });

  it('still answers 401 without a session', async () => {
    authMock.mockResolvedValue(null);
    expect((await beat()).status).toBe(401);
  });
});
