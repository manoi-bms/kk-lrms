import { describe, expect, it, vi } from 'vitest';
import {
  LABOR_VITALS_ROW_LIMIT,
  deliveryVitalsSql,
  nurseNoteVitalsSql,
  pullLaborVitals,
} from '@/lib/labor-vitals-pull';

type Row = Record<string, unknown>;

const note = (over: Row = {}): Row => ({
  an: 'AN1',
  note_date: '2026-12-24',
  note_time: '14:00:00',
  bp_systolic: 100,
  bp_diastolic: 60,
  pulse: 95,
  heart_rate: null,
  respiratory_rate: 20,
  temperature: '36.8',
  spo2_ra: 98,
  spo2_o2: null,
  fluid_blood_loss_int: null,
  ...over,
});

const delivery = (over: Row = {}): Row => ({
  an: 'AN1',
  labour_finishdate: '2026-12-24',
  labour_finishtime: '13:10:00',
  placenta_bloodloss: 650,
  placenta_bps: 90,
  placenta_bpd: 50,
  placenta_heart: 110,
  ...over,
});

/** Routes each statement to rows or to a failure. */
function run(h: { note?: Row[] | Error; basicNote?: Row[] | Error; delivery?: Row[] | Error }) {
  return vi.fn(async (sql: string): Promise<Row[]> => {
    const hit = sql.includes('ipd_nurse_note')
      ? sql.includes('spo2_ra')
        ? h.note
        : h.basicNote
      : h.delivery;
    if (hit && !Array.isArray(hit)) throw hit;
    return hit ?? [];
  });
}

describe('labour vitals SQL', () => {
  it.each([
    nurseNoteVitalsSql(['AN1', 'AN2'], true),
    nurseNoteVitalsSql(['AN1', 'AN2'], false),
    deliveryVitalsSql(['AN1', 'AN2']),
  ])('asks for exactly the women in this push, with a row limit', (sql) => {
    expect(sql).toContain("IN ('AN1', 'AN2')");
    // Not "whoever is on the ward now": a woman who left since the labour query
    // would come back empty, and look as if her readings had been deleted.
    expect(sql).not.toMatch(/confirm_discharge|is_maternity_ward/);
    expect(sql).toContain(`LIMIT ${LABOR_VITALS_ROW_LIMIT}`);
    expect(sql).not.toMatch(/IFNULL|DATE_FORMAT|::/);
  });
});

describe('pullLaborVitals', () => {
  it('maps a nurse note and a delivery record, in Thai time', async () => {
    const r = await pullLaborVitals(run({ note: [note()], delivery: [delivery()] }), ['AN1']);
    expect(r).toEqual({
      ans: ['AN1'],
      complete: true,
      readings: [
        {
          an: 'AN1',
          source: 'nurse_note',
          measuredAt: '2026-12-24T14:00:00+07:00',
          pulse: 95,
          sbp: 100,
          dbp: 60,
          respiratoryRate: 20,
          temperature: 36.8,
          spo2: 98,
          bloodLossMl: null,
        },
        {
          an: 'AN1',
          source: 'delivery',
          measuredAt: '2026-12-24T13:10:00+07:00',
          pulse: 110,
          sbp: 90,
          dbp: 50,
          respiratoryRate: null,
          temperature: null,
          spo2: null,
          bloodLossMl: 650,
        },
      ],
    });
  });

  it('drops values that cannot be real and notes that hold none', async () => {
    const r = await pullLaborVitals(
      run({
        note: [
          note({ bp_systolic: 13382, pulse: 411 }),
          note({
            note_time: '15:00:00',
            bp_systolic: null,
            bp_diastolic: null,
            pulse: null,
            respiratory_rate: null,
            temperature: 0,
            spo2_ra: null,
          }),
        ],
      }),
      ['AN1'],
    );
    expect(r?.readings).toHaveLength(1);
    expect(r?.readings[0]).toMatchObject({ sbp: null, dbp: 60, pulse: null, respiratoryRate: 20 });
  });

  it('uses heart rate when pulse is blank, and SpO2 on oxygen when room air is blank', async () => {
    const r = await pullLaborVitals(
      run({ note: [note({ pulse: null, heart_rate: 88, spo2_ra: null, spo2_o2: 93 })] }),
      ['AN1'],
    );
    expect(r?.readings[0]).toMatchObject({ pulse: 88, spo2: 93 });
  });

  it('reads a Buddhist-era year, and skips a note with no time', async () => {
    const r = await pullLaborVitals(
      run({ note: [note({ note_date: '2569-12-24' }), note({ note_time: null })] }),
      ['AN1'],
    );
    expect(r?.readings.map((x) => x.measuredAt)).toEqual(['2026-12-24T14:00:00+07:00']);
  });

  it('keeps blood loss but not pressure when the birth has no time', async () => {
    const r = await pullLaborVitals(run({ delivery: [delivery({ labour_finishtime: null })] }), [
      'AN1',
    ]);
    expect(r?.readings[0]).toMatchObject({
      measuredAt: '2026-12-24T00:00:00+07:00',
      bloodLossMl: 650,
      sbp: null,
      pulse: null,
    });
  });

  it('does not take a blood loss of 0, the form default, as measured', async () => {
    const r = await pullLaborVitals(
      run({
        note: [note({ fluid_blood_loss_int: 0 })],
        delivery: [delivery({ placenta_bloodloss: 0 })],
      }),
      ['AN1'],
    );
    expect(r?.readings.map((x) => x.bloodLossMl)).toEqual([null, null]);
  });

  it('leaves out women who are not in this push', async () => {
    const r = await pullLaborVitals(run({ note: [note({ an: 'AN9' })] }), ['AN1']);
    expect(r?.readings).toEqual([]);
  });

  it('falls back to the older note columns', async () => {
    const r = await pullLaborVitals(
      run({ note: new Error('Unknown column spo2_ra'), basicNote: [note({ spo2_ra: undefined })] }),
      ['AN1'],
    );
    // SpO2 and blood loss were never asked for, so their blanks prove nothing.
    expect(r).toMatchObject({ complete: false });
    expect(r?.readings[0]).toMatchObject({ pulse: 95, spo2: null });
  });

  it('says the pull is incomplete when one source failed or hit the limit', async () => {
    const bad = new Error('no such table');
    const failed = await pullLaborVitals(
      run({ note: bad, basicNote: bad, delivery: [delivery()] }),
      ['AN1'],
    );
    expect(failed).toMatchObject({ complete: false });
    expect(failed?.readings).toHaveLength(1);
    const full = Array.from({ length: LABOR_VITALS_ROW_LIMIT }, () => note());
    expect(await pullLaborVitals(run({ note: full }), ['AN1'])).toMatchObject({ complete: false });
  });

  it('returns nothing when both sources failed or nobody is admitted', async () => {
    const bad = new Error('down');
    expect(
      await pullLaborVitals(run({ note: bad, basicNote: bad, delivery: bad }), ['AN1']),
    ).toBeNull();
    const idle = run({});
    expect(await pullLaborVitals(idle, [])).toBeNull();
    expect(idle).not.toHaveBeenCalled();
  });

  it('never puts an odd admission number into the SQL', async () => {
    const asked = run({});
    const r = await pullLaborVitals(asked, ["AN1' OR '1'='1", 'AN2']);
    expect(r?.ans).toEqual(['AN2']);
    for (const [sql] of asked.mock.calls) expect(sql).toContain("IN ('AN2')");
  });

  it('lets a cancelled cycle stop', async () => {
    const abort = new DOMException('aborted', 'AbortError');
    await expect(
      pullLaborVitals(run({ note: abort, basicNote: abort, delivery: abort }), ['AN1']),
    ).rejects.toBe(abort);
  });
});
