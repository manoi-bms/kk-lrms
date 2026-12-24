import { beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import type { DatabaseAdapter } from '@/db/adapter';
import { parseLaborVitals, persistLaborVitals } from '@/services/sync/vitals';
import { latestReadings, loadVitalReadings, type VitalReading } from '@/services/vital-readings';
import { createTestDb } from '../../helpers/testDb';

const HOSPITAL = '11111111-1111-4111-8111-111111111111';
const T14 = '2026-12-24T14:00:00+07:00';
const T15 = '2026-12-24T15:00:00+07:00';
let db: DatabaseAdapter;

async function patient(an: string, over: Record<string, unknown> = {}): Promise<string> {
  const row = {
    id: randomUUID(),
    hospital_id: HOSPITAL,
    hn: `HN-${an}`,
    an,
    name: 'enc:x',
    age: 28,
    admit_date: '2026-12-24T01:00:00Z',
    labor_status: 'ACTIVE',
    synced_at: T14,
    created_at: T14,
    updated_at: T14,
    ...over,
  };
  await db.execute(
    `INSERT INTO cached_patients (${Object.keys(row).join(', ')})
     VALUES (${Object.keys(row)
       .map(() => '?')
       .join(', ')})`,
    Object.values(row),
  );
  return row.id;
}

const reading = (over: Record<string, unknown> = {}) => ({
  an: 'AN1',
  source: 'nurse_note',
  measuredAt: T14,
  pulse: 95,
  sbp: 100,
  dbp: 60,
  respiratoryRate: 20,
  temperature: 36.8,
  spo2: 98,
  bloodLossMl: null,
  ...over,
});

const push = (readings: unknown[], over: Record<string, unknown> = {}) =>
  persistLaborVitals(
    db,
    HOSPITAL,
    parseLaborVitals({ ans: ['AN1'], complete: true, readings, ...over })!,
  );

const stored = () =>
  db.query<Record<string, unknown>>('SELECT * FROM cached_vital_signs ORDER BY measured_at', []);

beforeEach(async () => {
  db = await createTestDb();
  await db.execute(
    `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
     VALUES (?, '99901', 'รพ.ทดสอบ', 'M2', true, 'UNKNOWN', ?, ?)`,
    [HOSPITAL, T14, T14],
  );
});

describe('parseLaborVitals', () => {
  it('refuses a section with the wrong shape', () => {
    for (const bad of [null, 'x', [], {}, { readings: 'x', ans: [] }]) {
      expect(parseLaborVitals(bad)).toBeNull();
    }
  });

  it('drops readings that name no woman or no real time, and impossible values', () => {
    const parsed = parseLaborVitals({
      ans: ['AN1', 7],
      complete: true,
      readings: [
        reading({ an: 7 }),
        reading({ measuredAt: 'yesterday' }),
        reading({ measuredAt: '2999-01-01T00:00:00+07:00' }),
        reading({ pulse: 411, sbp: '100' }),
        null,
      ],
    });
    expect(parsed?.ans).toEqual(['AN1']);
    expect(parsed?.readings).toHaveLength(1);
    expect(parsed?.readings[0]).toMatchObject({ pulse: null, sbp: null, dbp: 60 });
  });

  it('counts as complete only when the sender says so', () => {
    expect(parseLaborVitals({ ans: [], readings: [] })?.complete).toBe(false);
  });
});

describe('persistLaborVitals', () => {
  it('stores readings and writes nothing the second time', async () => {
    await patient('AN1');
    expect(await push([reading()])).toMatchObject({ written: 1, removed: 0 });
    expect(await push([reading()])).toMatchObject({ written: 0, removed: 0 });
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ maternal_hr: 95, sbp: 100, respiratory_rate: 20, spo2: 98 });
    expect(new Date(rows[0].measured_at as string).toISOString()).toBe('2026-12-24T07:00:00.000Z');
  });

  it('follows a correction and a deletion made at the hospital', async () => {
    await patient('AN1');
    await push([reading(), reading({ measuredAt: T15 })]);
    expect(await push([reading({ sbp: 88, spo2: null })])).toMatchObject({
      written: 1,
      removed: 1,
    });
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sbp: 88, spo2: null });
  });

  it('erases nothing after an incomplete pull', async () => {
    await patient('AN1');
    await push([reading(), reading({ measuredAt: T15 })]);
    await push([reading({ sbp: null, dbp: null, pulse: null, bloodLossMl: 300 })], {
      complete: false,
    });
    const rows = await stored();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ sbp: 100, pph_amount_ml: 300 });
  });

  it('keeps the history of a woman who comes back with nothing at all', async () => {
    await patient('AN1');
    await push([reading()]);
    expect(await push([])).toMatchObject({ removed: 0 });
    expect(await stored()).toHaveLength(1);
  });

  it('joins a note and a delivery record with the same time, keeping the larger loss', async () => {
    await patient('AN1');
    await push([
      reading({ bloodLossMl: 200 }),
      reading({ source: 'delivery', pulse: 120, spo2: null, bloodLossMl: 650 }),
    ]);
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ maternal_hr: 95, spo2: 98, pph_amount_ml: 650 });
  });

  it('never builds one pressure from two forms', async () => {
    await patient('AN1');
    await push([reading({ dbp: null }), reading({ source: 'delivery', sbp: 150, dbp: 95 })]);
    expect((await stored())[0]).toMatchObject({ sbp: 100, dbp: null });
  });

  it('ignores women this hospital does not have, and never touches another one', async () => {
    const other = '22222222-2222-4222-8222-222222222222';
    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES (?, '99902', 'รพ.อื่น', 'M2', true, 'UNKNOWN', ?, ?)`,
      [other, T14, T14],
    );
    await patient('AN1', { hospital_id: other });
    expect(await push([reading()])).toMatchObject({ written: 0, unknownAn: 1 });
    expect(await stored()).toHaveLength(0);
  });
});

describe('loadVitalReadings', () => {
  it('joins nurse notes, the partograph and the admission reading, oldest first', async () => {
    const id = await patient('AN1', {
      bp_systolic_admit: 120,
      bp_diastolic_admit: 80,
      pulse_admit: 84,
      cervical_open_cm_admit: 2,
    });
    await push([reading()]);
    await db.execute(
      `INSERT INTO cached_partograph_observations
         (id, patient_id, hospital_id, source_system, source_pk, observe_datetime,
          pulse, bp_systolic, bp_diastolic, fetal_heart_rate, urine_protein, cervical_dilation_cm,
          synced_at, created_at, updated_at)
       VALUES (?, ?, ?, 'webhook', '1', ?, 99, 111, 70, 140, '+1', 5, ?, ?, ?)`,
      [randomUUID(), id, HOSPITAL, T14, T14, T14, T14],
    );
    const readings = (await loadVitalReadings(db, [id])).get(id)!;
    expect(readings.map((r) => [r.at, r.source, r.pulse, r.sbp])).toEqual([
      ['2026-12-24T01:00:00.000Z', 'admission', 84, 120],
      ['2026-12-24T07:00:00.000Z', 'nurse_note', 95, 100],
    ]);
    // One time point: the partograph adds what the note does not have.
    expect(readings[1]).toMatchObject({
      fetalHr: '140',
      urineProtein: '+1',
      spo2: 98,
      cervixCm: 5,
    });
    expect(readings[0].cervixCm).toBe(2);
  });

  it('asks the database nothing for an empty list', async () => {
    expect((await loadVitalReadings(db, [])).size).toBe(0);
  });
});

describe('latestReadings', () => {
  const at = (hour: number) => `2026-12-24T0${hour}:00:00.000Z`;
  const r = (hour: number, over: Partial<VitalReading>): VitalReading => ({
    at: at(hour),
    source: 'nurse_note',
    pulse: null,
    sbp: null,
    dbp: null,
    respiratoryRate: null,
    temperature: null,
    spo2: null,
    bloodLossMl: null,
    urineProtein: null,
    fetalHr: null,
    cervixCm: null,
    ...over,
  });

  it('takes the newest of each reading, each with its own time', () => {
    expect(
      latestReadings([
        r(1, { sbp: 120, dbp: 80, pulse: 84, cervixCm: 3 }),
        r(2, { fetalHr: '140', cervixCm: 6 }),
        r(3, { pulse: 96 }),
      ]),
    ).toEqual({
      bp: { value: { sbp: 120, dbp: 80 }, at: at(1) },
      maternalHr: { value: 96, at: at(3) },
      fetalHr: { value: '140', at: at(2) },
      cervixCm: { value: 6, at: at(2) },
    });
  });

  it('passes over a value that cannot be real, and never joins two halves of a pressure', () => {
    expect(
      latestReadings([
        r(1, { sbp: 118, dbp: 76, pulse: 80 }),
        r(2, { sbp: 60, dbp: 90, pulse: 900 }),
        r(3, { sbp: 150 }),
      ]),
    ).toMatchObject({
      bp: { value: { sbp: 118, dbp: 76 }, at: at(1) },
      maternalHr: { value: 80, at: at(1) },
    });
  });

  it('is empty, not zero, when nothing was recorded; a closed cervix is a record', () => {
    expect(latestReadings([])).toEqual({
      bp: null,
      maternalHr: null,
      fetalHr: null,
      cervixCm: null,
    });
    expect(latestReadings([r(1, { cervixCm: 0 })]).cervixCm).toEqual({ value: 0, at: at(1) });
  });
});
