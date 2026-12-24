// What a labour patient's numbers say. The cut-offs were moved here from
// CurrentVitalsPanel and ClinicalData; these tests pin each boundary.
import { describe, expect, it } from 'vitest';
import {
  admissionFindings,
  cpdFactorRows,
  patientAttention,
  vitalReadings,
  type ClinicalValues,
  type VitalKey,
} from '@/services/patient-findings';
import type { VitalSignEntry } from '@/types/api';
import { makeWatch } from '../../helpers/dashboard-fixtures';

const T = '2026-12-24T03:00:00Z';
const vital = (v: Partial<VitalSignEntry>, measuredAt = T): VitalSignEntry => ({
  measuredAt,
  maternalHr: null,
  fetalHr: null,
  sbp: null,
  dbp: null,
  pphAmountMl: null,
  ...v,
});
const reading = (key: VitalKey, v: Partial<VitalSignEntry>) =>
  vitalReadings([vital(v)]).find((r) => r.key === key)!;

describe('vitalReadings', () => {
  it.each([
    [49, 'critical', 'ชีพจรช้า 49'],
    [50, 'warning', 'ชีพจรช้า 50'],
    [60, 'normal', null],
    [100, 'normal', null],
    [101, 'warning', 'ชีพจรเร็ว 101'],
    [121, 'critical', 'ชีพจรเร็ว 121'],
  ] as const)('maternal pulse %s → %s', (maternalHr, status, words) => {
    expect(reading('maternalHr', { maternalHr })).toMatchObject({ status, words });
  });

  it.each([
    ['99', 'critical', 'หัวใจทารกช้า 99'],
    ['100', 'warning', 'หัวใจทารกช้า 100'],
    ['110', 'normal', null],
    ['160', 'normal', null],
    ['161', 'warning', 'หัวใจทารกเร็ว 161'],
    ['181', 'critical', 'หัวใจทารกเร็ว 181'],
  ] as const)('fetal heart %s → %s', (fetalHr, status, words) => {
    expect(reading('fetalHr', { fetalHr })).toMatchObject({ status, words });
  });

  it.each([
    [139, 89, 'normal', null],
    [140, 89, 'warning', 'ความดันสูง 140/89'],
    [130, 90, 'warning', 'ความดันสูง 130/90'],
    [160, 95, 'critical', 'ความดันสูงมาก 160/95'],
    [130, 110, 'critical', 'ความดันสูงมาก 130/110'],
    [89, 60, 'warning', 'ความดันต่ำ 89/60'],
    [79, 60, 'critical', 'ความดันต่ำมาก 79/60'],
    // The worse half names it: 150 is high, but 45 is the alarm.
    [150, 45, 'critical', 'ความดันต่ำมาก 150/45'],
  ] as const)('BP %s/%s → %s', (sbp, dbp, status, words) => {
    expect(reading('bp', { sbp, dbp })).toMatchObject({ status, words, value: `${sbp}/${dbp}` });
  });

  it.each([
    [499, 'normal', null],
    [500, 'warning', 'เลือดออกหลังคลอด 500 มล.'],
    [1000, 'critical', 'เลือดออกหลังคลอด 1,000 มล.'],
  ] as const)('blood loss %s ml → %s', (pphAmountMl, status, words) => {
    expect(reading('pph', { pphAmountMl })).toMatchObject({ status, words });
  });

  it('takes each reading from the last time it was measured', () => {
    const r = vitalReadings([
      vital({ maternalHr: 80, sbp: 120, dbp: 80 }, '2026-12-24T01:00:00Z'),
      vital({ maternalHr: 95 }, '2026-12-24T02:00:00Z'),
    ]);
    expect(r.find((x) => x.key === 'maternalHr')).toMatchObject({
      value: '95',
      measuredAt: '2026-12-24T02:00:00Z',
      history: [80, 95],
    });
    expect(r.find((x) => x.key === 'bp')).toMatchObject({
      value: '120/80',
      measuredAt: '2026-12-24T01:00:00Z',
    });
  });

  it('a reading never taken has no value and no status', () => {
    expect(reading('pph', {})).toMatchObject({ value: null, status: null, words: null });
    expect(vitalReadings([]).every((r) => r.value === null)).toBe(true);
  });
});

describe('patientAttention — the line under the name', () => {
  const at = (
    v: Partial<VitalSignEntry>,
    over: Partial<Parameters<typeof patientAttention>[0]> = {},
  ) =>
    patientAttention({
      laborStatus: 'ACTIVE',
      readings: vitalReadings([vital(v)]),
      cpdScore: null,
      ...over,
    });

  it('names every alarm, in red, and leaves out what is only borderline', () => {
    expect(at({ sbp: 165, dbp: 100, fetalHr: '185', maternalHr: 105 })).toEqual({
      attention: ['ความดันสูงมาก 165/100', 'หัวใจทารกเร็ว 185'],
      attentionTone: 'urgent',
    });
  });

  it('a high CPD score is an alarm while she is still in labour', () => {
    expect(at({}, { cpdScore: 12 })).toEqual({
      attention: ['คะแนน CPD สูง 12'],
      attentionTone: 'urgent',
    });
    expect(at({}, { cpdScore: 12, laborStatus: 'DELIVERED' }).attentionTone).toBe('calm');
  });

  it('borderline readings are amber', () => {
    expect(at({ sbp: 142, dbp: 88 })).toEqual({
      attention: ['ความดันสูง 142/88'],
      attentionTone: 'warn',
    });
  });

  it('says normal only when something was measured', () => {
    expect(at({ sbp: 118, dbp: 76 })).toEqual({
      attention: ['สัญญาณชีพล่าสุดปกติ'],
      attentionTone: 'calm',
    });
    expect(at({})).toEqual({ attention: ['ยังไม่มีบันทึกสัญญาณชีพ'], attentionTone: 'calm' });
  });

  it.each(['DISCHARGED', 'TRANSFERRED'])(
    '%s: old readings are not an alarm any more',
    (laborStatus) => {
      expect(at({ sbp: 165, dbp: 110 }, { laborStatus, cpdScore: 12 })).toEqual({});
    },
  );

  it('bleeding after the birth still is', () => {
    expect(at({ pphAmountMl: 1200 }, { laborStatus: 'DELIVERED' })).toEqual({
      attention: ['เลือดออกหลังคลอด 1,200 มล.'],
      attentionTone: 'urgent',
    });
  });

  describe('with the maternal watch', () => {
    const shock = (level: 'danger' | 'warn' | 'clear', value: number) => ({
      ...makeWatch().shock,
      level,
      value,
      label: `Shock index ${value}`,
    });
    const ordinary = { sbp: 104, dbp: 70, maternalHr: 98 };

    it('is never calm when pulse and pressure are each fine but their ratio is not', () => {
      expect(at(ordinary).attentionTone).toBe('calm');
      expect(at(ordinary, { watch: makeWatch({ shock: shock('warn', 0.94) }) })).toEqual({
        attention: ['Shock index 0.94'],
        attentionTone: 'warn',
      });
      expect(at(ordinary, { watch: makeWatch({ shock: shock('danger', 1.45) }) })).toEqual({
        attention: ['Shock index 1.45'],
        attentionTone: 'urgent',
      });
    });

    it('does not say the same pressure or blood loss twice', () => {
      const watch = makeWatch({
        pih: { ...makeWatch().pih, level: 'danger', label: 'ความดันสูงมาก 165/100' },
        pph: { ...makeWatch().pph, level: 'danger', label: 'เสียเลือด 1,200 มล.' },
      });
      expect(at({ sbp: 165, dbp: 100, pphAmountMl: 1200 }, { watch }).attention).toEqual([
        'ความดันสูงมาก 165/100',
        'เลือดออกหลังคลอด 1,200 มล.',
      ]);
    });

    it('names a high pressure with protein as an alarm, though the pressure alone is amber', () => {
      const watch = makeWatch({
        pih: {
          ...makeWatch().pih,
          level: 'danger',
          label: 'ความดันสูง 145/92',
          reasons: ['โปรตีนในปัสสาวะ +3'],
        },
      });
      expect(at({ sbp: 145, dbp: 92 }, { watch })).toEqual({
        attention: ['ความดันสูง 145/92 โปรตีนในปัสสาวะ +3'],
        attentionTone: 'urgent',
      });
    });

    it('says which reading made MEOWS red, and leaves it out when the reading is already named', () => {
      const meows = {
        ...makeWatch().meows,
        level: 'danger' as const,
        label: 'MEOWS แดง',
        reasons: ['อัตราการหายใจ 32'],
      };
      expect(at(ordinary, { watch: makeWatch({ meows }) }).attention).toEqual([
        'MEOWS แดง อัตราการหายใจ 32',
      ]);
      expect(at({ sbp: 165, dbp: 100 }, { watch: makeWatch({ meows }) }).attention).toEqual([
        'ความดันสูงมาก 165/100',
        'MEOWS แดง อัตราการหายใจ 32',
      ]);
    });

    it('does not repeat in MEOWS the pulse and pressure already named', () => {
      const base = makeWatch();
      const watch = makeWatch({
        shock: { ...base.shock, level: 'danger', label: 'Shock index 1.52', value: 1.52 },
        meows: {
          ...base.meows,
          level: 'danger',
          label: 'MEOWS แดง',
          reasons: ['ความดันตัวบน 84', 'ชีพจร 128', 'อัตราหายใจ 26'],
        },
      });
      expect(at(ordinary, { watch }).attention).toEqual(['Shock index 1.52', 'MEOWS แดง']);
    });
  });
});

const values: ClinicalValues = {
  gravida: 2,
  gaWeeks: 38,
  gaDay: 0,
  ancCount: 8,
  heightCm: 158,
  weightKg: 70,
  weightDiffKg: 12,
  prePregnancyWeightKg: null,
  fundalHeightCm: 33,
  usWeightG: 2900,
  hematocritPct: 36,
};
const row = (over: Partial<ClinicalValues>, key: string) =>
  cpdFactorRows({ ...values, ...over }, null).find((r) => r.key === key)!;

describe('cpdFactorRows', () => {
  it('lists the eight factors with the value HOSxP sent', () => {
    const rows = cpdFactorRows(values, null);
    expect(rows).toHaveLength(8);
    expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
      gravida: '2',
      ancCount: '8',
      gaWeeks: '38',
      heightCm: '158',
      weightDiffKg: '+12',
      fundalHeightCm: '33',
      usWeightG: '2,900',
      hematocritPct: '36',
    });
    expect(rows.every((r) => r.points === null)).toBe(true);
  });

  it.each([
    // A first pregnancy adds points, but is nothing abnormal.
    ['gravida', 1, 'normal'],
    ['heightCm', 149, 'abnormal'],
    ['heightCm', 154, 'borderline'],
    ['heightCm', 155, 'normal'],
    ['weightDiffKg', 21, 'abnormal'],
    ['weightDiffKg', 16, 'borderline'],
    ['weightDiffKg', 15, 'normal'],
    ['fundalHeightCm', 37, 'abnormal'],
    ['fundalHeightCm', 35, 'borderline'],
    ['fundalHeightCm', 27, 'abnormal'],
    ['fundalHeightCm', 34, 'normal'],
    ['usWeightG', 3600, 'abnormal'],
    ['usWeightG', 3200, 'borderline'],
    ['usWeightG', 3000, 'normal'],
    ['hematocritPct', 29, 'abnormal'],
    ['hematocritPct', 32, 'borderline'],
    ['hematocritPct', 33, 'normal'],
    ['ancCount', 3, 'abnormal'],
    ['ancCount', 7, 'borderline'],
    ['ancCount', 8, 'normal'],
    ['gaWeeks', 33, 'abnormal'],
    ['gaWeeks', 36, 'borderline'],
    ['gaWeeks', 41, 'normal'],
    ['gaWeeks', 42, 'abnormal'],
  ] as const)('%s %s → %s', (key, value, severity) => {
    expect(row({ [key]: value }, key).severity).toBe(severity);
  });

  it('says in words what is off', () => {
    expect(row({ gaWeeks: 33 }, 'gaWeeks').note).toBe('ก่อนกำหนดมาก');
    expect(row({ usWeightG: 4100 }, 'usWeightG').note).toBe('ทารกตัวโต');
    expect(row({ hematocritPct: 26 }, 'hematocritPct').note).toBe('ซีดรุนแรง');
    expect(row({ ancCount: 3 }, 'ancCount').note).toBe('ต่ำกว่ามาตรฐาน');
    expect(row({ heightCm: 158 }, 'heightCm').note).toBeUndefined();
  });

  it('works out the gain from both weights when HOSxP sends no difference', () => {
    const r = row({ weightDiffKg: null, prePregnancyWeightKg: 52.5 }, 'weightDiffKg');
    expect(r).toMatchObject({ value: '+17.5', severity: 'borderline', note: 'จาก 52.5 เป็น 70' });
    expect(row({ weightDiffKg: null }, 'weightDiffKg').value).toBeNull();
  });

  it('puts what raises the score first and unknowns last, with the stored points', () => {
    const rows = cpdFactorRows(
      { ...values, gravida: 1, heightCm: 152, hematocritPct: null },
      {
        factors: {
          gravida: 2,
          ancCount: 0,
          gaWeeks: 0,
          heightCm: 1,
          weightDiffKg: 0,
          fundalHeightCm: 0,
          usWeightG: 0,
          hematocritPct: null,
        },
        missingFactors: ['hematocritPct'],
      },
    );
    expect(rows.slice(0, 2).map((r) => [r.key, r.points, r.max])).toEqual([
      ['gravida', 2, 2],
      ['heightCm', 1, 2],
    ]);
    expect(rows.at(-1)).toMatchObject({ key: 'hematocritPct', points: null, value: null });
  });

  it('reads points stored as text', () => {
    const factors = {
      ...Object.fromEntries(Object.keys(values).map((k) => [k, null])),
      gravida: '2',
    };
    const rows = cpdFactorRows(values, { factors: factors as never, missingFactors: [] });
    expect(rows[0]).toMatchObject({ key: 'gravida', points: 2 });
  });
});

describe('admissionFindings', () => {
  const none = {
    bpSystolicAdmit: null,
    bpDiastolicAdmit: null,
    pulseAdmit: null,
    rrAdmit: null,
    temperatureAdmit: null,
    cervicalOpenCmAdmit: null,
    effacementPctAdmit: null,
    stationAdmit: null,
  };
  const fact = (over: object, label: string) =>
    admissionFindings({ ...none, ...over }).find((f) => f.label === label);

  it('is empty when nothing was recorded, and lists only what was', () => {
    expect(admissionFindings(none)).toEqual([]);
    expect(admissionFindings({ ...none, pulseAdmit: 82 }).map((f) => f.label)).toEqual(['ชีพจร']);
  });

  it.each([
    [{ bpSystolicAdmit: 160, bpDiastolicAdmit: 80 }, 'ความดันโลหิต', 'danger', 'สูงมาก'],
    [{ bpSystolicAdmit: 120, bpDiastolicAdmit: 90 }, 'ความดันโลหิต', 'warn', 'สูง'],
    [{ bpSystolicAdmit: 88, bpDiastolicAdmit: 60 }, 'ความดันโลหิต', 'warn', 'ต่ำ'],
    [{ bpSystolicAdmit: 118, bpDiastolicAdmit: 76 }, 'ความดันโลหิต', undefined, undefined],
    [{ pulseAdmit: 120 }, 'ชีพจร', 'danger', 'เร็ว'],
    [{ pulseAdmit: 100 }, 'ชีพจร', 'warn', 'เร็ว'],
    [{ pulseAdmit: 49 }, 'ชีพจร', 'danger', 'ช้า'],
    [{ temperatureAdmit: 38.5 }, 'อุณหภูมิ', 'danger', 'ไข้'],
    [{ temperatureAdmit: 37.5 }, 'อุณหภูมิ', 'warn', 'สูง'],
    [{ temperatureAdmit: 35.4 }, 'อุณหภูมิ', 'danger', 'ต่ำ'],
    [{ cervicalOpenCmAdmit: 8 }, 'ปากมดลูก', 'danger', 'มาถึงใกล้คลอด'],
    [{ cervicalOpenCmAdmit: 4 }, 'ปากมดลูก', 'warn', 'ระยะเร่ง'],
    [{ cervicalOpenCmAdmit: 3 }, 'ปากมดลูก', undefined, 'ระยะแฝง'],
  ] as const)('%j → %s %s %s', (over, label, tone, note) => {
    expect(fact(over, label)).toMatchObject({ label });
    expect(fact(over, label)?.tone).toBe(tone);
    expect(fact(over, label)?.note).toBe(note);
  });

  it('half a blood pressure is shown as half', () => {
    expect(fact({ bpSystolicAdmit: 118 }, 'ความดันโลหิต')?.value).toBe('118/—');
  });

  // The old tile read a missing half as zero and flagged 118/— as low.
  it('a missing half is not judged as if it were zero', () => {
    expect(fact({ bpSystolicAdmit: 118 }, 'ความดันโลหิต')?.tone).toBeUndefined();
    expect(fact({ bpSystolicAdmit: 162 }, 'ความดันโลหิต')?.tone).toBe('danger');
  });
});
