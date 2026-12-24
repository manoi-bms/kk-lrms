// Maternal watch: every threshold, factor and Thai label behind the PIH, PPH,
// shock index and MEOWS displays. PROVISIONAL until obstetric sign-off (item 11
// of docs/superpowers/specs/2026-10-11-ui-redesign-owner-signoff.md); display
// only, so nothing here may feed the ANC risk level, CPD or LINE alerts.
// Design and sources: docs/superpowers/specs/2026-12-24-maternal-watch-design.md
import type { StatusTone } from '@/config/status-tone';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';

export type WatchKey = 'shock' | 'pih' | 'pph' | 'meows';

/** Worst first. `unknown` ranks above `clear`: missing data is not an all-clear. */
export const WATCH_LEVELS = ['danger', 'warn', 'risk_high', 'risk', 'unknown', 'clear'] as const;
export type WatchLevel = (typeof WATCH_LEVELS)[number];

export const WATCH_NAME_TH: Record<WatchKey, string> = {
  shock: 'Shock index',
  pih: 'ความดันสูง PIH',
  pph: 'ตกเลือด PPH',
  meows: 'สัญญาณชีพ MEOWS',
};

export const WATCH_LEVEL_TONE: Record<WatchLevel, StatusTone> = {
  danger: 'danger',
  warn: 'warn',
  risk_high: 'warn',
  risk: 'neutral',
  unknown: 'neutral',
  // Never the green tone: these rules are not approved, and a score built from
  // a few readings does not say that a woman is well.
  clear: 'neutral',
};

export const WATCH_LEVEL_TH: Record<WatchLevel, string> = {
  danger: 'ต้องดูทันที',
  warn: 'เฝ้าระวัง',
  risk_high: 'เสี่ยงสูง',
  risk: 'มีความเสี่ยง',
  unknown: 'ข้อมูลไม่พอ',
  // Not "normal": it only says that no rule here was met.
  clear: 'ไม่ถึงเกณฑ์เฝ้าระวัง',
};

/** Shown wherever these scores are, until sign-off item 11 is answered. */
export const WATCH_PROVISIONAL_TH = 'เกณฑ์ชั่วคราว รอสูติแพทย์รับรอง ใช้ประกอบการประเมิน ไม่แทนการตรวจ';

/** A reading older than this describes the past, so it is shown but not judged. */
export const WATCH_READING_MAX_AGE_HOURS = 24;

/** El Ayadi 2016 (PLoS ONE, PMC4762936): 0.9 refer, 1.4 urgent intervention,
 *  1.7 high chance of an adverse outcome. Derived in obstetric haemorrhage. */
export const SHOCK_INDEX = { watch: 0.9, urgent: 1.4, critical: 1.7 } as const;

/** NICE NG133; the same cut-offs the hospital page already uses. */
export const PIH_BP = { high: HOSPITAL_CONSOLE.bpHigh, severe: HOSPITAL_CONSOLE.bpSevere } as const;

/** WHO: 500 ml is PPH, 1,000 ml severe PPH. */
export const PPH_BLOOD_LOSS_ML = { high: 500, severe: 1000 } as const;

/** CMQCC V3.0: haematocrit below 30% (haemoglobin below 10). */
export const PPH_ANAEMIA = { hctPct: 30, hbGDl: 10 } as const;
/** CMQCC V3.0: more than four births; birth before 37 or after 41 weeks. */
export const PPH_MAX_BIRTHS = 4;
export const PPH_GA_WEEKS = { min: 37, max: 41 } as const;
/** NICE NG133. */
export const PIH_AGE_YEARS = 40;
export const PIH_BMI = 35;

export type WatchFactor =
  | 'prev_preeclampsia'
  | 'diabetes'
  | 'kidney'
  | 'bp_before'
  | 'first_pregnancy'
  | 'age_40'
  | 'bmi_35'
  | 'twins'
  | 'prev_csection'
  | 'many_births'
  | 'pelvic_mass'
  | 'bleeding'
  | 'hct_low'
  | 'ga_not_term';

export const WATCH_FACTOR_TH: Record<WatchFactor, string> = {
  prev_preeclampsia: 'เคยครรภ์เป็นพิษ',
  diabetes: 'เบาหวาน',
  kidney: 'โรคไต',
  bp_before: 'เคยวัดความดันได้สูงในครรภ์นี้',
  first_pregnancy: 'ครรภ์แรก',
  age_40: `อายุ ${PIH_AGE_YEARS} ปีขึ้นไป`,
  bmi_35: `BMI ${PIH_BMI} ขึ้นไป`,
  twins: 'ครรภ์แฝด',
  prev_csection: 'เคยผ่าตัดคลอดหรือผ่าตัดมดลูก',
  many_births: `เคยคลอดเกิน ${PPH_MAX_BIRTHS} ครั้ง`,
  pelvic_mass: 'ก้อนในอุ้งเชิงกราน',
  bleeding: 'เลือดออกทางช่องคลอดระหว่างตั้งครรภ์',
  hct_low: `ซีด Hct ต่ำกว่า ${PPH_ANAEMIA.hctPct}%`,
  ga_not_term: `อายุครรภ์ต่ำกว่า ${PPH_GA_WEEKS.min} หรือเกิน ${PPH_GA_WEEKS.max} สัปดาห์`,
};

/** NICE NG133: at risk with one high or two moderate factors. */
export const PIH_FACTORS: Partial<Record<WatchFactor, 'high' | 'moderate'>> = {
  prev_preeclampsia: 'high',
  diabetes: 'high',
  kidney: 'high',
  bp_before: 'high',
  first_pregnancy: 'moderate',
  age_40: 'moderate',
  bmi_35: 'moderate',
  twins: 'moderate',
};
export const PIH_MODERATE_FACTORS_NEEDED = 2;

/** CMQCC V3.0 Appendix K5, the medium factors hospitals record. Two or more
 *  medium factors make high risk. */
export const PPH_FACTORS: readonly WatchFactor[] = [
  'prev_csection',
  'twins',
  'many_births',
  'pelvic_mass',
  'bleeding',
  'hct_low',
  'ga_not_term',
];
export const PPH_FACTORS_FOR_HIGH = 2;

/** person_anc_classifying_item_id (identical at every hospital) to factor. */
export const ANC_ITEM_FACTOR: Readonly<Record<number, WatchFactor>> = {
  5: 'prev_preeclampsia',
  6: 'prev_csection',
  7: 'twins',
  11: 'bleeding',
  12: 'pelvic_mass',
  13: 'bp_before',
  14: 'diabetes',
  15: 'kidney',
};

export type MeowsKey = 'sbp' | 'dbp' | 'pulse' | 'respiratoryRate' | 'temperature' | 'spo2';

export interface MeowsBand {
  labelTh: string;
  /** Red when below `redBelow` or above `redAbove`. */
  redBelow?: number;
  redAbove?: number;
  /** Yellow ranges, both ends included as printed in the table. */
  yellow: ReadonlyArray<readonly [number, number]>;
  /** SpO2 is often not recorded, so it alone does not make a set incomplete. */
  optional?: true;
}

/** MEOWS (Singh 2012, table 1 of PMC5910060). */
export const MEOWS_BANDS: Record<MeowsKey, MeowsBand> = {
  sbp: {
    labelTh: 'ความดันตัวบน',
    redBelow: 90,
    redAbove: 160,
    yellow: [
      [90, 100],
      [150, 160],
    ],
  },
  dbp: { labelTh: 'ความดันตัวล่าง', redAbove: 100, yellow: [[90, 100]] },
  pulse: {
    labelTh: 'ชีพจร',
    redBelow: 40,
    redAbove: 120,
    yellow: [
      [40, 50],
      [100, 120],
    ],
  },
  respiratoryRate: { labelTh: 'อัตราหายใจ', redBelow: 10, redAbove: 30, yellow: [[21, 30]] },
  temperature: { labelTh: 'อุณหภูมิ', redBelow: 35, redAbove: 38, yellow: [[35, 36]] },
  spo2: { labelTh: 'SpO₂', redBelow: 95, yellow: [], optional: true },
};
export const MEOWS_YELLOWS_NEEDED = 2;

/** What each row counts, built from the numbers above so it cannot drift. */
export const WATCH_HINT_TH: Record<WatchKey, readonly string[]> = {
  shock: [
    'ชีพจรหารด้วยความดันตัวบนที่วัดพร้อมกัน ค่าล่าสุดของแต่ละราย',
    `ตั้งแต่ ${SHOCK_INDEX.watch} เฝ้าระวัง ตั้งแต่ ${SHOCK_INDEX.urgent} ต้องดูทันที`,
    'ค่าปกติหลังคลอดประมาณ 0.52 ถึง 0.89 ก่อนคลอดใช้เป็นสัญญาณให้วัดซ้ำ',
  ],
  pih: [
    `ความดันตั้งแต่ ${PIH_BP.severe.sbp}/${PIH_BP.severe.dbp} หรือตั้งแต่ ${PIH_BP.high.sbp}/${PIH_BP.high.dbp} ร่วมกับโปรตีน +2 ขึ้นไป ต้องดูทันที`,
    `ตั้งแต่ ${PIH_BP.high.sbp}/${PIH_BP.high.dbp} เฝ้าระวัง`,
    'เสี่ยง: มีปัจจัยหลัก 1 ข้อ (เคยครรภ์เป็นพิษ เบาหวาน โรคไต เคยความดันสูง) หรือปัจจัยรอง 2 ข้อ (ครรภ์แรก อายุ 40 ปีขึ้นไป BMI 35 ขึ้นไป ครรภ์แฝด)',
  ],
  pph: [
    `เสียเลือดตั้งแต่ ${PPH_BLOOD_LOSS_ML.severe.toLocaleString('en-US')} มล. ต้องดูทันที ตั้งแต่ ${PPH_BLOOD_LOSS_ML.high} มล. เฝ้าระวัง`,
    `เสี่ยง: เคยผ่าตัดคลอด ครรภ์แฝด เคยคลอดเกิน ${PPH_MAX_BIRTHS} ครั้ง ก้อนในอุ้งเชิงกราน เลือดออกระหว่างตั้งครรภ์ Hct ต่ำกว่า ${PPH_ANAEMIA.hctPct}% หรือคลอดไม่ครบกำหนด`,
    'ยังไม่ได้ตรวจ: รกเกาะต่ำ เคยตกเลือดหลังคลอด และเกล็ดเลือดต่ำ เพราะไม่มีข้อมูลส่งมา',
  ],
  meows: [
    'ความดัน ชีพจร การหายใจ อุณหภูมิ และ SpO₂ ครั้งล่าสุด',
    `ผิดปกติมาก 1 ค่า ต้องดูทันที ผิดปกติเล็กน้อย ${MEOWS_YELLOWS_NEEDED} ค่า เฝ้าระวัง`,
  ],
};
