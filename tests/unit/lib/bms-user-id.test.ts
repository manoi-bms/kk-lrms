// A user id is visible to other signed-in users, so it must never be a BMS
// session id, which is enough to act as that person in HOSxP.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import type { Session } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import { authConfig } from '@/lib/auth.config';
import { deriveBmsUserId } from '@/lib/bms-user-id';

const RAW_SESSION_ID = '00000000-AAAA-4BBB-8CCC-000000000001';
const SECRET = 'a'.repeat(64);
const nurse = { userCid: '0000000000001', hospitalCode: '99901', name: 'Test Nurse' };
const bms = { ...nurse, authProvider: 'bms' as const };

async function userIdFor(token: Partial<JWT>): Promise<string | undefined> {
  const callback = authConfig.callbacks!.session! as unknown as (args: {
    session: Session;
    token: Partial<JWT>;
  }) => Promise<Session>;
  const session = { user: {}, expires: '' } as unknown as Session;
  return (await callback({ session, token })).user.id;
}

beforeEach(() => vi.stubEnv('ENCRYPTION_KEY', SECRET));
afterEach(() => vi.unstubAllEnvs());

describe('deriveBmsUserId', () => {
  it('keeps the ids already given out, so audit history still lines up', async () => {
    const digest = createHmac('sha256', SECRET).update(`bms-user:${nurse.userCid}`).digest('hex');
    expect(await deriveBmsUserId(nurse)).toBe(`bms:${digest.slice(0, 24)}`);
  });

  it('falls back to hospital and name, then to a one-off id', async () => {
    const byName = { hospitalCode: '99901', name: 'Test Nurse' };
    expect(await deriveBmsUserId(byName)).toBe(await deriveBmsUserId(byName));
    expect(await deriveBmsUserId({})).not.toBe(await deriveBmsUserId({}));
  });
});

describe('session callback', () => {
  it('replaces a raw BMS session id left over from an older sign-in', async () => {
    expect(await userIdFor({ sub: RAW_SESSION_ID, ...bms })).toBe(await deriveBmsUserId(nurse));
  });

  it('leaves ids that are already safe alone', async () => {
    const derived = await deriveBmsUserId(nurse);
    expect(await userIdFor({ sub: derived, ...bms })).toBe(derived);
    const provider = { ...nurse, authProvider: 'provider-id' as const };
    expect(await userIdFor({ sub: 'provider-1', ...provider })).toBe('provider-1');
  });
});
