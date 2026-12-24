import type { DownStatus } from '@/config/down-screening';
import type { GlucoseStatus } from '@/config/glucose-screening';
import { describe, expect, it } from 'vitest';
import {
  careGiven,
  gapsInEveryVisit,
  historyFindings,
  journeyAttention,
  readVisits,
  vaccineFacts,
  visitFindings,
  visitGaps,
} from '@/services/journey-findings';
import type { AncVisitEntry, JourneyDetailResponse } from '@/types/api';

const NOW = new Date('2026-12-24T09:00:00Z');
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000).toISOString();

const visit = (over: Partial<AncVisitEntry> = {}): AncVisitEntry => ({
  visitDate: inDays(-10),
  visitNumber: 1,
  hospitalName: 'รพ.พล',
  hcode: '10995',
  gaWeeks: 30,
  fundalHeightCm: null,
  weightKg: 60,
  bpSystolic: 118,
  bpDiastolic: 72,
  fetalHr: 140,
  presentation: null,
  engagement: null,
  passQuality: null,
  urineProtein: 'ปกติ',
  urineGlucose: 'ปกติ',
  hbGDl: 12,
  hctPct: null,
  ttDoseNo: null,
  ironFolicGiven: null,
  calciumGiven: null,
  dangerSigns: null,
  fetalMovementOk: true,
  vaccinesGiven: null,
  urineKetone: null,
  urineCultureResult: null,
  iodineGiven: null,
  multivitaminGiven: null,
  vitaminDIu: null,
  nstResult: null,
  bppScore: null,
  umbilicalDopplerResult: null,
  psychosocialScreen: null,
  ...over,
});
const labels = (v: Partial<AncVisitEntry>) => visitFindings(visit(v)).map((f) => f.label);

describe('readVisits', () => {
  it('puts the oldest visit first, by number when two share a day', () => {
    const day = inDays(-10);
    const read = readVisits([
      visit({ visitDate: inDays(-1), visitNumber: 3 }),
      visit({ visitDate: day, visitNumber: 2 }),
      visit({ visitDate: day, visitNumber: 1 }),
    ]);
    expect(read.map((v) => v.visitNumber)).toEqual([1, 2, 3]);
  });

  // All of these are in the live table.
  it('drops values that cannot be real, so none is ever charted or judged', () => {
    const [v] = readVisits([
      visit({ gaWeeks: -6585, weightKg: 8105, bpSystolic: 0, bpDiastolic: 0, fetalHr: 0 }),
    ]);
    expect(v).toMatchObject({
      gaWeeks: null,
      weightKg: null,
      bpSystolic: null,
      bpDiastolic: null,
      fetalHr: null,
    });
    expect(visitFindings(v)).toEqual([]);
    expect(visitGaps(v)).toContain('ความดันโลหิต');
  });

  it('keeps the half of a pressure that was recorded', () => {
    expect(readVisits([visit({ bpSystolic: 200, bpDiastolic: null })])[0]).toMatchObject({
      bpSystolic: 200,
      bpDiastolic: null,
    });
  });
});

describe('visitFindings', () => {
  it('finds nothing in a normal visit, and says nothing is missing', () => {
    expect(visitFindings(visit())).toEqual([]);
    expect(visitGaps(visit())).toEqual([]);
  });

  it('names a high pressure, and calls it suspected pre-eclampsia with protein', () => {
    expect(labels({ bpSystolic: 145 })).toEqual(['ความดันสูง']);
    expect(labels({ bpSystolic: 200, bpDiastolic: null })).toEqual(['ความดันสูง']);
    expect(labels({ bpSystolic: 145, urineProtein: '+2' })).toEqual([
      'สงสัยครรภ์เป็นพิษ',
      'โปรตีนในปัสสาวะ +2',
    ]);
    expect(visitFindings(visit({ bpSystolic: 134 }))).toEqual([
      { label: 'ความดันค่อนข้างสูง', tone: 'warn' },
    ]);
  });

  it('names what else was off, in words', () => {
    expect(labels({ fetalHr: 172 })).toEqual(['หัวใจทารก 172']);
    expect(labels({ hbGDl: 8.4 })).toEqual(['Hb 8.4']);
    expect(labels({ urineGlucose: '+3' })).toEqual(['น้ำตาลในปัสสาวะ +3']);
    expect(labels({ fetalMovementOk: false })).toEqual(['ลูกดิ้นน้อยลง']);
    expect(labels({ dangerSigns: ['severe_headache', 'something_new'] })).toEqual([
      'ปวดศีรษะรุนแรง',
      'something_new',
    ]);
  });

  it('grades the haemoglobin: red below 9, amber below 11', () => {
    expect(visitFindings(visit({ hbGDl: 8.9 }))[0].tone).toBe('danger');
    expect(visitFindings(visit({ hbGDl: 10.9 }))[0].tone).toBe('warn');
  });

  it('lists what was not recorded', () => {
    const empty = visit({
      bpSystolic: null,
      bpDiastolic: null,
      fetalHr: null,
      hbGDl: null,
      urineProtein: null,
      fetalMovementOk: null,
    });
    expect(visitGaps(empty)).toEqual(['ความดันโลหิต', 'ชีพจรทารก', 'Hb', 'โปรตีนในปัสสาวะ', 'การดิ้น']);
  });
});

describe('gapsInEveryVisit', () => {
  it('names only what no visit has', () => {
    expect(gapsInEveryVisit([])).toEqual([]);
    expect(
      gapsInEveryVisit([
        visit({ fetalMovementOk: null, hbGDl: null }),
        visit({ fetalMovementOk: null }),
      ]),
    ).toEqual(['การดิ้น']);
  });

  it('leaves out visits at another facility: HOSxP never holds what was checked there', () => {
    const elsewhere = visit({ recordedElsewhere: true, bpSystolic: null, bpDiastolic: null });
    expect(gapsInEveryVisit([visit({ hbGDl: null }), elsewhere])).toEqual(['Hb']);
    expect(gapsInEveryVisit([elsewhere])).toEqual([]);
  });
});

describe('careGiven', () => {
  it('lists what was given, and nothing for a record that is silent', () => {
    expect(careGiven(visit())).toEqual([]);
    expect(careGiven(visit({ ironFolicGiven: false }))).toEqual([]);
    expect(careGiven(visit({ ironFolicGiven: true, calciumGiven: true }))).toEqual([
      'ธาตุเหล็กและโฟลิก',
      'แคลเซียม',
    ]);
  });
});

describe('journeyAttention', () => {
  const none = { level: 'clear', label: '', reasons: [], missing: [], at: null } as const;
  type Watch = NonNullable<JourneyDetailResponse['watch']>;
  const watch = (pih: Partial<Watch['pih']>): Watch => ({
    pih: { ...none, reasons: [], missing: [], ...pih },
    pph: { ...none, reasons: [], missing: [] },
  });
  const say = (
    over: Partial<{ careStage: string; edc: string | null; lastAncDate: string | null }> = {},
    w: Watch | null = watch({}),
    visits: AncVisitEntry[] = [visit()],
  ) =>
    journeyAttention({
      journey: { careStage: 'PREGNANCY', edc: inDays(60), lastAncDate: inDays(-10), ...over },
      visits,
      watch: w,
      now: NOW,
    });

  it('names high blood sugar and a high-risk Down result', () => {
    const glucose = { reasons: [], gct: null, ogtt: null, riskFactors: [] };
    const say = (status: GlucoseStatus, down: DownStatus | null) =>
      journeyAttention({
        journey: { careStage: 'PREGNANCY', edc: inDays(60), lastAncDate: inDays(-10) },
        visits: [visit()],
        watch: watch({}),
        screening: { glucose: { ...glucose, status }, down: down && { status: down, tests: [] } },
        now: NOW,
      });
    expect(say('diabetes', 'high_risk')).toEqual({
      attention: ['น้ำตาลในเลือดสูงขณะตั้งครรภ์', 'ดาวน์ซินโดรม เสี่ยงสูง'],
      attentionTone: 'warn',
    });
    expect(say('needs_ogtt', null).attention).toEqual(['GCT สูง ยังไม่มีผล OGTT']);
    // Most women have no result yet: the card says so, the header does not nag.
    expect(say('needs_test', 'no_result').attentionTone).toBe('calm');
  });

  it('leads with a dangerous pressure, in red', () => {
    expect(say({}, watch({ level: 'danger', label: 'ความดันสูงมาก 170/112' }))).toEqual({
      attention: ['ความดันสูงมาก 170/112'],
      attentionTone: 'urgent',
    });
  });

  it('adds what the last visit found, without saying the pressure twice', () => {
    const last = visit({ bpSystolic: 170, bpDiastolic: 112, fetalHr: 172 });
    expect(
      say({}, watch({ level: 'danger', label: 'ความดันสูงมาก 170/112' }), [last]).attention,
    ).toEqual(['ความดันสูงมาก 170/112', 'หัวใจทารก 172']);
  });

  // An old finding that a later visit settled is history.
  it('ignores findings from earlier visits', () => {
    const early = visit({ visitDate: inDays(-40), fetalHr: 172 });
    expect(say({}, watch({}), [early, visit()]).attentionTone).toBe('calm');
  });

  it('counts days past the due date by the Thai calendar', () => {
    expect(say({ edc: inDays(-3) })).toEqual({
      attention: ['เลยกำหนดคลอด 3 วัน'],
      attentionTone: 'warn',
    });
    // Due today is not overdue, whatever the hour.
    expect(say({ edc: '2026-12-23T17:00:00.000Z' }).attentionTone).toBe('calm');
  });

  it("says how long she has not been seen, on the board's own terms", () => {
    expect(say({ lastAncDate: inDays(-40) }).attention).toEqual(['ห่างนัด 40 วัน']);
    expect(say({ lastAncDate: inDays(-55) }).attention).toEqual(['ใกล้หลุดติดตาม 55 วัน']);
    expect(say({ lastAncDate: inDays(-20) }).attentionTone).toBe('calm');
  });

  it('otherwise states the last pressure, and never that all is well', () => {
    expect(say()).toEqual({ attention: ['ความดันครั้งล่าสุด 118/72'], attentionTone: 'calm' });
    const unread = visit({ bpSystolic: null, bpDiastolic: null });
    expect(say({}, null, [unread]).attention).toEqual(['ยังไม่มีบันทึกความดันโลหิต']);
    expect(say({ lastAncDate: null }, null, []).attention).toEqual(['ยังไม่มีบันทึกการตรวจครรภ์']);
  });

  it('has nothing to raise once the pregnancy is over', () => {
    expect(say({ careStage: 'DELIVERED', edc: inDays(-90), lastAncDate: inDays(-100) })).toEqual(
      {},
    );
  });
});

describe('historyFindings', () => {
  const none = {} as JourneyDetailResponse['journey'];

  it('lists only what the hospital recorded', () => {
    expect(historyFindings(none)).toEqual([]);
    expect(
      historyFindings({
        ...none,
        priorPeDvt: true,
        severeLungDisease: false,
        proteinuria24hMg: 350,
        creatinineMgDl: 0.8,
      }),
    ).toEqual([
      { label: 'เคยมี PE/DVT', tone: 'danger' },
      { label: 'โปรตีนปัสสาวะ 24 ชม. 350 mg', tone: 'danger' },
      { label: 'Creatinine 0.8 mg/dL', tone: 'neutral' },
    ]);
  });

  it.each([
    ['HB_H', 'Hb H disease'],
    ['BETA_THAL_MAJOR', 'β-thalassemia major'],
    ['BETA_THAL_HB_E', 'β-thalassemia / Hb E'],
  ] as const)('warns against iron for %s', (thalassemiaType, name) => {
    expect(historyFindings({ ...none, thalassemiaType })[0]).toEqual({
      label: `ห้ามให้ธาตุเหล็ก (${name})`,
      tone: 'danger',
    });
  });

  it('does not warn a carrier against iron', () => {
    expect(historyFindings({ ...none, thalassemiaType: 'TRAIT' })).toEqual([]);
  });
});

describe('vaccineFacts', () => {
  it('gives the last dose and its week, and what has no record', () => {
    const { given, missing } = vaccineFacts([
      visit({ ttDoseNo: 1 }),
      visit({ vaccinesGiven: [{ type: 'TDAP', dose: 1, givenAtGa: 28 }], ttDoseNo: 2 }),
    ]);
    expect(given).toEqual([
      { name: 'Tdap', detail: 'เมื่อ 28 สัปดาห์' },
      { name: 'บาดทะยัก (TT)', detail: 'เข็มที่ 2' },
    ]);
    expect(missing).toEqual(['ไข้หวัดใหญ่', 'COVID-19']);
  });
});
