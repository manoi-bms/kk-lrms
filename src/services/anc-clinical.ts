// ANC clinical decision rules — centralized so the journey detail page (and any
// future ANC surface) share one source of truth for vital-sign severity bands,
// the WHO 8-contact schedule, pre-pregnancy BMI, and RTCOG OB 66-029 (2566)
// investigation-timing checks. Ported verbatim from the detail page; pinned by
// tests/unit/services/anc-clinical.test.ts.
import { normalizeProteinuriaGrade } from '@/services/maternal-screening';
import type { ThalassemiaScreenTest } from '@/config/anc-lab-canon';

// ─── Vital-sign severity bands ───────────────────────────────────────────────

export const BP_SYS_HIGH = 140;
export const BP_SYS_AMBER = 130; // 130-139 = borderline/elevated
export const BP_DIA_HIGH = 90;
export const BP_DIA_AMBER = 85; // 85-89 = borderline
export const FHR_LOW = 110;
export const FHR_HIGH = 160;
export const HB_LOW = 11; // anemia
export const HB_SEVERE = 9; // severe anemia

// Preeclampsia work-up cutoffs (RTCOG/ACOG): 24-h urine protein >= 300 mg is
// diagnostic-range proteinuria; serum creatinine > 1.1 mg/dL suggests renal
// involvement (severe-features criterion).
export const PROTEINURIA_24H_HIGH_MG = 300;
export const CREATININE_HIGH_MG_DL = 1.1;

// 'unknown' is a distinct, neutral "not recorded" state — never treated as
// 'normal' (which would hide missing data behind green/OK styling) and
// never treated as 'abnormal'/'borderline' (which would raise a false
// alarm on data we never collected). See WHO guideline containment T1.
export type Severity = 'normal' | 'borderline' | 'abnormal' | 'unknown';

// Evaluates each present component independently and reports the highest
// severity provable from present data — a single high/amber reading is
// abnormal/borderline even if its sibling reading is missing. 'unknown'
// only when normality cannot be proven (i.e. at least one component is
// missing and neither present component crossed a band).
export function sevBp(sys: number | null, dia: number | null): Severity {
  const sysHigh = sys != null && sys >= BP_SYS_HIGH;
  const diaHigh = dia != null && dia >= BP_DIA_HIGH;
  if (sysHigh || diaHigh) return 'abnormal';
  const sysAmber = sys != null && sys >= BP_SYS_AMBER;
  const diaAmber = dia != null && dia >= BP_DIA_AMBER;
  if (sysAmber || diaAmber) return 'borderline';
  if (sys == null || dia == null) return 'unknown';
  return 'normal';
}

export function sevFhr(v: number | null): Severity {
  if (v == null) return 'unknown';
  if (v < FHR_LOW || v > FHR_HIGH) return 'abnormal';
  return 'normal';
}

export function sevHb(v: number | null): Severity {
  if (v == null) return 'unknown';
  if (v < HB_SEVERE) return 'abnormal';
  if (v < HB_LOW) return 'borderline';
  return 'normal';
}

// Urine dipstick protein — ANC visit field is a free-text result (e.g.
// "NEG", "TRACE", "+", "2+"). ANY "+" in the result is proteinuria; only a
// spelling known to mean negative or trace is normal. Anything else ("154")
// cannot be read, which is not the same as normal.
export function sevUrineProtein(v: string | null | undefined): Severity {
  if (v == null || v === '') return 'unknown';
  if (v.includes('+')) return 'abnormal';
  const grade = normalizeProteinuriaGrade(v);
  if (grade === 'UNKNOWN') return 'unknown';
  return grade === 'NEGATIVE' || grade === 'TRACE' ? 'normal' : 'abnormal';
}

// Maternal-reported fetal movement check ("did you feel the baby move
// normally today?"). Not asked/answered at every visit, so absence must
// stay 'unknown' rather than implying movement was fine.
export function sevFetalMovement(ok: boolean | null | undefined): Severity {
  if (ok == null) return 'unknown';
  return ok ? 'normal' : 'abnormal';
}

// ─── WHO 8-contact ANC schedule ──────────────────────────────────────────────

// WHO 2016 recommended 8-contact ANC schedule — target gestational weeks.
// First contact < 12w; then 20/26/30/34/36/38/40. See NBK409109.
export const WHO_CONTACT_WEEKS = [12, 20, 26, 30, 34, 36, 38, 40];
export const WHO_CONTACT_WINDOW_W = 1; // ±1w counts as "attended".

export type ContactState = 'attended' | 'missed' | 'due' | 'ahead' | 'unknown';

export interface ContactSchedule {
  /** Every target week, first to last. 'unknown' = her own week is not known. */
  contacts: Array<{ week: number; state: ContactState }>;
  /** The next target she can still attend; null = none left, or week unknown. */
  next: { week: number; weeksAway: number; due: boolean } | null;
}

/**
 * Where she stands on the schedule. A target that has gone is "missed", never
 * "next": nobody at 30 weeks can attend week 12. A visit near two targets still
 * counts for both; changing the window needs clinical approval.
 */
export function contactSchedule(
  currentGa: number | null,
  attendedWeeks: readonly number[],
): ContactSchedule {
  const stateOf = (week: number): ContactState => {
    if (attendedWeeks.some((v) => Math.abs(v - week) <= WHO_CONTACT_WINDOW_W)) return 'attended';
    if (currentGa === null) return 'unknown';
    if (Math.abs(week - currentGa) <= WHO_CONTACT_WINDOW_W) return 'due';
    return week < currentGa ? 'missed' : 'ahead';
  };
  const contacts = WHO_CONTACT_WEEKS.map((week) => ({ week, state: stateOf(week) }));
  const next = contacts.find((c) => c.state === 'due' || c.state === 'ahead');
  return {
    contacts,
    next:
      next && currentGa !== null
        ? { week: next.week, weeksAway: next.week - currentGa, due: next.state === 'due' }
        : null,
  };
}

// ─── Pre-pregnancy BMI ───────────────────────────────────────────────────────

// Clinical BMI = kg / (m*m), rounded to one decimal. Only meaningful with a
// plausible height (labor record) and the earliest recorded visit weight.
export function prePregnancyBmi(heightCm: number | null, weightKg: number | null): number | null {
  if (heightCm && heightCm > 100 && weightKg && weightKg > 0) {
    const m = heightCm / 100;
    return Math.round((weightKg / (m * m)) * 10) / 10;
  }
  return null;
}

// ─── RTCOG OB 66-029 (2566) timing rules ─────────────────────────────────────

// RTCOG OB 66-029 (2566) recommends first ANC contact < 10w. Tightened from
// 12w (WHO threshold) because the Thai guideline is stricter.
export function isLateFirstContact(firstVisitGa: number | null): boolean {
  return firstVisitGa != null && firstVisitGa >= 10;
}

export interface OverdueInvestigation {
  key: string;
  labelTh: string;
  dueBy: string;
  severity: 'warn' | 'high';
  /** What is on record instead, in Thai. */
  note?: string;
}

export interface OverdueInvestigationInput {
  gaWeeks: number | null;
  anatomyScanDate: string | null | undefined;
  ogttResult: string | null | undefined;
  gbsResult: string | null | undefined;
  /** Whether Tdap was given in any visit this pregnancy. */
  tdapGiven: boolean;
  // Thalassemia screening: see the rule in overdueInvestigations.
  mcvFl: number | null | undefined;
  dcipResult: string | null | undefined;
  hbEResult: string | null | undefined;
  /** Tests with a result among the lab rows; OF has no summary field above. */
  thalassemiaTestsDone: readonly ThalassemiaScreenTest[] | null | undefined;
  /** Week of her last GCT or OGTT with a number, from the lab rows. HOSxP never
   *  fills `ogttResult`, so without this the reminder never goes away. */
  lastGlucoseTestWeek: number | null | undefined;
}

/** Start of the 24-28 week window: an earlier test has to be repeated. */
const GLUCOSE_SCREEN_FROM_WEEK = 24;

// RTCOG OB 66-029 (2566) — investigation-overdue checks. Each fires when the
// clinical window has passed without the corresponding result.
export function overdueInvestigations(input: OverdueInvestigationInput): OverdueInvestigation[] {
  const ga = input.gaWeeks ?? 0;
  const overdue: OverdueInvestigation[] = [];
  if (ga > 22 && !input.anatomyScanDate) {
    overdue.push({
      key: 'anatomy_scan',
      labelTh: 'Anatomy scan (18-22 สัปดาห์)',
      dueBy: '22w',
      severity: 'warn',
    });
  }
  const glucoseWeek = input.lastGlucoseTestWeek ?? null;
  const glucoseDone =
    (input.ogttResult != null && input.ogttResult !== 'PENDING') ||
    (glucoseWeek !== null && glucoseWeek >= GLUCOSE_SCREEN_FROM_WEEK);
  if (ga > 30 && !glucoseDone) {
    overdue.push({
      key: 'ogtt',
      labelTh: 'OGTT (24-28 สัปดาห์)',
      dueBy: '28w',
      severity: 'high',
      ...(glucoseWeek === null ? {} : { note: `ตรวจน้ำตาลครั้งล่าสุดเมื่อ ${glucoseWeek} สัปดาห์` }),
    });
  }
  if (ga >= 37 && (!input.gbsResult || input.gbsResult === 'PENDING')) {
    overdue.push({
      key: 'gbs',
      labelTh: 'GBS culture (35-37 สัปดาห์)',
      dueBy: '37w',
      severity: 'high',
    });
  }
  if (ga >= 36 && !input.tdapGiven) {
    overdue.push({
      key: 'tdap',
      labelTh: 'Tdap (27-36 สัปดาห์)',
      dueBy: '36w',
      severity: 'high',
    });
  }
  // Thalassemia screening (RTCOG / Khon Kaen MOPH) — requires BOTH MCV/OF
  // AND DCIP (or HbE/Hb typing), because HbE carriers (~40-50% in Northeast
  // Thailand) frequently have a normal MCV.
  const thalassemiaTests = input.thalassemiaTestsDone ?? [];
  const hasMcvOrOf = input.mcvFl != null || thalassemiaTests.includes('OF');
  const hasDcipOrHbE =
    (Boolean(input.dcipResult) && input.dcipResult !== 'PENDING') ||
    (Boolean(input.hbEResult) && input.hbEResult !== 'PENDING') ||
    thalassemiaTests.includes('DCIP') ||
    thalassemiaTests.includes('HB_TYPING');
  if (ga > 16 && !(hasMcvOrOf && hasDcipOrHbE)) {
    overdue.push({
      key: 'thalassemia',
      labelTh: 'Thalassemia screen (1st visit)',
      dueBy: '16w',
      severity: 'warn',
    });
  }
  return overdue;
}
