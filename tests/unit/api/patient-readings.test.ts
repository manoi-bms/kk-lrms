// The vitals and contractions routes, and the push that fills them, run through
// the real handlers.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'crypto';
import { SeedOrchestrator } from '@/db/seeds/index';
import type { DatabaseAdapter } from '@/db/adapter';
import { getLatestSyncRun } from '@/services/sync/progress-store';
import type { ContractionsResponse, VitalSignsResponse } from '@/types/api';
import { testSessionUser } from '../../helpers/session';
import { createTestDb } from '../../helpers/testDb';

const HCODE = '10670';
let db: DatabaseAdapter;
let hospitalId: string;
let patientId: string;

vi.mock('@/db/connection', () => ({ getDatabase: async () => db }));
vi.mock('@/lib/ensure-init', () => ({ ensureInit: async () => undefined }));
vi.mock('@/lib/auth', () => ({
  auth: async () => ({ user: testSessionUser({ hospitalCode: HCODE }) }),
}));

import { GET as getContractions } from '@/app/api/patients/[an]/contractions/route';
import { GET as getVitals } from '@/app/api/patients/[an]/vitals/route';
import { POST } from '@/app/api/sync/browser-push/route';

const NOW = '2026-12-24T08:00:00.000Z';

async function read<T>(route: typeof getVitals, an = 'AN-1'): Promise<{ status: number; body: T }> {
  const res = await route(new Request('http://test/') as never, {
    params: Promise.resolve({ an: `${HCODE}-${an}` }),
  });
  return { status: res.status, body: (await res.json()) as T };
}

async function push(vitals: unknown) {
  const res = await POST(
    new Request('http://test/api/sync/browser-push', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vitals }),
    }) as never,
  );
  const step = (await getLatestSyncRun(hospitalId))?.steps.findLast(
    (s) => s.name === 'persist_vitals',
  );
  return { status: res.status, body: await res.json(), step };
}

const bp = (at: string, over: Record<string, unknown> = {}) => ({
  an: 'AN-1',
  source: 'nurse_note',
  measuredAt: at,
  pulse: 90,
  sbp: 120,
  dbp: 80,
  respiratoryRate: 18,
  temperature: 37,
  spo2: 98,
  bloodLossMl: null,
  ...over,
});

const observe = (at: string, over: Record<string, unknown>) => {
  const row = {
    id: randomUUID(),
    patient_id: patientId,
    hospital_id: hospitalId,
    source_system: 'webhook',
    source_pk: randomUUID(),
    observe_datetime: at,
    synced_at: NOW,
    created_at: NOW,
    updated_at: NOW,
    ...over,
  };
  return db.execute(
    `INSERT INTO cached_partograph_observations (${Object.keys(row).join(', ')})
     VALUES (${Object.keys(row)
       .map(() => '?')
       .join(', ')})`,
    Object.values(row),
  );
};

beforeEach(async () => {
  db = await createTestDb();
  await new SeedOrchestrator().run(db);
  hospitalId = (
    await db.query<{ id: string }>('SELECT id FROM hospitals WHERE hcode = ?', [HCODE])
  )[0].id;
  patientId = randomUUID();
  await db.execute(
    `INSERT INTO cached_patients
       (id, hospital_id, hn, an, name, age, admit_date, labor_status, bp_systolic_admit,
        bp_diastolic_admit, synced_at, created_at, updated_at)
     VALUES (?, ?, 'HN-1', 'AN-1', 'enc', 28, ?, 'ACTIVE', 118, 76, ?, ?, ?)`,
    [patientId, hospitalId, NOW, NOW, NOW, NOW],
  );
});

describe('vital signs from a browser push', () => {
  it('stores them, logs the step, and shows them next to partograph readings', async () => {
    const r = await push({
      ans: ['AN-1'],
      complete: true,
      readings: [bp('2026-12-24T14:00:00+07:00')],
    });
    expect(r.status).toBe(200);
    expect(r.body.vitals).toEqual({ written: 1, removed: 0, unknownAn: 0 });
    expect(r.step).toMatchObject({ status: 'success', counts: { readings: 1, written: 1 } });

    await observe('2026-12-24T06:00:00Z', { fetal_heart_rate: 140, pulse: 88 });
    const { body } = await read<VitalSignsResponse>(getVitals);
    expect(body.vitals.map((v) => [v.measuredAt, v.maternalHr, v.fetalHr, v.sbp, v.spo2])).toEqual([
      ['2026-12-24T06:00:00.000Z', 88, '140', null, null],
      ['2026-12-24T07:00:00.000Z', 90, null, 120, 98],
    ]);
  });

  it('warns about a malformed section and still answers', async () => {
    const r = await push({ readings: 'x' });
    expect(r.status).toBe(200);
    expect(r.step?.status).toBe('warning');
    expect(r.body.vitals).toBeUndefined();
  });

  it('says nothing about vitals when an older page sends none', async () => {
    expect((await push(undefined)).step).toBeUndefined();
  });
});

describe('contractions', () => {
  it('shows what the partograph recorded, and invents none from vital signs', async () => {
    await push({
      ans: ['AN-1'],
      complete: true,
      readings: [bp('2026-12-24T14:00:00+07:00'), bp('2026-12-24T14:15:00+07:00')],
    });
    expect((await read<ContractionsResponse>(getContractions)).body.contractions).toEqual([]);

    await observe('2026-12-24T06:00:00Z', {
      contraction_per_10min: 3,
      contraction_duration_sec: 45,
      contraction_strength: 'strong',
    });
    await observe('2026-12-24T07:00:00Z', { contraction_per_10min: 4 });
    await observe('2026-12-24T07:30:00Z', { pulse: 90 });
    expect((await read<ContractionsResponse>(getContractions)).body.contractions).toEqual([
      {
        measuredAt: '2026-12-24T06:00:00.000Z',
        per10Min: 3,
        durationSec: 45,
        intensity: 'STRONG',
      },
      { measuredAt: '2026-12-24T07:00:00.000Z', per10Min: 4, durationSec: null, intensity: null },
    ]);
  });

  it('answers 404 for an unknown admission', async () => {
    expect((await read(getContractions, 'AN-9')).status).toBe(404);
    expect((await read(getVitals, 'AN-9')).status).toBe(404);
  });
});
