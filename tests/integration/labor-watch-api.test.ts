// The watch on one woman's page, on a hospital's list and on the ward board,
// through the real handlers.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'crypto';
import { SeedOrchestrator } from '@/db/seeds/index';
import type { DatabaseAdapter } from '@/db/adapter';
import type { MaternalWatch } from '@/services/maternal-watch';
import type { ConsoleLaborPatient } from '@/types/hospital-console';
import { testSessionUser } from '../helpers/session';
import { createTestDb } from '../helpers/testDb';

const HCODE = '10670';
let db: DatabaseAdapter;

const { session } = vi.hoisted(() => ({ session: { signedIn: true } }));
vi.mock('@/db/connection', () => ({ getDatabase: async () => db }));
vi.mock('@/lib/ensure-init', () => ({ ensureInit: async () => undefined }));
vi.mock('@/lib/auth', () => ({
  auth: async () =>
    session.signedIn ? { user: testSessionUser({ hospitalCode: '10670' }) } : null,
}));

import { GET as getPatient } from '@/app/api/patients/[an]/route';
import { GET as getHospitalPatients } from '@/app/api/hospitals/[hcode]/patients/route';
import { GET as getLaborWatch } from '@/app/api/hospitals/[hcode]/labor-watch/route';

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const request = (path = '') => {
  const url = new URL(`http://test/${path}`);
  return Object.assign(new Request(url), { nextUrl: url }) as never;
};

async function woman(an: string, over: Record<string, unknown> = {}) {
  const [{ id: hospitalId }] = await db.query<{ id: string }>(
    'SELECT id FROM hospitals WHERE hcode = ?',
    [HCODE],
  );
  const row: Record<string, unknown> = {
    id: randomUUID(),
    hospital_id: hospitalId,
    hn: `HN-${an}`,
    an,
    name: 'enc',
    age: 28,
    ga_weeks: 39,
    admit_date: ago(120),
    labor_status: 'ACTIVE',
    synced_at: ago(1),
    created_at: ago(120),
    updated_at: ago(1),
    ...over,
  };
  await db.execute(
    `INSERT INTO cached_patients (${Object.keys(row).join(', ')})
     VALUES (${Object.keys(row)
       .map(() => '?')
       .join(', ')})`,
    Object.values(row),
  );
  return row.id as string;
}

beforeEach(async () => {
  session.signedIn = true;
  db = await createTestDb();
  await new SeedOrchestrator().run(db);
  const id = await woman('AN-SHOCK', { para: 6 });
  await db.execute(
    `INSERT INTO cached_vital_signs
       (id, patient_id, measured_at, maternal_hr, sbp, dbp, synced_at, created_at)
     VALUES (?, ?, ?, 126, 84, 50, ?, ?)`,
    [randomUUID(), id, ago(20), ago(1), ago(1)],
  );
  await woman('AN-NONE');
});

describe('the maternal watch over the API', () => {
  it('comes with one woman’s page', async () => {
    const res = await getPatient(request(), {
      params: Promise.resolve({ an: `${HCODE}-AN-SHOCK` }),
    });
    const { watch } = (await res.json()) as { watch: MaternalWatch };
    expect(watch.shock).toMatchObject({ level: 'danger', value: 1.5 });
    expect(watch.pph.reasons).toHaveLength(1);
  });

  it('comes with every woman on the hospital list', async () => {
    const res = await getHospitalPatients(request(), { params: Promise.resolve({ hcode: HCODE }) });
    const { patients } = (await res.json()) as {
      patients: Array<{ an: string; watch: MaternalWatch }>;
    };
    const byAn = Object.fromEntries(patients.map((p) => [p.an, p.watch.shock.level]));
    expect(byAn).toEqual({ 'AN-SHOCK': 'danger', 'AN-NONE': 'unknown' });
  });

  it('brings her newest readings to the hospital list, each with its time', async () => {
    const res = await getHospitalPatients(request(), { params: Promise.resolve({ hcode: HCODE }) });
    const { patients } = (await res.json()) as { patients: ConsoleLaborPatient[] };
    const latest = Object.fromEntries(patients.map((p) => [p.an, p.latest]));
    expect(latest['AN-SHOCK']).toMatchObject({
      bp: { value: { sbp: 84, dbp: 50 }, at: expect.stringMatching(/Z$/) },
      maternalHr: { value: 126 },
      cervixCm: null,
    });
    expect(latest['AN-NONE']).toEqual({
      bp: null,
      maternalHr: null,
      fetalHr: null,
      cervixCm: null,
    });
  });

  it('gives the ward board risk by AN and nothing that names her', async () => {
    const res = await getLaborWatch(request(), { params: Promise.resolve({ hcode: HCODE }) });
    const { women } = (await res.json()) as { women: Array<Record<string, unknown>> };
    expect(women.map((w) => w.an).sort()).toEqual(['AN-NONE', 'AN-SHOCK']);
    expect(Object.keys(women[0]).sort()).toEqual(['an', 'pih', 'pph']);
  });

  it('needs a login', async () => {
    session.signedIn = false;
    const res = await getLaborWatch(request(), { params: Promise.resolve({ hcode: HCODE }) });
    expect(res.status).toBe(401);
  });
});
