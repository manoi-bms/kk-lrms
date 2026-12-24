// Diabetes in pregnancy: every limit, week and Thai label. Source: คู่มือการฝากครรภ์
// สำหรับบุคลากรสาธารณสุข, Department of Health 2565, pages 37-39; HOSxP uses the
// same limits. Display only: it feeds no risk level, CPD score or LINE alert.
// Awaiting obstetric sign-off (docs/superpowers/specs/2026-10-11-ui-redesign-owner-signoff.md).
import type { StatusTone } from '@/config/status-tone';

/** 50 g GCT, mg/dL after 1 hour: a raised one needs an OGTT, 200 is diabetes. */
export const GCT_MG_DL = { raised: 140, diabetes: 200 } as const;

export const OGTT_SAMPLES = ['fasting', 'h1', 'h2', 'h3'] as const;
export type OgttSample = (typeof OGTT_SAMPLES)[number];
export const OGTT_SAMPLE_TH: Record<OgttSample, string> = {
  fasting: 'ก่อนดื่ม',
  h1: '1 ชม.',
  h2: '2 ชม.',
  h3: '3 ชม.',
};

/** Carpenter & Coustan, 100 g: diabetes from two samples at or above. */
export const OGTT_100G_MG_DL: Record<OgttSample, number> = { fasting: 95, h1: 180, h2: 155, h3: 140 };
export const OGTT_100G_NEEDED = 2;
/** IADPSG, 75 g: diabetes from one. Hospital records do not say which was given;
 *  only the 100 g test has a third hour. */
export const OGTT_75G_MG_DL = { fasting: 92, h1: 180, h2: 153 } as const;
/** A fasting sugar that is diabetes by itself. */
export const FASTING_DIABETES_MG_DL = 126;

/** Everyone is tested here, and an earlier normal result has to be repeated. */
export const GLUCOSE_SCREEN_WEEKS = { from: 24, to: 28 } as const;
export const GLUCOSE_WINDOW_TH = `${GLUCOSE_SCREEN_WEEKS.from}-${GLUCOSE_SCREEN_WEEKS.to} สัปดาห์`;

export const GDM_RISK_AGE_YEARS = 35;

/** Provincial risk items (person_anc_classifying_item_id) in the manual's list. */
export const GDM_RISK_ITEMS: Readonly<Record<number, string>> = {
  4: 'เคยคลอดบุตรหนักเกิน 4 กก.',
  13: 'ความดันโลหิตสูง',
};
export const DIABETES_ITEM_ID = 14;

/** gdm_risk_factors_json, from hospitals that use the webhook. */
export const GDM_RECORDED_FACTOR_TH: Readonly<Record<string, string>> = {
  bmi_over_30: 'BMI มากกว่า 30',
  first_degree_dm: 'ญาติสายตรงเป็นเบาหวาน',
  pcos: 'PCOS',
  prior_macrosomia: 'เคยคลอดทารกตัวโต',
  steroid_use: 'ใช้สเตียรอยด์',
  prior_igm: 'เคยมีน้ำตาลผิดปกติ',
};

/** In the manual's list, but no hospital sends them: silence is not "no". */
export const GDM_RISK_NOT_SENT_TH = 'BMI ญาติเป็นเบาหวาน ไขมันในเลือด เคยเป็นเบาหวานขณะตั้งครรภ์ และ PCOS';

/** Worst first. `unknown` ranks above `clear`: missing data is not an all-clear. */
export const GLUCOSE_STATUSES = [
  'diabetes',
  'needs_ogtt',
  'needs_review',
  'needs_test',
  'unknown',
  'not_due',
  'clear',
] as const;
export type GlucoseStatus = (typeof GLUCOSE_STATUSES)[number];

export const GLUCOSE_STATUS_TH: Record<GlucoseStatus, string> = {
  diabetes: 'น้ำตาลในเลือดสูงขณะตั้งครรภ์',
  needs_ogtt: 'GCT สูง ยังไม่มีผล OGTT',
  needs_review: 'ผลน้ำตาลสูงบางค่า ยังสรุปไม่ได้',
  needs_test: 'ยังไม่มีผลตรวจน้ำตาล',
  unknown: 'ไม่มีผลตรวจน้ำตาลในระบบ',
  not_due: `ยังไม่ถึงช่วงตรวจ ${GLUCOSE_WINDOW_TH}`,
  // Not "normal": the results sent so far do not reach a limit.
  clear: 'ผลน้ำตาลไม่ถึงเกณฑ์เบาหวาน',
};

/** Statuses somebody has to act on for this woman. */
export const GLUCOSE_ACT_ON: readonly GlucoseStatus[] = ['diabetes', 'needs_ogtt', 'needs_review'];

export const GLUCOSE_STATUS_TONE: Record<GlucoseStatus, StatusTone> = {
  diabetes: 'danger',
  needs_ogtt: 'warn',
  needs_review: 'warn',
  needs_test: 'neutral',
  unknown: 'neutral',
  not_due: 'neutral',
  clear: 'neutral',
};

export const SCREENING_SOURCE_TH = 'เกณฑ์คู่มือฝากครรภ์ กรมอนามัย 2565 รอสูติแพทย์ยืนยัน';
export const SCREENING_UNREAD_TH =
  'โหลดผลคัดกรองไม่สำเร็จ ให้ดูผลในรายการผลแล็บหรือใน HOSxP ระบบจะลองใหม่ให้เองในรอบถัดไป';
