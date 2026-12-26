// Erasing a hospital's data must also keep it from coming back, for every
// hospital: some have never had a settings row to write that down in.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { DatabaseAdapter } from '@/db/adapter';
import { hashCid } from '@/lib/cid';
import { generateKey } from '@/lib/encryption';
import { UserRole } from '@/types/domain';
import { createTestDb } from '../../helpers/testDb';
import { testSessionUser } from '../../helpers/session';

process.env.ENCRYPTION_KEY ??= generateKey();
let db: DatabaseAdapter;
let user: Record<string, unknown> | null = null;
vi.mock('@/db/connection', () => ({ getDatabase: async () => db }));
vi.mock('@/lib/auth', () => ({ auth: async () => (user ? { user } : null) }));
vi.mock('@/lib/ensure-init', () => ({ ensureInit: async () => {} }));

import { DELETE } from '@/app/api/admin/hospitals/[hcode]/data/route';
import { POST as postVerdict } from '@/app/api/sync/browser-authenticity/route';
import { POST as postHistory } from '@/app/api/sync/health-history/route';
import { POST as clearPurge } from '@/app/api/admin/hospitals/[hcode]/clear-purge/route';
import { POST as postWebhook } from '@/app/api/webhooks/patient-data/route';
import { createApiKey } from '@/services/webhook';

const HCODE = '99911';
const CID = '1100500090006';
const hospitalId = randomUUID();
const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost${url}`, { method: 'POST', body: JSON.stringify(body) });
const pushHistory = () =>
  postHistory(
    post('/api/sync/health-history', {
      women: [{ cid: CID, visits: [], allergies: [], allergyNote: null, person: { firstName: 'ทดสอบ', bornOn: '1994-02-01' } }],
      complete: true,
      read: { diagnoses: true, allergies: true, spo2: true },
    }),
  );
const erase = () =>
  DELETE(
    new NextRequest(`http://localhost/api/admin/hospitals/${HCODE}/data`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmHcode: HCODE }),
    }),
    { params: Promise.resolve({ hcode: HCODE }) },
  );
const profiles = () => db.query('SELECT id FROM cached_health_profiles');
const config = () =>
  db.query<Record<string, unknown>>(
    'SELECT last_authenticity_status AS status, data_purged_at IS NOT NULL AS purged FROM hospital_bms_config',
  );

beforeEach(async () => {
  db = await createTestDb();
  const now = new Date().toISOString();
  const other = randomUUID();
  await db.execute(
    `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
     VALUES (?, ?, 'รพ.ทดสอบ', 'F1', true, 'ONLINE', ?, ?), (?, '99912', 'รพ.อื่น', 'F1', true, 'ONLINE', ?, ?)`,
    [hospitalId, HCODE, now, now, other, now, now],
  );
  // Another hospital follows her, so what this one knows about her is welcome.
  await db.execute(
    `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para,
       care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
     VALUES (?, ?, ?, 'HN1', 'enc', 'enc', ?, 28, 1, 0, 'PREGNANCY', 'LOW', 0, ?, ?, ?, ?, ?)`,
    [randomUUID(), other, other, hashCid(CID), now, now, now, now, now],
  );
  user = testSessionUser({ hospitalCode: HCODE, role: UserRole.ADMIN });
});

describe('a hospital without a settings row', () => {
  it('takes history like any other', async () => {
    expect((await pushHistory()).status).toBe(200);
    expect(await config()).toEqual([]);
    expect(await profiles()).toHaveLength(1);
  });

  it('stays erased after an admin erased it', async () => {
    await pushHistory();
    expect((await erase()).status).toBe(200);
    expect(await config()).toEqual([{ status: 'purged_pending_reonboard', purged: true }]);
    expect(await profiles()).toHaveLength(0);
    expect((await pushHistory()).status).toBe(409);
  });

  it('is marked and purged once when its names do not round-trip', async () => {
    const verdict = () =>
      postVerdict(post('/api/sync/browser-authenticity', { status: 'name_unstable', reason: 'x' }));
    expect((await (await verdict()).json()).purged).toMatchObject({ journeys: 0 });
    expect(await config()).toEqual([{ status: 'name_unstable', purged: false }]);
    expect((await (await verdict()).json()).purged).toBeNull();
    expect((await pushHistory()).status).toBe(409);
  });
});

it('keeps the settings of a hospital that has them', async () => {
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO hospital_bms_config (id, hospital_id, tunnel_url, session_jwt, database_type, created_at, updated_at)
     VALUES (?, ?, 'https://example.test', 'jwt', 'MySQL', ?, ?)`,
    [randomUUID(), hospitalId, now, now],
  );
  await erase();
  expect(
    await db.query('SELECT tunnel_url, session_jwt, database_type FROM hospital_bms_config'),
  ).toEqual([{ tunnel_url: 'https://example.test', session_jwt: null, database_type: 'MySQL' }]);
});

describe("a hospital's own server, which signs in with a key an erase leaves alone", () => {
  let key: string;
  beforeEach(async () => {
    key = (await createApiKey(db, hospitalId, 'server')).rawKey;
  });
  const admitted = {
    an: 'AN1',
    hn: 'HN1',
    cid: CID,
    name: 'ทดสอบ',
    age: 28,
    admit_date: new Date().toISOString(),
    labor_status: 'ACTIVE',
  };
  const send = (body: object = { hospitalCode: HCODE, patients: [admitted] }) =>
    postWebhook(
      new NextRequest('http://localhost/api/webhooks/patient-data', {
        method: 'POST',
        headers: { authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      }),
    );
  const patients = () => db.query('SELECT an FROM cached_patients');

  it('cannot bring erased women back', async () => {
    expect((await send()).status).toBe(200);
    expect(await patients()).toHaveLength(1);
    await erase();

    const refused = await send();

    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: 'HOSPITAL_DATA_PURGED' });
    expect(await patients()).toHaveLength(0);
  });

  it.each(['anc_data', 'partograph', 'referral', 'referral_update'])('refuses %s too', async (type) => {
    await erase();
    expect((await send({ type, hospitalCode: HCODE })).status).toBe(409);
  });

  it('may send again once an admin clears the mark', async () => {
    await erase();
    const cleared = await clearPurge(
      post(`/api/admin/hospitals/${HCODE}/clear-purge`, { confirmHcode: HCODE }),
      { params: Promise.resolve({ hcode: HCODE }) },
    );
    expect(cleared.status).toBe(200);
    expect((await send()).status).toBe(200);
    expect(await patients()).toHaveLength(1);
  });
});
