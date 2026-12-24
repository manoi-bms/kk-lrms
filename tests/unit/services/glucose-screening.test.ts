// Diabetes screening in pregnancy, judged as the Department of Health manual
// (2565, pages 37-39) says. A result that is missing, partly done or of unknown
// hour is never read as "no diabetes".
import { describe, expect, it } from 'vitest';
import {
  evaluateGlucose,
  type GlucoseInput,
  type GlucoseReading,
} from '@/services/glucose-screening';
import type { GlucoseScreenTest } from '@/config/anc-lab-canon';

const DAY = '2026-10-01';
const reading = (test: GlucoseScreenTest, value: number, over: Partial<GlucoseReading> = {}) => ({
  test,
  value,
  date: DAY,
  week: 26,
  ...over,
});
const gct = (value: number, over: Partial<GlucoseReading> = {}) => reading('GST', value, over);
/** Fasting, 1, 2 and 3 hours; null leaves one out. */
const ogtt = (values: (number | null)[], over: Partial<GlucoseReading> = {}) =>
  (['OGTT_FASTING', 'OGTT_1H', 'OGTT_2H', 'OGTT_3H'] as const).flatMap((test, i) =>
    values[i] == null ? [] : [reading(test, values[i], over)],
  );
const judge = (over: Partial<GlucoseInput> = {}) =>
  evaluateGlucose({
    readings: [],
    ancLabels: [],
    age: 27,
    urineSugar: [],
    recordedFactors: [],
    ogttResult: null,
    gaWeeks: 30,
    pregnant: true,
    ...over,
  });

describe('GCT 50 g', () => {
  it.each([
    [139, 'clear', 'clear'],
    [140, 'needs_ogtt', 'raised'],
    [199, 'needs_ogtt', 'raised'],
    [200, 'diabetes', 'diabetes'],
  ])('%i mg/dL makes her %s', (value, status, grade) => {
    const s = judge({ readings: [gct(value)] });
    expect(s.status).toBe(status);
    expect(s.gct).toMatchObject({ value, date: DAY, week: 26, grade });
  });

  it('goes by the newest one', () => {
    const early = gct(150, { date: '2026-07-01', week: 13 });
    expect(judge({ readings: [early, gct(120)] })).toMatchObject({
      status: 'clear',
      gct: { value: 120 },
    });
  });

  it('is settled by an OGTT on the same day or later, not by an earlier one', () => {
    const normal = [90, 170, 140, 120];
    const later = { date: '2026-10-08', week: 27 };
    const earlier = { date: '2026-07-01', week: 13 };
    expect(judge({ readings: [gct(150), ...ogtt(normal, later)] }).status).toBe('clear');
    expect(judge({ readings: [gct(150), ...ogtt(normal, earlier)] }).status).toBe('needs_ogtt');
  });
});

describe('OGTT', () => {
  it.each([
    ['two values at the 100 g limits', [95, 180, 100, 100], 'diabetes'],
    ['one value above them', [94, 185, 154, 139], 'clear'],
    ['none', [80, 150, 120, 100], 'clear'],
    ['two values with the others missing', [null, 190, 160, null], 'diabetes'],
    ['a fasting sugar of 126, whatever the rest', [126, 100, 100, 100], 'diabetes'],
    // The missing sample could make it two, or it was a 75 g test.
    ['one value with a sample missing', [80, 185, 120, null], 'needs_review'],
    ['one value at a 75 g limit and no third hour', [92, 150, 120, null], 'needs_review'],
    ['nothing high and no third hour', [80, 150, 120, null], 'clear'],
  ])('%s', (_, values, status) => {
    expect(judge({ readings: ogtt(values) }).status).toBe(status);
  });

  it('shows the samples, and which reached the limit', () => {
    expect(judge({ readings: ogtt([95, 180, 100, 100]) }).ogtt).toMatchObject({
      date: DAY,
      week: 26,
      values: { fasting: 95, h1: 180, h2: 100, h3: 100 },
      raised: ['fasting', 'h1'],
      verdict: 'diabetes',
    });
  });

  it('judges one day at a time: samples weeks apart are not one test', () => {
    const readings = [
      ...ogtt([96, null, null, null], { date: '2026-07-01', week: 13 }),
      ...ogtt([80, 185, 120, 100]),
    ];
    expect(judge({ readings }).status).toBe('clear');
  });

  it('keeps an earlier diagnosis after a later normal test', () => {
    const readings = [
      ...ogtt([100, 190, 160, 120], { date: '2026-07-01', week: 13 }),
      ...ogtt([80, 150, 120, 100]),
    ];
    const s = judge({ readings });
    expect(s.status).toBe('diabetes');
    expect(s.ogtt).toMatchObject({ date: '2026-07-01', verdict: 'diabetes' });
  });

  it('does not judge samples whose hour nobody wrote down', () => {
    const readings = [90, 170, 160].map((v) => reading('OGTT_UNSPECIFIED', v));
    const s = judge({ readings });
    expect(s.status).toBe('needs_review');
    expect(s.reasons.join(' ')).toContain('ไม่ทราบเวลาที่เจาะ');
  });

  // The card shows the 100 g limits once two of them are met.
  it('counts only the samples over the limits that made it diabetes', () => {
    const s = judge({ readings: ogtt([93, 190, 160, null]) });
    expect(s).toMatchObject({ status: 'diabetes', ogtt: { raised: ['h1', 'h2'] } });
    expect(s.reasons).toContain('OGTT ถึงเกณฑ์ 2 ค่า');
  });

  it('a fasting sugar alone is not a screen, and a raised one needs a look', () => {
    expect(judge({ readings: ogtt([85]) }).status).toBe('needs_test');
    expect(judge({ readings: ogtt([95]) }).status).toBe('needs_review');
    expect(judge({ readings: ogtt([130]) }).status).toBe('diabetes');
  });
});

describe('what the hospital recorded', () => {
  it('counts recorded diabetes, by its whole label', () => {
    expect(judge({ ancLabels: ['เบาหวาน'] })).toMatchObject({
      status: 'diabetes',
      reasons: ['โรงพยาบาลบันทึกว่าเป็นเบาหวาน'],
    });
    expect(judge({ ancLabels: ['ไม่เป็นเบาหวาน'] }).status).toBe('needs_test');
  });

  it('takes a graded OGTT from hospitals that send one', () => {
    expect(judge({ ogttResult: 'ABNORMAL' }).status).toBe('diabetes');
    expect(judge({ ogttResult: 'NORMAL' }).status).toBe('clear');
    expect(judge({ ogttResult: 'PENDING' }).status).toBe('needs_test');
  });
});

describe('who still needs a test', () => {
  const early = gct(110, { date: '2026-07-01', week: 13 });

  it.each([
    ['from week 24 with no result', { gaWeeks: 24 }, 'needs_test'],
    ['before week 24 with no risk factor', { gaWeeks: 23 }, 'not_due'],
    ['before week 24 with one', { gaWeeks: 12, age: 35 }, 'needs_test'],
    ['before week 24, at risk and tested', { gaWeeks: 20, age: 35, readings: [early] }, 'not_due'],
    ['a normal early test has to be repeated', { gaWeeks: 26, readings: [early] }, 'needs_test'],
    ['week unknown', { gaWeeks: null }, 'unknown'],
  ])('%s', (_, over, status) => {
    expect(judge(over).status).toBe(status);
  });

  it('says why', () => {
    expect(judge({ gaWeeks: 26, readings: [early] }).reasons).toEqual([
      'ผลล่าสุดตรวจเมื่อ 13 สัปดาห์ ต้องตรวจซ้ำช่วง 24-28 สัปดาห์',
    ]);
    expect(judge({ gaWeeks: 12, age: 38 }).reasons).toEqual([
      'มีปัจจัยเสี่ยง ควรตรวจตั้งแต่ฝากครรภ์ครั้งแรก',
    ]);
  });

  it('asks for nothing once the pregnancy is over', () => {
    expect(judge({ pregnant: false }).status).toBe('unknown');
    expect(judge({ pregnant: false, readings: [gct(150)] }).status).toBe('unknown');
    expect(judge({ pregnant: false, readings: [gct(210)] }).status).toBe('diabetes');
  });
});

describe('risk factors for diabetes', () => {
  const factors = (over: Partial<GlucoseInput>) => judge(over).riskFactors;

  it('reads the ones hospitals record', () => {
    expect(factors({ age: 34 })).toEqual([]);
    expect(factors({ age: 35 })).toEqual(['อายุ 35 ปีขึ้นไป']);
    expect(factors({ ancLabels: ['เคยคลอดบุตรน้ำหนัก > 4,000 กรัม'] })).toEqual([
      'เคยคลอดบุตรหนักเกิน 4 กก.',
    ]);
    expect(factors({ ancLabels: ['ความดัน Diastolic > 90 mmHg'] })).toEqual(['ความดันโลหิตสูง']);
    expect(factors({ recordedFactors: ['first_degree_dm'] })).toEqual(['ญาติสายตรงเป็นเบาหวาน']);
  });

  it("counts a hospital's own risk item about diabetes, without repeating its wording", () => {
    const own = 'เสี่ยงเบาหวานขณะตั้งครรภ์ (GDM) ตรวจ GCT ตั้งแต่ฝากครรภ์ครั้งแรก';
    expect(factors({ ancLabels: [own, 'รายการเสี่ยงรหัส 20', 'BMI เกิน 30'] })).toEqual([
      'โรงพยาบาลระบุรายการเสี่ยงเรื่องเบาหวาน',
    ]);
    // Recorded risk is not recorded diabetes.
    expect(judge({ ancLabels: [own] }).status).toBe('needs_test');
  });

  it.each([
    [['+3'], true],
    [['+4', 'ปกติ'], true],
    [['+1', '+1'], true],
    [['+1'], false],
    [['Trace', 'Trace'], false],
    [['ปกติ', null], false],
  ])('urine sugar %j', (urineSugar, at_risk) => {
    expect(factors({ urineSugar })).toEqual(at_risk ? ['พบน้ำตาลในปัสสาวะ'] : []);
  });
});
