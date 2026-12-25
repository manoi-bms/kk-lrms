// Earlier visits: stored from a hospital's push, then read back as one history.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseAdapter } from '@/db/adapter';
import { hashCid } from '@/lib/cid';
import { generateKey } from '@/lib/encryption';
import { getHealthHistory } from '@/services/health-history';
import { parseHealthHistory, persistHealthHistory } from '@/services/sync/health-history';
import { createTestDb } from '../../helpers/testDb';

process.env.ENCRYPTION_KEY ??= generateKey();
const CID = '1100500090006';
const [HOME, HUB] = [randomUUID(), randomUUID()];
const JOURNEY = randomUUID();
const DAY = 86_400_000;
const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * DAY).toISOString();
/** 30 weeks pregnant today. */
const LMP = daysAgo(210);
let db: DatabaseAdapter;

const visit = (over: object = {}) => ({
  visitNo: 'V1', an: null, kind: 'opd', visitedAt: daysAgo(30), dischargedOn: null,
  sbp: 118, dbp: 74, pulse: 82, respiratoryRate: 18, temperature: 36.8, spo2: 98, weightKg: 58,
  diagnoses: [{ code: 'J00', name: 'Common cold' }], ...over,
});
const woman = (over: object = {}) => ({ cid: CID, visits: [visit()], allergies: [], allergyNote: null, allergyWithheld: false, ...over });
const section = (women: unknown[], over: object = {}) => ({
  women, complete: true, read: { diagnoses: true, allergies: true, spo2: true }, ...over,
});
const push = (women: unknown[], over: object = {}, hospital = HOME) =>
  persistHealthHistory(db, hospital, parseHealthHistory(section(women, over))!);
const stored = () => db.query<Record<string, unknown>>('SELECT * FROM cached_health_visits ORDER BY visit_no', []);
const read = async () => (await getHealthHistory(db, JOURNEY))!;

beforeEach(async () => {
  db = await createTestDb();
  const at = now.toISOString();
  for (const [id, hcode, name] of [[HOME, '99901', 'รพ.ชุมชน'], [HUB, '99902', 'รพ.ศูนย์']])
    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES (?, ?, ?, 'F1', true, 'ONLINE', ?, ?)`, [id, hcode, name, at, at]);
  await db.execute(
    `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para,
       lmp, edc, care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
     VALUES (?, ?, ?, 'HN1', 'enc', 'enc', ?, 28, 1, 0, ?, ?, 'PREGNANCY', 'LOW', 1, ?, ?, ?, ?, ?)`,
    [JOURNEY, HOME, HOME, hashCid(CID), LMP, daysAgo(-70), at, at, at, at, at]);
});

async function ancVisit(over: Record<string, unknown> = {}) {
  const row = {
    id: randomUUID(), journey_id: JOURNEY, hospital_id: HOME, visit_date: daysAgo(60), visit_number: 1,
    ga_weeks: 21, bp_systolic: 120, bp_diastolic: 76, weight_kg: 56, synced_at: now.toISOString(), created_at: now.toISOString(), ...over,
  };
  await db.execute(
    `INSERT INTO cached_anc_visits (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`,
    Object.values(row));
}

describe('storing a push', () => {
  it('keeps diagnoses and allergies encrypted', async () => {
    await push([woman({ allergies: [{ agent: 'Penicillin', symptom: 'ผื่น' }], allergyNote: 'แพ้กุ้ง' })]);
    const [row] = await stored();
    expect(row).toMatchObject({ visit_no: 'V1', sbp: 118, spo2: 98 });
    const [profile] = await db.query<Record<string, unknown>>('SELECT * FROM cached_health_profiles', []);
    expect(JSON.stringify([row, profile])).not.toMatch(/J00|cold|Penicillin|ผื่น|กุ้ง|1100500090006/);
  });

  it('writes only what changed, and follows corrections and removals', async () => {
    const two = [visit(), visit({ visitNo: 'V2' })];
    expect(await push([woman({ visits: two })])).toMatchObject({ written: 2, removed: 0 });
    expect(await push([woman({ visits: two })])).toMatchObject({ written: 0, removed: 0 });
    expect(await push([woman({ visits: [visit({ sbp: 150 })] })])).toMatchObject({ written: 1, removed: 1 });
    expect(await stored()).toEqual([expect.objectContaining({ visit_no: 'V1', sbp: 150 })]);
  });

  it('forgets a visit the hospital has since protected, even her only one', async () => {
    await push([woman()]);
    await push([woman({ visits: [] })]);
    expect(await stored()).toEqual([]);
  });

  it('erases nothing after a partial pull', async () => {
    await push([woman({ visits: [visit(), visit({ visitNo: 'V2' })] })]);
    await push([woman({ visits: [visit()] })], { complete: false });
    expect(await stored()).toHaveLength(2);
  });

  it('does not blank diagnoses or SpO2 that could not be read this time', async () => {
    await push([woman()]);
    const blank = visit({ diagnoses: [] });
    await push([woman({ visits: [blank] })], { read: { diagnoses: false, allergies: true, spo2: true } });
    await push([woman({ visits: [visit({ spo2: null })] })], { read: { diagnoses: true, allergies: true, spo2: false } });
    const { entries } = await read();
    expect(entries[0]).toMatchObject({ spo2: 98, diagnoses: ['Common cold'] });
  });

  it('keeps allergies it already has when they could not be read', async () => {
    await push([woman({ allergies: [{ agent: 'Penicillin', symptom: null }] })]);
    await push([woman({ allergies: null })]);
    expect((await read()).allergies.items).toHaveLength(1);
  });

  it('stores nothing about a woman this system does not follow', async () => {
    expect(await push([woman({ cid: String(10 ** 12 + 121) })])).toMatchObject({ written: 0, unknown: 1 });
    expect(await stored()).toEqual([]);
  });

  it('never touches what another hospital sent', async () => {
    await push([woman()]);
    await push([woman({ visits: [] })], {}, HUB);
    expect(await stored()).toHaveLength(1);
  });
});

describe('checking a push at the door', () => {
  it('rejects what is not a history section', () => {
    for (const bad of [null, 'x', {}, { women: 'x' }]) expect(parseHealthHistory(bad)).toBeNull();
  });

  it('drops sensitive diagnoses even if a hospital sends them', () => {
    const parsed = parseHealthHistory(section([woman({ visits: [visit({ diagnoses: [{ code: 'B24', name: 'HIV' }, { code: 'I10', name: 'HT' }] })] })]));
    expect(parsed!.women[0].visits[0].diagnoses).toEqual([{ code: 'I10', name: 'HT' }]);
  });

  it('drops an allergy that would reveal HIV, and says that one is held back', async () => {
    await push([woman({ allergies: [{ agent: 'Efavirenz', symptom: 'ผื่น' }], allergyNote: 'HIV' })]);
    const { allergies } = await read();
    expect(allergies).toEqual({ items: [], notes: [], unread: [], withheld: ['รพ.ชุมชน'] });
  });

  it('drops impossible readings, dates and identifiers', () => {
    const parsed = parseHealthHistory(section([
      woman({ visits: [visit({ sbp: 9999, pulse: '82', weightKg: -1 }), visit({ visitedAt: '2999-01-01T00:00:00Z' }), visit({ visitNo: 'x'.repeat(50) }), 7] }),
      woman({ cid: 'abc' }),
    ]))!;
    expect(parsed.women).toHaveLength(1);
    expect(parsed.women[0].visits).toEqual([expect.objectContaining({ sbp: null, pulse: null, weightKg: null, dbp: 74 })]);
  });
});

describe('reading one history', () => {
  it('puts visits of every hospital together, newest first, with her weeks at the time', async () => {
    await push([woman({ visits: [visit({ visitedAt: daysAgo(14) })] })]);
    await push([woman({ visits: [visit({ visitNo: 'H9', kind: 'er', visitedAt: daysAgo(7), diagnoses: [] }), visit({ visitNo: 'H1', visitedAt: daysAgo(400) })] })], {}, HUB);
    const { entries } = await read();
    expect(entries.map((e) => [e.hospitalName, e.kind, e.gaWeeks])).toEqual([
      ['รพ.ศูนย์', 'er', 29],
      ['รพ.ชุมชน', 'opd', 28],
      ['รพ.ศูนย์', 'opd', null],
    ]);
    expect(entries.map((e) => e.phase)).toEqual(['during', 'during', 'before']);
  });

  it('shows an antenatal visit and the same visit in the outpatient record once', async () => {
    await ancVisit({ visit_date: daysAgo(30), ga_weeks: 25, bp_systolic: 118, bp_diastolic: 74, urine_protein: '2+' });
    await push([woman()]);
    const { entries } = await read();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'anc', gaWeeks: 25, sbp: 118, pulse: 82, spo2: 98, diagnoses: ['Common cold'] });
    expect(entries[0].findings.map((f) => f.label)).toContain('โปรตีนในปัสสาวะ 2+');
  });

  it('works from antenatal visits alone while no hospital has sent more', async () => {
    await ancVisit();
    const history = await read();
    expect(history.entries).toEqual([expect.objectContaining({ kind: 'anc', sbp: 120, pulse: null })]);
    expect(history.sources).toEqual([]);
    expect(history.allergies).toEqual({ items: [], notes: [], unread: [], withheld: [] });
  });

  it('includes an earlier admission for birth, not twice', async () => {
    const at = now.toISOString();
    await db.execute(
      `INSERT INTO cached_patients (id, hospital_id, journey_id, hn, an, name, cid_hash, age, admit_date, labor_status,
         bp_systolic_admit, bp_diastolic_admit, pulse_admit, synced_at, created_at, updated_at)
       VALUES (?, ?, ?, 'HN1', 'AN7', 'enc', ?, 26, ?, 'DISCHARGED', 145, 92, 101, ?, ?, ?)`,
      [randomUUID(), HOME, JOURNEY, hashCid(CID), daysAgo(500), at, at, at]);
    expect((await read()).entries).toEqual([expect.objectContaining({ kind: 'labor', sbp: 145, pulse: 101 })]);
    await push([woman({ visits: [visit({ an: 'AN7', kind: 'ipd', visitedAt: daysAgo(500), dischargedOn: daysAgo(497).slice(0, 10), sbp: null, dbp: null })] })]);
    const { entries } = await read();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'labor', sbp: 145, dbp: 92, pulse: 101, respiratoryRate: 18, dischargedOn: daysAgo(497).slice(0, 10) });
  });

  it('names what was off in words', async () => {
    await push([woman({ visits: [visit({ sbp: 164, dbp: 112, pulse: 124, temperature: 38.6, spo2: 93, respiratoryRate: 32 })] })]);
    expect((await read()).entries[0].findings).toEqual([
      { label: 'ความดันสูงมาก', tone: 'danger' },
      { label: 'ชีพจรเร็ว', tone: 'danger' },
      { label: 'หายใจเร็ว', tone: 'danger' },
      { label: 'ไข้', tone: 'danger' },
      { label: 'SpO₂ ต่ำ', tone: 'danger' },
    ]);
  });

  it('leaves out routine check-up codes, and visits that then say nothing', async () => {
    const routine = [{ code: 'Z34.9', name: 'Supervision of normal pregnancy' }];
    const empty = { sbp: null, dbp: null, pulse: null, respiratoryRate: null, temperature: null, spo2: null, weightKg: null };
    await push([woman({ visits: [visit({ diagnoses: routine }), visit({ visitNo: 'V2', diagnoses: routine, ...empty })] })]);
    const { entries } = await read();
    expect(entries).toHaveLength(1);
    expect(entries[0].diagnoses).toEqual([]);
  });

  it('counts visits after the birth as after it', async () => {
    const at = now.toISOString();
    await db.execute(
      `INSERT INTO cached_patients (id, hospital_id, journey_id, hn, an, name, cid_hash, age, admit_date, delivered_at, labor_status,
         synced_at, created_at, updated_at)
       VALUES (?, ?, ?, 'HN1', 'AN8', 'enc', ?, 28, ?, ?, 'DELIVERED', ?, ?, ?)`,
      [randomUUID(), HOME, JOURNEY, hashCid(CID), daysAgo(20), daysAgo(20), at, at, at]);
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10), sbp: 156, dbp: 98 })] })]);
    const { entries, highlights } = await read();
    expect(entries.find((e) => e.kind === 'opd')).toMatchObject({ phase: 'after', gaWeeks: null });
    expect(highlights.highestBp).toMatchObject({ sbp: 156, phase: 'after' });
  });

  it('reckons her weeks from an antenatal visit when no dates are recorded', async () => {
    await db.execute('UPDATE maternal_journeys SET lmp = NULL, edc = NULL WHERE id = ?', [JOURNEY]);
    await ancVisit({ visit_date: daysAgo(30), ga_weeks: 20 });
    await push([woman({ visits: [visit({ visitedAt: daysAgo(2) })] })]);
    expect((await read()).entries[0]).toMatchObject({ kind: 'opd', gaWeeks: 24, phase: 'during' });
  });

  it('gives nothing for a pregnancy that does not exist', async () => {
    expect(await getHealthHistory(db, randomUUID())).toBeNull();
  });
});

describe('what a consulting doctor should see first', () => {
  it('sets her pressure before 20 weeks beside the highest since', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(400), sbp: 110, dbp: 70 }),
      visit({ visitNo: '2', visitedAt: daysAgo(140), sbp: 116, dbp: 72 }),
      visit({ visitNo: '3', visitedAt: daysAgo(40), sbp: 148, dbp: 94 }),
      visit({ visitNo: '4', visitedAt: daysAgo(10), sbp: 142, dbp: 88 }),
    ] })]);
    const { highlights } = await read();
    expect(highlights.earlyBp).toMatchObject({ sbp: 116, dbp: 72, gaWeeks: 10, raisedBefore: null, phase: 'during' });
    expect(highlights.highestBp).toMatchObject({ sbp: 148, dbp: 94, gaWeeks: 24, raised: 2, measured: 2 });
  });

  it('says when it was already high before 20 weeks', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(400), sbp: 152, dbp: 96 }),
      visit({ visitNo: '2', visitedAt: daysAgo(140), sbp: 128, dbp: 80 }),
    ] })]);
    expect((await read()).highlights.earlyBp).toMatchObject({ sbp: 128, raisedBefore: { sbp: 152, dbp: 96 } });
  });

  it('follows her weight over this pregnancy only', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(400), weightKg: 40 }),
      visit({ visitNo: '2', visitedAt: daysAgo(140), weightKg: 52 }),
      visit({ visitNo: '3', visitedAt: daysAgo(10), weightKg: 60.5 }),
    ] })]);
    expect((await read()).highlights.weight).toMatchObject({ first: { kg: 52, gaWeeks: 10 }, last: { kg: 60.5, gaWeeks: 28 } });
  });

  it('lists long-standing conditions once, with where and when last seen', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(300), diagnoses: [{ code: 'I10', name: 'HT' }] }),
      visit({ visitNo: '2', visitedAt: daysAgo(20), diagnoses: [{ code: 'I10', name: 'HT' }] }),
    ] })]);
    const { conditions } = (await read()).highlights;
    expect(conditions).toEqual([{ key: 'chronic_ht', label: 'ความดันโลหิตสูงเรื้อรัง', lastAt: expect.any(String), hospitalName: 'รพ.ชุมชน' }]);
    expect(Date.parse(conditions[0].lastAt)).toBeCloseTo(Date.parse(daysAgo(20)), -4);
  });

  it('gathers allergies from every hospital, and says which could not be read', async () => {
    await push([woman({ allergies: [{ agent: 'Penicillin', symptom: 'ผื่น' }] })]);
    await push([woman({ visits: [], allergies: null, allergyNote: 'NSAIDs' })], {}, HUB);
    const { allergies, sources } = await read();
    expect(allergies).toEqual({
      items: [{ agent: 'Penicillin', symptom: 'ผื่น', hospitalName: 'รพ.ชุมชน' }],
      notes: [{ text: 'NSAIDs', hospitalName: 'รพ.ศูนย์' }],
      unread: ['รพ.ศูนย์'],
      withheld: [],
    });
    expect(sources.map((s) => s.hospitalName)).toEqual(['รพ.ชุมชน', 'รพ.ศูนย์']);
  });
});
