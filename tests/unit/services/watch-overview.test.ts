import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'crypto';
import type { DatabaseAdapter } from '@/db/adapter';
import { ANC_CLASSIFYING_CANON } from '@/config/anc-classifying-canon';
import {
  getWatchOverview,
  loadAncWatch,
  loadLaborWatch,
  tryJourneyWatch,
} from '@/services/watch-overview';
import { getHighRiskPatients } from '@/services/dashboard';
import { listJourneys } from '@/services/journey-list';
import { createTestDb } from '../../helpers/testDb';

const NOW = new Date('2026-12-24T09:00:00Z');
const HOSPITAL = '11111111-1111-4111-8111-111111111111';
const CLOSED = '22222222-2222-4222-8222-222222222222';
const ruleTh = (id: number) => ANC_CLASSIFYING_CANON.find((c) => c.id === id)!.labelTh;
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();
const daysAgo = (d: number) => hoursAgo(d * 24);

let db: DatabaseAdapter;
let seq = 0;

async function insert(table: string, row: Record<string, unknown>): Promise<string> {
  const full: Record<string, unknown> = { id: randomUUID(), created_at: daysAgo(100), ...row };
  await db.execute(
    `INSERT INTO ${table} (${Object.keys(full).join(', ')})
     VALUES (${Object.keys(full)
       .map(() => '?')
       .join(', ')})`,
    Object.values(full),
  );
  return full.id as string;
}

const journey = (over: Record<string, unknown> = {}) =>
  insert('maternal_journeys', {
    hospital_id: HOSPITAL,
    current_hospital_id: HOSPITAL,
    hn: `HN${++seq}`,
    name: 'enc',
    cid: 'enc',
    cid_hash: `hash-${seq}`,
    age: 28,
    gravida: 2,
    para: 0,
    care_stage: 'PREGNANCY',
    edc: daysAgo(-60),
    last_anc_date: daysAgo(10),
    ga_weeks: 30,
    registered_at: daysAgo(100),
    stage_changed_at: daysAgo(100),
    synced_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    ...over,
  });

const visit = (journeyId: string, days: number, over: Record<string, unknown> = {}) =>
  insert('cached_anc_visits', {
    journey_id: journeyId,
    visit_date: daysAgo(days),
    visit_number: ++seq,
    synced_at: NOW.toISOString(),
    ...over,
  });

const risk = (journeyId: string, rules: string[], days = 1) =>
  insert('cached_anc_risks', {
    journey_id: journeyId,
    risk_level: 'HR2',
    triggered_rules: JSON.stringify(rules),
    risk_factors: '[]',
    screened_at: daysAgo(days),
  });

const patient = (over: Record<string, unknown> = {}) =>
  insert('cached_patients', {
    hospital_id: HOSPITAL,
    hn: `HN${++seq}`,
    an: `AN${seq}`,
    name: 'enc',
    age: 28,
    gravida: 2,
    ga_weeks: 39,
    admit_date: hoursAgo(5),
    labor_status: 'ACTIVE',
    synced_at: NOW.toISOString(),
    updated_at: NOW.toISOString(),
    ...over,
  });

const vital = (patientId: string, hours: number, over: Record<string, unknown>) =>
  insert('cached_vital_signs', {
    patient_id: patientId,
    measured_at: hoursAgo(hours),
    source: 'nurse_note',
    synced_at: NOW.toISOString(),
    ...over,
  });

beforeEach(async () => {
  db = await createTestDb();
  for (const [id, hcode, active] of [
    [HOSPITAL, '99901', true],
    [CLOSED, '99902', false],
  ]) {
    await insert('hospitals', {
      id,
      hcode,
      name: `รพ.${hcode}`,
      level: 'M2',
      is_active: active,
      connection_status: 'UNKNOWN',
      updated_at: NOW.toISOString(),
    });
  }
});

describe('loadLaborWatch', () => {
  it('scores the newest reading and explains it', async () => {
    const id = await patient({ bp_systolic_admit: 120, bp_diastolic_admit: 80, pulse_admit: 80 });
    await vital(id, 1, { sbp: 88, dbp: 50, maternal_hr: 125 });
    const w = (await loadLaborWatch(db, [id], NOW)).get(id)!;
    expect(w.shock).toMatchObject({ level: 'danger', value: 1.42 });
    expect(w.meows.level).toBe('danger');
  });

  it('takes risk factors from the pregnancy and the admission', async () => {
    const j = await journey();
    await visit(j, 40, { bp_systolic: 150, bp_diastolic: 95 });
    await visit(j, 10, { bp_systolic: 118, bp_diastolic: 70, hct_pct: 28 });
    await risk(j, [ruleTh(6)]);
    const id = await patient({ journey_id: j, para: 5 });
    const w = (await loadLaborWatch(db, [id], NOW)).get(id)!;
    expect(w.pih).toMatchObject({ level: 'risk', reasons: ['เคยวัดความดันได้สูงในครรภ์นี้'] });
    expect(w.pph).toMatchObject({
      level: 'risk_high',
      reasons: ['เคยผ่าตัดคลอดหรือผ่าตัดมดลูก', 'เคยคลอดเกิน 4 ครั้ง', 'ซีด Hct ต่ำกว่า 30%'],
    });
  });

  it('uses only the latest ANC screening', async () => {
    const j = await journey();
    await risk(j, [ruleTh(7)], 30);
    await risk(j, [], 1);
    const id = await patient({ journey_id: j });
    expect((await loadLaborWatch(db, [id], NOW)).get(id)!.pph.level).toBe('clear');
  });

  it('prefers the haematocrit taken on admission', async () => {
    const j = await journey();
    await visit(j, 60, { hct_pct: 28 });
    const id = await patient({ journey_id: j, hematocrit_pct: 36 });
    expect((await loadLaborWatch(db, [id], NOW)).get(id)!.pph.level).toBe('clear');
  });

  it('says unknown, not clear, for a woman with no pregnancy record or readings', async () => {
    const id = await patient();
    const w = (await loadLaborWatch(db, [id], NOW)).get(id)!;
    expect([w.shock.level, w.pih.level, w.pph.level, w.meows.level]).toEqual([
      'unknown',
      'unknown',
      'unknown',
      'unknown',
    ]);
  });

  it('ignores body measurements and gestational ages that cannot be real', async () => {
    const j = await journey();
    await visit(j, 10, { bp_systolic: 118, bp_diastolic: 70 });
    const id = await patient({
      journey_id: j,
      height_cm: 0,
      pre_pregnancy_weight_kg: 90,
      ga_weeks: 8,
      hematocrit_pct: 3,
    });
    const w = (await loadLaborWatch(db, [id], NOW)).get(id)!;
    expect(w.pih.level).toBe('unknown');
    expect(w.pph.level).toBe('clear');
  });
});

describe('loadAncWatch', () => {
  it('judges the last visit as at that visit, however long ago', async () => {
    const high = await journey();
    await visit(high, 20, { bp_systolic: 145, bp_diastolic: 85, urine_protein: '+2' });
    const settled = await journey();
    await visit(settled, 50, { bp_systolic: 145, bp_diastolic: 85 });
    await visit(settled, 20, { bp_systolic: 120, bp_diastolic: 70 });
    const w = await loadAncWatch(db, NOW);
    expect(w.get(high)?.pih).toMatchObject({
      level: 'danger',
      reasons: ['โปรตีนในปัสสาวะ +2'],
      at: daysAgo(20),
    });
    expect(w.get(settled)?.pih).toMatchObject({
      level: 'risk',
      reasons: ['เคยวัดความดันได้สูงในครรภ์นี้'],
    });
  });

  it('covers only pregnancies still being followed at an active hospital', async () => {
    const current = await journey();
    await journey({ edc: daysAgo(40) });
    await journey({ last_anc_date: daysAgo(200) });
    await journey({ care_stage: 'DELIVERED' });
    await journey({ hospital_id: CLOSED, current_hospital_id: CLOSED });
    expect([...(await loadAncWatch(db, NOW)).keys()]).toEqual([current]);
  });

  it('does not count gestational age as a bleeding risk before admission', async () => {
    const j = await journey({ ga_weeks: 20 });
    await risk(j, []);
    expect((await loadAncWatch(db, NOW)).get(j)?.pph.level).toBe('clear');
  });
});

describe('tryJourneyWatch', () => {
  it('says the same about one woman as the pregnancy board', async () => {
    const j = await journey();
    await visit(j, 20, { bp_systolic: 145, bp_diastolic: 85, urine_protein: '+2' });
    const { pih, pph } = (await loadAncWatch(db, NOW)).get(j)!;
    expect(await tryJourneyWatch(db, j)).toEqual({ pih, pph });
    expect(pih.level).toBe('danger');
  });

  it('still answers for a woman the board no longer lists', async () => {
    const j = await journey({ last_anc_date: daysAgo(90) });
    await visit(j, 90, { bp_systolic: 120, bp_diastolic: 70 });
    expect((await loadAncWatch(db, NOW)).has(j)).toBe(false);
    expect((await tryJourneyWatch(db, j))?.pih.level).toBe('clear');
  });

  // Once she is admitted, the labour watch on the patient page takes over.
  it('has nothing to say after the pregnancy, or when it fails', async () => {
    const j = await journey({ care_stage: 'DELIVERED' });
    expect(await tryJourneyWatch(db, j)).toBeNull();
    const broken = { query: () => Promise.reject(new Error('down')) } as unknown as DatabaseAdapter;
    expect(await tryJourneyWatch(broken, j)).toBeNull();
  });
});

describe('getWatchOverview', () => {
  it('counts every woman once per condition, unknown included', async () => {
    const id = await patient();
    await vital(id, 1, { sbp: 100, dbp: 60, maternal_hr: 95, pph_amount_ml: 700 });
    await patient();
    await patient({ labor_status: 'DELIVERED' });
    await patient({ hospital_id: CLOSED });
    const j = await journey();
    await visit(j, 5, { bp_systolic: 170, bp_diastolic: 100 });
    const o = await getWatchOverview(db, NOW);
    expect(o.labor).toMatchObject({ total: 2, danger: 0, alerting: 1 });
    expect(o.labor.shock).toMatchObject({ warn: 1, unknown: 1, clear: 0 });
    expect(o.labor.pph).toMatchObject({ warn: 1, unknown: 1 });
    expect(o.anc.total).toBe(1);
    expect(o.anc.pih).toMatchObject({ danger: 1, unknown: 0 });
  });
});

describe('the watch on the labour list and the pregnancy board', () => {
  it('gives every woman on the labour list her watch', async () => {
    const id = await patient({ an: 'AN-W' });
    await vital(id, 0.5, { sbp: 80, dbp: 50, maternal_hr: 140 });
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    try {
      const [woman] = await getHighRiskPatients(db);
      expect(woman.an).toBe('AN-W');
      expect(woman.watch?.shock).toMatchObject({ level: 'danger', value: 1.75 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('still lists the women when the watch cannot be worked out', async () => {
    await patient({ an: 'AN-W' });
    const broken: DatabaseAdapter = Object.create(db);
    broken.query = (sql: string, params?: unknown[]) =>
      sql.includes('pre_pregnancy_weight_kg')
        ? Promise.reject(new Error('timeout'))
        : db.query(sql, params);
    const [woman] = await getHighRiskPatients(broken);
    expect(woman.an).toBe('AN-W');
    expect(woman.watch).toBeUndefined();
  });

  const listed = async (cohort: string, hospitalId?: string) => {
    const r = await listJourneys(db, { stage: 'PREGNANCY', cohort, hospitalId }, NOW);
    return { ids: r.journeys.map((j) => j.id), total: r.pagination.total, counts: r.watchCounts };
  };

  it('lists exactly the women each count is about', async () => {
    const high = await journey();
    await visit(high, 5, { bp_systolic: 170, bp_diastolic: 100 });
    const raised = await journey();
    await visit(raised, 5, { bp_systolic: 142, bp_diastolic: 88 });
    const atRisk = await journey({ gravida: 1, age: 41 });
    await visit(atRisk, 5, { bp_systolic: 110, bp_diastolic: 70 });
    const bleeding = await journey();
    await risk(bleeding, [ruleTh(6)]);

    const alert = await listed('pih_danger');
    expect(alert).toMatchObject({ ids: [high], total: 1 });
    expect((await listed('pih_warn')).ids).toEqual([raised]);
    expect((await listed('pih_risk')).ids).toEqual([atRisk]);
    expect(alert.counts).toMatchObject({ pihDanger: 1, pihWarn: 1, pihRisk: 1 });
    expect(await listed('pph_risk')).toMatchObject({ ids: [bleeding], total: 1 });
    expect(alert.counts?.pphRisk).toBe(1);
  });

  it('an empty cohort is an empty list, not everyone', async () => {
    await journey();
    expect(await listed('pih_danger')).toMatchObject({ ids: [], total: 0 });
  });

  it('counts follow the hospital filter', async () => {
    const j = await journey();
    await visit(j, 5, { bp_systolic: 170, bp_diastolic: 100 });
    expect((await listed('pih_danger', CLOSED)).counts).toMatchObject({ pihDanger: 0 });
    expect((await listed('pih_danger', HOSPITAL)).counts).toMatchObject({ pihDanger: 1 });
  });

  it('says why each woman on the board is there', async () => {
    const j = await journey();
    await visit(j, 5, { bp_systolic: 170, bp_diastolic: 100 });
    const r = await listJourneys(db, { stage: 'PREGNANCY' }, NOW);
    expect(r.journeys[0].watch?.pih).toMatchObject({
      level: 'danger',
      label: expect.stringContaining('170/100') as string,
    });
  });

  it('opens the register without the watch, but not a list asked for by it', async () => {
    await journey();
    const broken: DatabaseAdapter = Object.create(db);
    broken.query = (sql: string, params?: unknown[]) =>
      sql.includes('highBpVisits') ? Promise.reject(new Error('timeout')) : db.query(sql, params);
    const all = await listJourneys(broken, { stage: 'PREGNANCY' }, NOW);
    expect(all.pagination.total).toBe(1);
    expect(all.watchCounts).toBeUndefined();
    await expect(
      listJourneys(broken, { stage: 'PREGNANCY', cohort: 'pih_danger' }, NOW),
    ).rejects.toThrow('timeout');
  });
});
