// Diabetes screening for one pregnancy: her GCT, her OGTT, her risk factors and
// where that leaves her. Pure and client-safe; limits are in config/glucose-screening.ts.
//
// A test only clears her when it was complete. A missing sample, an unknown hour
// or no result at all is said to be so, never read as "no diabetes".
import {
  ancClassifyingLabel,
  ANC_CLASSIFYING_CANON,
  isHospitalAncLabel,
} from '@/config/anc-classifying-canon';
import type { GlucoseScreenTest } from '@/config/anc-lab-canon';
import {
  DIABETES_ITEM_ID,
  FASTING_DIABETES_MG_DL,
  GCT_MG_DL,
  GDM_RECORDED_FACTOR_TH,
  GDM_RISK_AGE_YEARS,
  GDM_RISK_ITEMS,
  GLUCOSE_SCREEN_WEEKS,
  GLUCOSE_WINDOW_TH,
  OGTT_100G_MG_DL,
  OGTT_100G_NEEDED,
  OGTT_75G_MG_DL,
  OGTT_SAMPLES,
  type GlucoseStatus,
  type OgttSample,
} from '@/config/glucose-screening';
import { normalizeProteinuriaGrade } from '@/services/maternal-screening';

export interface GlucoseReading {
  test: GlucoseScreenTest;
  /** mg/dL. */
  value: number;
  /** Day the sample was taken, YYYY-MM-DD. */
  date: string;
  /** Her week that day; null when it cannot be worked out. */
  week: number | null;
}

export interface GlucoseInput {
  readings: readonly GlucoseReading[];
  /** Labels of her latest ANC risk screening. */
  ancLabels: readonly string[];
  age: number | null;
  /** The urine sugar of each visit, as the hospital wrote it. */
  urineSugar: readonly (string | null)[];
  /** Codes from gdm_risk_factors_json. */
  recordedFactors: readonly string[];
  /** Graded result, only from hospitals that send one: NORMAL, ABNORMAL, PENDING. */
  ogttResult: string | null;
  gaWeeks: number | null;
  pregnant: boolean;
}

export interface GctResult extends Omit<GlucoseReading, 'test'> {
  grade: 'clear' | 'raised' | 'diabetes';
}

export interface OgttResult {
  date: string;
  week: number | null;
  values: Partial<Record<OgttSample, number>>;
  /** Samples at or above the limit they are judged by. */
  raised: OgttSample[];
  /** Values whose hour nobody recorded. */
  unlabelled: number[];
  verdict: 'diabetes' | 'clear' | 'incomplete';
}

export interface GlucoseScreening {
  status: GlucoseStatus;
  /** Why she is at that status, in Thai. */
  reasons: string[];
  /** Newest GCT. */
  gct: GctResult | null;
  /** The OGTT that decides, or the newest one. */
  ogtt: OgttResult | null;
  riskFactors: string[];
}

const SAMPLE_OF: Partial<Record<GlucoseScreenTest, OgttSample>> = {
  OGTT_FASTING: 'fasting',
  OGTT_1H: 'h1',
  OGTT_2H: 'h2',
  OGTT_3H: 'h3',
};
const DIABETES_LABEL = ancClassifyingLabel(DIABETES_ITEM_ID);
const RISK_BY_LABEL = new Map(
  ANC_CLASSIFYING_CANON.flatMap(({ id, labelTh }) =>
    GDM_RISK_ITEMS[id] ? [[labelTh, GDM_RISK_ITEMS[id]] as const] : [],
  ),
);

// ---------------------------------------------------------------------- tests

function newestGct(readings: readonly GlucoseReading[]): GctResult | null {
  const newest = readings
    .filter((r) => r.test === 'GST')
    .reduce<GlucoseReading | null>(
      // Two on one day is one test sent twice; the higher keeps her in view.
      (a, b) => (!a || b.date > a.date || (b.date === a.date && b.value > a.value) ? b : a),
      null,
    );
  if (!newest) return null;
  const { value, date, week } = newest;
  const grade =
    value >= GCT_MG_DL.diabetes ? 'diabetes' : value >= GCT_MG_DL.raised ? 'raised' : 'clear';
  return { value, date, week, grade };
}

function judgeOgtt(
  date: string,
  week: number | null,
  values: OgttResult['values'],
  unlabelled: number[],
): OgttResult {
  const over100 = OGTT_SAMPLES.filter((s) => (values[s] ?? 0) >= OGTT_100G_MG_DL[s]);
  const over75 = (['fasting', 'h1', 'h2'] as const).filter(
    (s) => (values[s] ?? 0) >= OGTT_75G_MG_DL[s],
  );
  const missing = OGTT_SAMPLES.filter((s) => values[s] === undefined).length;
  // Without a third hour it may have been the 75 g test, where one is enough.
  const may75 = values.h3 === undefined;
  const diabetes =
    over100.length >= OGTT_100G_NEEDED || (values.fasting ?? 0) >= FASTING_DIABETES_MG_DL;
  const raised =
    may75 && !diabetes
      ? OGTT_SAMPLES.filter((s) => [...over100, ...over75].includes(s))
      : over100;
  const open =
    unlabelled.length > 0 ||
    over100.length + missing >= OGTT_100G_NEEDED ||
    (may75 && over75.length > 0);
  const verdict = diabetes ? 'diabetes' : open ? 'incomplete' : 'clear';
  return { date, week, values, raised, unlabelled, verdict };
}

/** One result per day, newest first: samples weeks apart are not one test. */
function ogttByDay(readings: readonly GlucoseReading[]): OgttResult[] {
  const days = new Map<string, GlucoseReading[]>();
  for (const r of readings) {
    if (r.test !== 'GST') days.set(r.date, [...(days.get(r.date) ?? []), r]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, taken]) => {
      const values: OgttResult['values'] = {};
      const unlabelled: number[] = [];
      for (const { test, value } of taken) {
        const sample = SAMPLE_OF[test];
        if (sample) values[sample] = Math.max(value, values[sample] ?? 0);
        else unlabelled.push(value);
      }
      return judgeOgtt(date, taken[0].week, values, unlabelled);
    });
}

/** A fasting sugar below every limit, taken by itself, says nothing either way. */
const saysSomething = (o: OgttResult) =>
  o.verdict !== 'incomplete' ||
  o.raised.length > 0 ||
  o.unlabelled.length > 0 ||
  o.values.h1 !== undefined ||
  o.values.h2 !== undefined;

// --------------------------------------------------------------- risk factors

/** Persistent, or 3+ and above once, as the manual puts it. */
function hasGlucosuria(urineSugar: readonly (string | null)[]): boolean {
  const grades = urineSugar.map(normalizeProteinuriaGrade);
  const heavy = grades.some((g) => g === 'THREE_PLUS' || g === 'FOUR_PLUS');
  return heavy || grades.filter((g) => g === 'ONE_PLUS' || g === 'TWO_PLUS').length >= 2;
}

function riskFactorsOf(input: GlucoseInput): string[] {
  const found = [
    ...((input.age ?? 0) >= GDM_RISK_AGE_YEARS ? [`อายุ ${GDM_RISK_AGE_YEARS} ปีขึ้นไป`] : []),
    ...input.ancLabels.flatMap((l) => RISK_BY_LABEL.get(l) ?? []),
    ...input.recordedFactors.map((f) => GDM_RECORDED_FACTOR_TH[f] ?? f),
    ...(hasGlucosuria(input.urineSugar) ? ['พบน้ำตาลในปัสสาวะ'] : []),
    // Said, not quoted: a hospital's own wording is only for those who may read it.
    ...(input.ancLabels.some((l) => isHospitalAncLabel(l) && /เบาหวาน|\bgdm\b/i.test(l))
      ? ['โรงพยาบาลระบุรายการเสี่ยงเรื่องเบาหวาน']
      : []),
  ];
  return [...new Set(found)];
}

// ------------------------------------------------------------------- together

const mgDl = (value: number) => `${value} mg/dL`;

function diabetesReasons(
  input: GlucoseInput,
  gcts: readonly GlucoseReading[],
  ogtt: OgttResult | undefined,
): string[] {
  const highGct = gcts.filter((r) => r.value >= GCT_MG_DL.diabetes).map((r) => r.value);
  const fasting = ogtt?.values.fasting ?? 0;
  return [
    ...(input.ancLabels.includes(DIABETES_LABEL) ? ['โรงพยาบาลบันทึกว่าเป็นเบาหวาน'] : []),
    ...(highGct.length > 0 ? [`GCT ${mgDl(Math.max(...highGct))}`] : []),
    ...(ogtt && ogtt.raised.length >= OGTT_100G_NEEDED
      ? [`OGTT ถึงเกณฑ์ ${ogtt.raised.length} ค่า`]
      : []),
    ...(fasting >= FASTING_DIABETES_MG_DL ? [`น้ำตาลหลังอดอาหาร ${mgDl(fasting)}`] : []),
    ...(input.ogttResult === 'ABNORMAL' ? ['โรงพยาบาลส่งผล OGTT ว่าผิดปกติ'] : []),
  ];
}

function doubtOf(o: OgttResult): string {
  if (o.unlabelled.length > 0) return 'มีผล OGTT ที่ไม่ทราบเวลาที่เจาะ';
  return o.raised.length > 0
    ? 'ผล OGTT ไม่ครบชุด และมีค่าที่ถึงเกณฑ์แล้ว'
    : 'ผล OGTT ไม่ครบชุด';
}

export function evaluateGlucose(input: GlucoseInput): GlucoseScreening {
  const gct = newestGct(input.readings);
  const days = ogttByDay(input.readings);
  const telling = days.filter(saysSomething);
  const positive = days.find((o) => o.verdict === 'diabetes');
  const riskFactors = riskFactorsOf(input);
  const result = (status: GlucoseStatus, ...reasons: string[]): GlucoseScreening => ({
    status,
    reasons,
    gct,
    ogtt: positive ?? telling[0] ?? days[0] ?? null,
    riskFactors,
  });

  const diabetes = diabetesReasons(
    input,
    input.readings.filter((r) => r.test === 'GST'),
    positive,
  );
  if (diabetes.length > 0) return result('diabetes', ...diabetes);

  const gctOpen =
    gct?.grade === 'raised' && !days.some((o) => o.verdict === 'clear' && o.date >= gct.date);
  const newest = telling[0];
  const doubtful = newest?.verdict === 'incomplete' && newest.date >= (gct?.date ?? '');
  if (input.pregnant && doubtful) return result('needs_review', doubtOf(newest));
  if (input.pregnant && gctOpen) return result('needs_ogtt', `GCT ${mgDl(gct.value)}`);

  const complete = [
    ...(gct?.grade === 'clear' ? [gct] : []),
    ...days.filter((o) => o.verdict === 'clear'),
  ];
  const weeks = complete.map((t) => t.week).filter((w): w is number => w !== null);
  const lastWeek = weeks.length > 0 ? Math.max(...weeks) : null;
  const { from, to } = GLUCOSE_SCREEN_WEEKS;
  const ga = input.gaWeeks;
  if (input.ogttResult === 'NORMAL' || (lastWeek !== null && lastWeek >= from)) {
    return result('clear');
  }
  if (!input.pregnant || ga === null) return result(complete.length > 0 ? 'clear' : 'unknown');
  if (ga >= from) {
    if (lastWeek !== null) {
      return result(
        'needs_test',
        `ผลล่าสุดตรวจเมื่อ ${lastWeek} สัปดาห์ ต้องตรวจซ้ำช่วง ${GLUCOSE_WINDOW_TH}`,
      );
    }
    const late = ga > to;
    return result('needs_test', `${late ? 'เลย' : 'ถึง'}ช่วงตรวจ ${GLUCOSE_WINDOW_TH} แล้ว`);
  }
  return riskFactors.length > 0 && complete.length === 0
    ? result('needs_test', 'มีปัจจัยเสี่ยง ควรตรวจตั้งแต่ฝากครรภ์ครั้งแรก')
    : result('not_due');
}

