// Earlier visits: stored from a hospital's push, then read back as one history.
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseAdapter } from '@/db/adapter';
import { hashCid } from '@/lib/cid';
import { encrypt, generateKey } from '@/lib/encryption';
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
/** 28 years old, like the pregnancy on file says. */
const MALI = { firstName: 'มาลี', bornOn: `${now.getUTCFullYear() - 28}-01-02` };
const NAME = encrypt('นางสาวมาลี ทดสอบ', process.env.ENCRYPTION_KEY);
let db: DatabaseAdapter;

const visit = (over: object = {}) => ({
  visitNo: 'V1', an: null, kind: 'opd', visitedAt: daysAgo(30), dischargedOn: null,
  sbp: 118, dbp: 74, pulse: 82, respiratoryRate: 18, temperature: 36.8, spo2: 98, weightKg: 58,
  diagnoses: [{ code: 'J00', name: 'Common cold' }], ...over,
});
const woman = (over: object = {}) => ({ cid: CID, visits: [visit()], allergies: [], allergyNote: null, allergyWithheld: false, person: MALI, ...over });
const section = (women: unknown[], over: object = {}) => ({
  women, complete: true, read: { diagnoses: true, allergies: true, spo2: true }, ...over,
});
const push = (women: unknown[], over: object = {}, hospital = HOME) =>
  persistHealthHistory(db, hospital, parseHealthHistory(section(women, over))!);
const stored = () => db.query<Record<string, unknown>>('SELECT * FROM cached_health_visits ORDER BY visit_no', []);
const read = async (admissionId?: string) => (await getHealthHistory(db, JOURNEY, admissionId))!;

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
     VALUES (?, ?, ?, 'HN1', ?, 'enc', ?, 28, 1, 0, ?, ?, 'PREGNANCY', 'LOW', 1, ?, ?, ?, ?, ?)`,
    [JOURNEY, HOME, HOME, NAME, hashCid(CID), LMP, daysAgo(-70), at, at, at, at, at]);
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

  const unreadAllergies = { diagnoses: true, allergies: false, spo2: true };

  it('keeps allergies it already has when they could not be read', async () => {
    await push([woman({ allergies: [{ agent: 'Penicillin', symptom: null }] })]);
    await push([woman({ allergies: null })], { read: unreadAllergies });
    expect((await read()).allergies.items).toHaveLength(1);
  });

  it('keeps the note and the warning until the allergy record was read in full', async () => {
    const penicillin = [{ agent: 'Penicillin', symptom: null }];
    await push([woman({ allergies: penicillin, allergyNote: 'แพ้กุ้ง', allergyWithheld: true })]);
    await push([woman({ allergies: penicillin })], { read: unreadAllergies });
    expect((await read()).allergies).toMatchObject({
      notes: [{ text: 'แพ้กุ้ง' }],
      withheld: ['รพ.ชุมชน'],
    });
    await push([woman({ allergies: penicillin })]);
    expect((await read()).allergies).toMatchObject({ notes: [], withheld: [] });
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

  it('keeps a long note whole', async () => {
    const note = 'แพ้ '.repeat(150) + 'Penicillin';
    await push([woman({ allergyNote: note })]);
    expect((await read()).allergies.notes[0].text).toBe(note);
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

  it('keeps the worse pressure when two records of one visit differ', async () => {
    await ancVisit({ visit_date: daysAgo(30), ga_weeks: 25, bp_systolic: 138, bp_diastolic: 86 });
    await push([woman({ visits: [visit({ sbp: 172, dbp: 114, pulse: 128 })] })]);
    const { entries, highlights } = await read();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'anc', sbp: 172, dbp: 114, pulse: 128 });
    expect(entries[0].findings[0].label).toContain('ความดันสูงมาก');
    expect(highlights.highestBp).toMatchObject({ sbp: 172, raised: 1 });
  });

  it('keeps a pressure that was too low as well', async () => {
    await ancVisit({ visit_date: daysAgo(30), ga_weeks: 25, bp_systolic: 118, bp_diastolic: 70 });
    await push([woman({ visits: [visit({ sbp: 78, dbp: 40 })] })]);
    expect((await read()).entries[0]).toMatchObject({ sbp: 78, dbp: 40 });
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

  const admitted = async (over: Record<string, unknown> = {}) => {
    const at = now.toISOString();
    const row = {
      id: randomUUID(), hospital_id: HOME, journey_id: JOURNEY, hn: 'HN1', an: 'AN8', name: NAME, cid_hash: hashCid(CID),
      age: 28, admit_date: daysAgo(20), delivered_at: daysAgo(20), labor_status: 'DELIVERED', synced_at: at, created_at: at, updated_at: at, ...over,
    };
    await db.execute(
      `INSERT INTO cached_patients (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`,
      Object.values(row));
    return row.id;
  };
  const born = (daysBack: number) =>
    db.execute(
      `INSERT INTO cached_newborns (id, journey_id, infant_number, born_at, synced_at, created_at) VALUES (?, ?, 1, ?, ?, ?)`,
      [randomUUID(), JOURNEY, daysAgo(daysBack), now.toISOString(), now.toISOString()]);

  it('does not take leaving the labour ward for a birth', async () => {
    await admitted({ delivered_at: daysAgo(19) });
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10), sbp: 156, dbp: 98 })] })]);
    const first = await read();
    expect(first.entries[0]).toMatchObject({ kind: 'opd', phase: null, gaWeeks: null });
    // Unsure where it falls, but not left out of the highest pressure.
    expect(first.highlights.highestBp).toMatchObject({ sbp: 156 });
    // An antenatal visit since then settles it: she is still pregnant.
    await ancVisit({ visit_date: daysAgo(5), ga_weeks: 29 });
    expect((await read()).entries.find((e) => e.kind === 'opd')).toMatchObject({ phase: 'during', gaWeeks: 28 });
  });

  it('takes the highest pressure from the labour ward too', async () => {
    const id = await admitted({ delivered_at: null, labor_status: 'ACTIVE', admit_date: daysAgo(1), bp_systolic_admit: 128, bp_diastolic_admit: 80 });
    await db.execute(
      `INSERT INTO cached_vital_signs (id, patient_id, measured_at, sbp, dbp, source, synced_at, created_at)
       VALUES (?, ?, ?, 168, 112, 'nurse_note', ?, ?)`,
      [randomUUID(), id, daysAgo(0.5), now.toISOString(), now.toISOString()]);
    expect((await read()).highlights.highestBp).toMatchObject({ sbp: 168, dbp: 112, raised: 1, measured: 2, hospitalName: 'รพ.ชุมชน' });
  });

  it('counts a pressure with only one half written down', async () => {
    await push([woman({ visits: [visit({ sbp: 182, dbp: null })] })]);
    expect((await read()).highlights.highestBp).toMatchObject({ sbp: 182, dbp: null, raised: 1, measured: 1 });
  });

  it('leaves out records whose age shows another woman with the same citizen ID', async () => {
    await admitted({ age: 45, hospital_id: HUB, an: 'AN9', bp_systolic_admit: 190, bp_diastolic_admit: 120 });
    await push([woman({ person: { firstName: 'สุดา', bornOn: '1981-01-02' }, allergies: [{ agent: 'Aspirin', symptom: null }] })], {}, HUB);
    const history = await read();
    expect(history.entries).toEqual([]);
    expect(history.allergies.items).toEqual([]);
    expect(history.sources).toEqual([]);
    // Said out loud: hidden must not look like nothing there.
    expect(history.otherPersonAt).toEqual(['รพ.ศูนย์']);
  });

  // The other hospital has no pregnancy or admission of its own here, so there
  // is nothing but the record itself to go by.
  it.each([
    ['another name and birthday', { firstName: 'สุดา', bornOn: '1984-05-06' }],
    ['another name, much the same age', { firstName: 'สุดา', bornOn: `${now.getUTCFullYear() - 28}-05-06` }],
    ['her name, but far from her age', { firstName: 'มาลี', bornOn: '1984-05-06' }],
  ])('leaves out the record of a hospital that knows someone else: %s', async (_, person) => {
    await ancVisit({ hospital_id: HUB, bp_systolic: 176, bp_diastolic: 108 });
    await push([woman({ person, allergies: [{ agent: 'Aspirin', symptom: null }], visits: [visit({ sbp: 190, dbp: 120 })] })], {}, HUB);
    const history = await read();
    expect(history.entries).toEqual([]);
    expect(history.allergies.items).toEqual([]);
    expect(history.highlights.highestBp).toBeNull();
    expect(history.sources).toEqual([]);
    expect(history.otherPersonAt).toEqual(['รพ.ศูนย์']);
  });

  it('keeps the record of her own hospital when it spells her name in two ways', async () => {
    await push([woman({ person: { ...MALI, firstName: 'มาลัย' } })]);
    const history = await read();
    expect(history.entries).toHaveLength(1);
    expect(history).toMatchObject({ otherPersonAt: [], nameDiffers: true });
    await push([woman()]);
    expect((await read()).nameDiffers).toBe(false);
  });

  const SUDA = { firstName: 'สุดา', bornOn: `${now.getUTCFullYear() - 28}-09-09` };
  const SUDAS_NAME = encrypt('นางสุดา ทดสอบ', process.env.ENCRYPTION_KEY!);

  it('trusts neither record when another hospital put its own name on the pregnancy', async () => {
    await push([woman({ allergies: [{ agent: 'Aspirin', symptom: null }] })]);
    await push([woman({ person: SUDA, allergies: [{ agent: 'Penicillin', symptom: null }], visits: [visit({ sbp: 190, dbp: 120 })] })], {}, HUB);
    await db.execute('UPDATE maternal_journeys SET name = ? WHERE id = ?', [SUDAS_NAME, JOURNEY]);
    const history = await read();
    expect(history.entries).toEqual([]);
    expect(history.allergies.items).toEqual([]);
    expect([...history.otherPersonAt].sort()).toEqual(['รพ.ชุมชน', 'รพ.ศูนย์'].sort());
  });

  it('leaves out an admission under another name where no record was sent yet', async () => {
    await admitted({ hospital_id: HUB, an: 'AN9', name: SUDAS_NAME, bp_systolic_admit: 190, bp_diastolic_admit: 120 });
    const history = await read();
    expect(history.entries).toEqual([]);
    expect(history.highlights.highestBp).toBeNull();
    expect(history.otherPersonAt).toEqual(['รพ.ศูนย์']);
  });

  it('on the page of an admission, is about the woman who was admitted', async () => {
    await db.execute('UPDATE maternal_journeys SET lmp = NULL, edc = NULL WHERE id = ?', [JOURNEY]);
    await ancVisit({ visit_date: daysAgo(30), bp_systolic: 150, bp_diastolic: 96 });
    await push([woman({ allergies: [{ agent: 'Aspirin', symptom: null }] })]);
    await push([woman({ person: SUDA, allergies: [{ agent: 'Penicillin', symptom: null }], visits: [] })], {}, HUB);
    const id = await admitted({ hospital_id: HUB, an: 'AN9', name: SUDAS_NAME, bp_systolic_admit: 128, bp_diastolic_admit: 82 });
    const history = await read(id);
    expect(history.entries.map((e) => [e.kind, e.sbp])).toEqual([['labor', 128]]);
    expect(history.allergies.items.map((a) => a.agent)).toEqual(['Penicillin']);
    expect(history.otherPersonAt).toEqual(['รพ.ชุมชน']);
    expect(await getHealthHistory(db, JOURNEY, randomUUID())).toBeNull();
  });

  it('keeps the other woman off the page of an admission whose pregnancy was renamed', async () => {
    await push([woman()]);
    await push([woman({ person: SUDA, allergies: [{ agent: 'Penicillin', symptom: null }], visits: [visit({ sbp: 190, dbp: 120 })] })], {}, HUB);
    await ancVisit({ visit_date: daysAgo(40), bp_systolic: 164, bp_diastolic: 112 });
    const mali = await admitted({ bp_systolic_admit: 128, bp_diastolic_admit: 82 });
    const suda = await admitted({ hospital_id: HUB, an: 'AN9', name: SUDAS_NAME, bp_systolic_admit: 130, bp_diastolic_admit: 84 });
    await db.execute('UPDATE maternal_journeys SET name = ? WHERE id = ?', [SUDAS_NAME, JOURNEY]);

    const hers = await read(mali);
    expect(hers.allergies.items).toEqual([]);
    expect(hers.highlights.highestBp).toMatchObject({ sbp: 164 });
    expect(hers.otherPersonAt).toEqual(['รพ.ศูนย์']);

    const others = await read(suda);
    expect(others.entries.map((e) => e.sbp).sort()).toEqual([130, 190]);
    expect(others.otherPersonAt).toEqual(['รพ.ชุมชน']);
  });

  it('is about the woman admitted when labour opened the pregnancy, without a name or an age', async () => {
    const nobody = encrypt('', process.env.ENCRYPTION_KEY!);
    await db.execute('UPDATE maternal_journeys SET name = ?, age = 0 WHERE id = ?', [nobody, JOURNEY]);
    await push([woman({ allergies: [{ agent: 'Aspirin', symptom: null }], visits: [visit({ sbp: 172, dbp: 114 })] })]);
    const id = await admitted({ bp_systolic_admit: 128, bp_diastolic_admit: 82 });
    for (const history of [await read(), await read(id)]) {
      expect(history.entries.map((e) => e.sbp).sort()).toEqual([128, 172]);
      expect(history.allergies.items).toHaveLength(1);
      expect(history).toMatchObject({ otherPersonAt: [], nameDiffers: false });
    }
  });

  it('follows the citizen ID of the admission, corrected after it was linked', async () => {
    await ancVisit({ bp_systolic: 164, bp_diastolic: 112 });
    await push([woman({ allergies: [{ agent: 'Aspirin', symptom: null }] })]);
    const id = await admitted({ cid_hash: hashCid(String(10 ** 12 + 121)), bp_systolic_admit: 128, bp_diastolic_admit: 82 });
    const history = await read(id);
    expect(history.entries.map((e) => e.sbp)).toEqual([128]);
    expect(history.allergies.items).toEqual([]);
    // Nor is that admission on the page of the pregnancy it was linked to.
    expect((await read()).entries.map((e) => e.sbp)).not.toContain(128);
  });

  it('matches nobody else where no citizen ID is on file', async () => {
    await db.execute("UPDATE maternal_journeys SET cid_hash = '' WHERE id = ?", [JOURNEY]);
    await ancVisit({ bp_systolic: 118, bp_diastolic: 72 });
    const id = await admitted({ cid_hash: null, bp_systolic_admit: 128, bp_diastolic_admit: 82 });
    await db.execute(
      `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para,
         care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
       VALUES (?, ?, ?, 'HN7', ?, 'enc', '', 28, 2, 1, 'PREGNANCY', 'LOW', 1, ?, ?, ?, ?, ?)`,
      [randomUUID(), HUB, HUB, SUDAS_NAME, ...Array(5).fill(now.toISOString())]);
    for (const history of [await read(), await read(id)]) {
      expect(history.entries.map((e) => e.sbp).sort()).toEqual([118, 128]);
      expect(history.otherPersonAt).toEqual([]);
    }
  });

  it('forgets what it kept of the woman before, when a hospital corrects whose ID it is', async () => {
    await push([woman({ person: SUDA, allergies: [{ agent: 'Aspirin', symptom: null }] })]);
    await push([woman({ visits: [visit({ visitNo: 'V9' })], allergies: null })],
      { complete: false, read: { diagnoses: true, allergies: false, spo2: true } });
    const history = await read();
    expect(history.entries).toHaveLength(1);
    expect(history.allergies).toMatchObject({ items: [], unread: ['รพ.ชุมชน'] });
  });

  it('never leaves out the antenatal visits of this very pregnancy', async () => {
    await ancVisit({ bp_systolic: 150, bp_diastolic: 96 });
    await push([woman({ person: { firstName: 'สุดา', bornOn: '1984-05-06' }, visits: [visit({ sbp: 190, dbp: 120 })] })]);
    const history = await read();
    expect(history.entries.map((e) => [e.kind, e.sbp])).toEqual([['anc', 150]]);
    expect(history.otherPersonAt).toEqual(['รพ.ชุมชน']);
  });

  it('takes no record for hers when neither a name nor an age is on file', async () => {
    const nameless = encrypt('ไม่ระบุชื่อ', process.env.ENCRYPTION_KEY!);
    await db.execute('UPDATE maternal_journeys SET name = ?, age = 0 WHERE id = ?', [nameless, JOURNEY]);
    await push([woman()], {}, HUB);
    expect(await read()).toMatchObject({ entries: [], otherPersonAt: ['รพ.ศูนย์'] });
  });

  it('keeps nothing of a record that may be of two people, whatever was sent', async () => {
    await push([woman({ person: null, allergies: [{ agent: 'Aspirin', symptom: null }], allergyNote: 'แพ้กุ้ง' })]);
    expect(await db.query('SELECT id FROM cached_health_visits')).toEqual([]);
    expect(await db.query('SELECT allergies, allergy_note FROM cached_health_profiles')).toEqual([
      { allergies: null, allergy_note: null },
    ]);
  });

  it('goes by age alone when the pregnancy was saved without a name', async () => {
    const nameless = encrypt('ไม่ระบุชื่อ (บันทึกย้อนหลัง)', process.env.ENCRYPTION_KEY!);
    await db.execute('UPDATE maternal_journeys SET name = ? WHERE id = ?', [nameless, JOURNEY]);
    await push([woman()], {}, HUB);
    expect((await read()).entries).toHaveLength(1);
    for (const bornOn of ['1984-05-06', null]) {
      await push([woman({ person: { firstName: 'สุดา', bornOn } })], {}, HUB);
      expect(await read()).toMatchObject({ entries: [], otherPersonAt: ['รพ.ศูนย์'] });
    }
  });

  it('knows her by her birthday where her first name is spelled differently', async () => {
    await push([woman({ visits: [] })]);
    await push([woman({ person: { ...MALI, firstName: 'Mali' } })], {}, HUB);
    const history = await read();
    expect(history.entries).toHaveLength(1);
    expect(history.otherPersonAt).toEqual([]);
  });

  it('names a hospital where two people share her citizen ID, and keeps nothing older from there', async () => {
    await push([woman({ allergies: [{ agent: 'Aspirin', symptom: null }] })]);
    await push([woman({ person: null, visits: [], allergies: null })], { complete: false, read: { diagnoses: false, allergies: false, spo2: true } });
    const history = await read();
    expect(history.entries).toEqual([]);
    expect(history.allergies).toMatchObject({ items: [], unread: ['รพ.ชุมชน'] });
    expect(history.sources).toEqual([]);
    expect(history.otherPersonAt).toEqual(['รพ.ชุมชน']);
  });

  it.each([
    ['no age is on file for this pregnancy', 0, 28],
    ['no age is on file for the admission', 28, 0],
  ])('keeps her own records when %s', async (_, journeyAge, admissionAge) => {
    await db.execute('UPDATE maternal_journeys SET age = ? WHERE id = ?', [journeyAge, JOURNEY]);
    await admitted({ age: admissionAge, delivered_at: null, labor_status: 'ACTIVE' });
    expect((await read()).entries).toEqual([expect.objectContaining({ kind: 'labor' })]);
  });

  describe('a woman admitted without a due date on file', () => {
    beforeEach(() => db.execute('UPDATE maternal_journeys SET lmp = NULL, edc = NULL WHERE id = ?', [JOURNEY]));
    const inLabour = { delivered_at: null, labor_status: 'ACTIVE', admit_date: daysAgo(1), bp_systolic_admit: 172, bp_diastolic_admit: 114 };

    it('takes her weeks from the admission', async () => {
      await admitted({ ...inLabour, ga_weeks: 38 });
      await push([woman({ visits: [visit({ visitedAt: daysAgo(15) })] })]);
      const { entries, highlights } = await read();
      expect(entries.map((e) => [e.kind, e.phase, e.gaWeeks])).toEqual([['labor', 'during', 38], ['opd', 'during', 36]]);
      expect(highlights.highestBp).toMatchObject({ sbp: 172, gaWeeks: 38, measured: 2 });
    });

    it('still shows the pressures of that admission when its weeks are missing too', async () => {
      await admitted(inLabour);
      await push([woman({ visits: [visit({ visitedAt: daysAgo(500), sbp: 190, dbp: 120 })] })]);
      expect((await read()).highlights.highestBp).toMatchObject({ sbp: 172, gaWeeks: null, measured: 1 });
    });

    it('does not take a visit long before the birth for one late in this pregnancy', async () => {
      await admitted();
      await born(20);
      await push([woman({ visits: [
        visit({ visitNo: '1', visitedAt: daysAgo(500), sbp: 190, dbp: 120 }),
        visit({ visitNo: '2', visitedAt: daysAgo(10), sbp: 144, dbp: 92 }),
      ] })]);
      expect((await read()).highlights.highestBp).toMatchObject({ sbp: 144, phase: 'after', measured: 1 });
    });
  });

  it('counts the last weeks before a birth when no due date is on file', async () => {
    await db.execute('UPDATE maternal_journeys SET lmp = NULL, edc = NULL WHERE id = ?', [JOURNEY]);
    await born(5);
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(8), sbp: 184, dbp: 118 }),
      visit({ visitNo: '2', visitedAt: daysAgo(300), sbp: 190, dbp: 120 }),
    ] })]);
    const { entries, highlights } = await read();
    expect(entries.map((e) => [e.phase, e.gaWeeks])).toEqual([['during', null], [null, null]]);
    expect(highlights.highestBp).toMatchObject({ sbp: 184, measured: 1 });
  });

  it('does not go on counting weeks after she lost the pregnancy', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(133), sbp: 116, dbp: 70, diagnoses: [{ code: 'O03.9', name: 'Spontaneous abortion' }] }),
      visit({ visitNo: '2', visitedAt: daysAgo(10), sbp: 158, dbp: 98 }),
    ] })]);
    const { entries, highlights } = await read();
    expect(entries[0]).toMatchObject({ phase: null, gaWeeks: null });
    // Not counted in weeks, but never left out: the diagnosis may be wrong.
    expect(highlights.highestBp).toMatchObject({ sbp: 158, gaWeeks: null });
    // An antenatal visit since then: the diagnosis did not end it.
    await ancVisit({ visit_date: daysAgo(4), ga_weeks: 29 });
    expect((await read()).highlights.highestBp).toMatchObject({ sbp: 158, gaWeeks: 28 });
  });

  it('is not sure where visits fall once the pregnancy was closed without a birth', async () => {
    await db.execute("UPDATE maternal_journeys SET care_stage = 'DELIVERED', stage_changed_at = ? WHERE id = ?", [daysAgo(20), JOURNEY]);
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10) }), visit({ visitNo: 'V2' })] })]);
    expect((await read()).entries.map((e) => e.phase)).toEqual([null, 'during']);
  });

  const otherPregnancy = (lmp: string) => {
    const at = now.toISOString();
    return db.execute(
      `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para,
         lmp, care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
       VALUES (?, ?, ?, 'HN1', ?, 'enc', ?, 28, 2, 1, ?, 'PREGNANCY', 'LOW', 1, ?, ?, ?, ?, ?)`,
      [randomUUID(), HUB, HUB, NAME, hashCid(CID), lmp, at, at, at, at, at]);
  };

  it('leaves the next pregnancy out of this one', async () => {
    await otherPregnancy(daysAgo(120));
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10), sbp: 150, dbp: 96 })] })]);
    const { entries, highlights } = await read();
    expect(entries[0]).toMatchObject({ phase: 'after', gaWeeks: null });
    expect(highlights.highestBp).toBeNull();
  });

  it('does not believe in a next pregnancy that this one was still followed in', async () => {
    await otherPregnancy(daysAgo(120));
    await ancVisit({ visit_date: daysAgo(20), ga_weeks: 27 });
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10), sbp: 150, dbp: 96 })] })]);
    const { entries, highlights } = await read();
    expect(entries[0]).toMatchObject({ phase: 'during', gaWeeks: 28 });
    expect(highlights.highestBp).toMatchObject({ sbp: 150 });
  });

  it('takes the same pregnancy, dated a few weeks apart by two hospitals, for one', async () => {
    await otherPregnancy(daysAgo(190));
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10) })] })]);
    expect((await read()).entries[0]).toMatchObject({ phase: 'during', gaWeeks: 28 });
  });

  it('knows she was still pregnant when she was admitted again', async () => {
    await admitted({ admit_date: daysAgo(30), delivered_at: daysAgo(29) });
    await admitted({ an: 'AN9', admit_date: daysAgo(2), delivered_at: null, labor_status: 'ACTIVE' });
    await push([woman({ visits: [visit({ visitedAt: daysAgo(10) })] })]);
    expect((await read()).entries.find((e) => e.kind === 'opd')).toMatchObject({ phase: 'during', gaWeeks: 28 });
  });

  it('counts visits after the birth as after it', async () => {
    await admitted();
    await born(20);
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
    expect(highlights.earlyBp).toMatchObject({ sbp: 116, dbp: 72, gaWeeks: 10, phase: 'during' });
    expect(highlights.raisedBefore).toBeNull();
    expect(highlights.highestBp).toMatchObject({ sbp: 148, dbp: 94, gaWeeks: 24, raised: 2, measured: 2 });
  });

  it('says when it was already high before 20 weeks', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(400), sbp: 152, dbp: 96 }),
      visit({ visitNo: '2', visitedAt: daysAgo(140), sbp: 128, dbp: 80 }),
    ] })]);
    expect((await read()).highlights).toMatchObject({
      earlyBp: { sbp: 128 },
      raisedBefore: { sbp: 152, dbp: 96, earlierPregnancy: false },
    });
  });

  it('says when that was in an earlier pregnancy, and does not start this one from it', async () => {
    const birth = [{ code: 'O14.1', name: 'Severe pre-eclampsia' }];
    await push([woman({ visits: [visit({ visitedAt: daysAgo(400), sbp: 168, dbp: 110, diagnoses: birth })] })]);
    expect((await read()).highlights).toMatchObject({
      earlyBp: null,
      raisedBefore: { sbp: 168, earlierPregnancy: true },
    });
  });

  it('does not blame an earlier pregnancy for what this one was coded with', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(240), sbp: 156, dbp: 98 }),
      visit({ visitNo: '2', visitedAt: daysAgo(175), sbp: 128, dbp: 80, diagnoses: [{ code: 'O10.0', name: 'Pre-existing hypertension' }] }),
    ] })]);
    expect((await read()).highlights.raisedBefore).toMatchObject({ sbp: 156, earlierPregnancy: false });
  });

  it('says which hospital could not read diagnoses, rather than that nothing was found', async () => {
    await push([woman()]);
    await push([woman({ visits: [] })], { read: { diagnoses: false, allergies: true, spo2: true } }, HUB);
    expect((await read()).highlights.diagnosesUnread).toEqual(['รพ.ศูนย์']);
  });

  it('says that nothing could be read when it is unclear whose record it is', async () => {
    await push([woman({ visits: [], allergies: null, person: null })]);
    const { highlights, allergies } = await read();
    expect(highlights.diagnosesUnread).toEqual(['รพ.ชุมชน']);
    expect(allergies.unread).toEqual(['รพ.ชุมชน']);
  });

  it('forgets visits once they are older than the two years it promises', async () => {
    await push([woman({ visits: [visit({ visitedAt: daysAgo(729) })] })]);
    await db.execute('UPDATE cached_health_visits SET visited_at = ?', [daysAgo(740)]);
    expect((await read()).entries).toEqual([]);
    await push([woman({ visits: [visit({ visitNo: 'V2' })] })], { complete: false });
    expect((await stored()).map((v) => v.visit_no)).toEqual(['V2']);
  });

  it('follows her weight over this pregnancy only', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(400), weightKg: 40 }),
      visit({ visitNo: '2', visitedAt: daysAgo(140), weightKg: 52 }),
      visit({ visitNo: '3', visitedAt: daysAgo(10), weightKg: 60.5 }),
    ] })]);
    expect((await read()).highlights.weight).toMatchObject({ first: { kg: 52, gaWeeks: 10 }, last: { kg: 60.5, gaWeeks: 28 }, believable: true });
  });

  it('does not vouch for a change of weight no pregnancy can bring', async () => {
    await push([woman({ visits: [
      visit({ visitNo: '1', visitedAt: daysAgo(140), weightKg: 82.5 }),
      visit({ visitNo: '2', visitedAt: daysAgo(10), weightKg: 28.5 }),
    ] })]);
    expect((await read()).highlights.weight).toMatchObject({ first: { kg: 82.5 }, last: { kg: 28.5 }, believable: false });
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
