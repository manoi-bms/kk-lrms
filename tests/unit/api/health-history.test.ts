// Earlier visits come in from a hospital's browser and go out to any signed-in
// hospital that is asked about the woman.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import type { DatabaseAdapter } from '@/db/adapter';
import { generateKey } from '@/lib/encryption';
import { logger } from '@/lib/logger';
import type { SseManager } from '@/lib/sse';
import { removeUnfollowedHistory } from '@/services/sync/health-history';
import { processAncWebhook, type WebhookAncPayload } from '@/services/webhook';
import { createTestDb } from '../../helpers/testDb';
import { testSessionUser } from '../../helpers/session';

process.env.ENCRYPTION_KEY ??= generateKey();
let db: DatabaseAdapter;
let user: Record<string, unknown> | null = null;
vi.mock('@/db/connection', () => ({ getDatabase: async () => db }));
vi.mock('@/lib/auth', () => ({ auth: async () => (user ? { user } : null) }));
vi.mock('@/lib/ensure-init', () => ({ ensureInit: async () => {} }));

import { GET } from '@/app/api/journeys/[journeyId]/history/route';
import { POST as postVerdict } from '@/app/api/sync/browser-authenticity/route';
import { POST } from '@/app/api/sync/health-history/route';

const CID = '1100500090006';
const HOME = { id: uuidv4(), hcode: '99911' };
const OTHER = { id: uuidv4(), hcode: '99912' };
let journeyId: string;

const section = (over: object = {}) => ({
  women: [
    {
      cid: CID,
      visits: [
        {
          visitNo: '1', an: null, kind: 'opd', visitedAt: new Date(Date.now() - 86_400_000).toISOString(),
          dischargedOn: null, sbp: 150, dbp: 95, pulse: 88, respiratoryRate: 18, temperature: 36.8,
          spo2: 98, weightKg: 60, diagnoses: [{ code: 'I10', name: 'Hypertension' }],
        },
      ],
      allergies: [{ agent: 'Penicillin', symptom: 'ผื่น' }],
      allergyNote: null,
      person: { firstName: 'ทดสอบ', bornOn: '1994-02-01' },
    },
  ],
  complete: true,
  read: { diagnoses: true, allergies: true, spo2: true },
  ...over,
});
const send = (body: unknown) =>
  POST(new NextRequest('http://localhost/api/sync/health-history', { method: 'POST', body: JSON.stringify(body) }));
const read = (id = journeyId, query = '') =>
  GET(new NextRequest(`http://localhost/api/journeys/${id}/history${query}`), { params: Promise.resolve({ journeyId: id }) });
const signIn = (hcode: string, extra: object = {}) => {
  user = { ...testSessionUser({ hospitalCode: hcode }), ...extra };
};
const visits = () => db.query('SELECT id FROM cached_health_visits', []);

beforeEach(async () => {
  db = await createTestDb();
  user = null;
  const now = new Date().toISOString();
  for (const h of [HOME, OTHER])
    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES (?, ?, ?, 'F1', true, 'ONLINE', ?, ?)`,
      [h.id, h.hcode, `รพ.${h.hcode}`, now, now],
    );
  await processAncWebhook(
    db,
    HOME.id,
    { type: 'anc_data', hospitalCode: HOME.hcode, patients: [
      { hn: 'HN1', name: 'นาง ทดสอบ', cid: CID, birthday: '1994-02-01', pregNo: 1 },
    ] } as WebhookAncPayload,
    { broadcast() {} } as unknown as SseManager,
  );
  journeyId = (await db.query<{ id: string }>('SELECT id FROM maternal_journeys', []))[0].id;
});

describe('POST /api/sync/health-history', () => {
  it('stores what the signed-in hospital sends', async () => {
    signIn(HOME.hcode);
    const res = await send(section());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ written: 1, removed: 0, unknown: 0 });
    expect(await visits()).toHaveLength(1);
  });

  it.each([
    ['nobody is signed in', () => (user = null), 401],
    ['the session may only read', () => signIn(HOME.hcode, { accessMode: 'readonly' }), 403],
    ['the hospital is not registered', () => signIn('00000'), 403],
  ])('refuses when %s', async (_, arrange, status) => {
    arrange();
    expect((await send(section())).status).toBe(status);
    expect(await visits()).toHaveLength(0);
  });

  it('refuses a hospital whose data an admin has erased, until it is set up again', async () => {
    signIn(HOME.hcode);
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO hospital_bms_config (id, hospital_id, tunnel_url, data_purged_at, created_at, updated_at)
       VALUES (?, ?, 'https://example.test', ?, ?, ?)`,
      [uuidv4(), HOME.id, now, now, now],
    );
    // Not 403: that would stop her tab for good, also after the hospital is set up again.
    expect((await send(section())).status).toBe(409);
    expect(await visits()).toHaveLength(0);
  });

  it('takes nothing while the hospital data is judged unreliable, then goes on', async () => {
    signIn(HOME.hcode);
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO hospital_bms_config (id, hospital_id, tunnel_url, last_authenticity_status, created_at, updated_at)
       VALUES (?, ?, 'https://example.test', 'name_unstable', ?, ?)`,
      [uuidv4(), HOME.id, now, now],
    );
    expect((await send(section())).status).toBe(409);
    expect(await visits()).toHaveLength(0);
    await db.execute("UPDATE hospital_bms_config SET last_authenticity_status = 'authentic'", []);
    expect((await send(section())).status).toBe(200);
    expect(await visits()).toHaveLength(1);
  });

  // A history run can outlast the sync that started it, so a purge can fall
  // between its check and its write. Both take the same lock first.
  it('takes the lock that a purge takes, before it checks anything', async () => {
    const seen: string[] = [];
    const transaction = db.transaction.bind(db);
    vi.spyOn(db, 'transaction').mockImplementation((work) =>
      transaction((tx) => {
        const query = tx.query.bind(tx);
        tx.query = ((sql: string, params?: unknown[]) => {
          seen.push(sql);
          return query(sql, params);
        }) as typeof tx.query;
        return work(tx);
      }),
    );
    signIn(HOME.hcode);
    await send(section());
    await postVerdict(
      new NextRequest('http://localhost/api/sync/browser-authenticity', {
        method: 'POST',
        body: JSON.stringify({ status: 'name_unstable' }),
      }),
    );
    const locks = seen.filter((sql) => /advisory/.test(sql));
    expect(seen[0]).toMatch(/pg_advisory_xact_lock_shared/);
    expect(locks[1]).toMatch(/pg_advisory_xact_lock\(/);
    vi.restoreAllMocks();
  });

  it('refuses what is not a history', async () => {
    signIn(HOME.hcode);
    expect((await send({ nothing: true })).status).toBe(400);
    expect((await send(null)).status).toBe(400);
  });

  it('never writes identifiers or findings to the log', async () => {
    const lines: unknown[] = [];
    for (const level of ['info', 'warn', 'error'] as const)
      vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => void lines.push(args));
    signIn(HOME.hcode);
    await send(section());
    expect(JSON.stringify(lines)).not.toMatch(/1100500090006|Hypertension|Penicillin/);
    vi.restoreAllMocks();
  });
});

describe('GET /api/journeys/[journeyId]/history', () => {
  beforeEach(async () => {
    signIn(HOME.hcode);
    await send(section());
  });

  it('gives a doctor at another hospital the whole history, and records that they looked', async () => {
    signIn(OTHER.hcode);
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const body = await res.json();
    expect(body.entries[0]).toMatchObject({ sbp: 150, spo2: 98, diagnoses: ['Hypertension'] });
    expect(body.allergies.items[0].agent).toBe('Penicillin');
    const audit = await db.query<{ action: string; resource_id: string }>(
      'SELECT action, resource_id FROM audit_logs', []);
    expect(audit).toEqual([{ action: 'VIEW_HEALTH_HISTORY', resource_id: journeyId }]);
  });

  it('refuses a visitor who is not signed in, or who belongs to no hospital', async () => {
    user = null;
    expect((await read()).status).toBe(401);
    signIn('', { hospitalCode: undefined });
    expect((await read()).status).toBe(403);
    expect(await db.query('SELECT id FROM audit_logs', [])).toHaveLength(0);
  });

  it('says so when there is no such pregnancy', async () => {
    expect((await read(uuidv4())).status).toBe(404);
    expect((await read('not-an-id')).status).toBe(404);
  });

  it('gives nothing for an admission that is not hers, rather than the history of the pregnancy', async () => {
    expect((await read(journeyId, `?admission=${uuidv4()}`)).status).toBe(404);
    expect((await read(journeyId, '?admission=x')).status).toBe(404);
    expect((await read(journeyId, '?admission=')).status).toBe(404);
  });
});

it('forgets the history of women nobody follows any more', async () => {
  signIn(HOME.hcode);
  await send(section());
  await removeUnfollowedHistory(db);
  expect(await visits()).toHaveLength(1);
  await db.execute('UPDATE maternal_journeys SET cid_hash = ?', ['somebody-else']);
  await removeUnfollowedHistory(db);
  expect(await visits()).toHaveLength(0);
  expect(await db.query('SELECT id FROM cached_health_profiles', [])).toHaveLength(0);
});
