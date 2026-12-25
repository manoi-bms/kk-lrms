// What one pregnancy's record says: which visits found something, what each
// visit left out, and the one line under her name. Pure and client-safe. The
// cut-offs are in anc-clinical.ts, the PIH and PPH rules in maternal-watch.ts.
import { classifyAncFollowup, classifyEdcDue } from '@/config/anc-ops';
import { DOWN_HIGH_TH } from '@/config/down-screening';
import { GLUCOSE_ACT_ON, GLUCOSE_STATUS_TH } from '@/config/glucose-screening';
import type { AttentionTone } from '@/config/page-headlines';
import type { StatusTone } from '@/config/status-tone';
import { plausibleHbGDl, plausibleHctPct } from '@/config/lab-plausibility';
import { plausibleBp, plausibleVital } from '@/config/vital-plausibility';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import {
  CREATININE_HIGH_MG_DL,
  PROTEINURIA_24H_HIGH_MG,
  sevBp,
  sevFetalMovement,
  sevFhr,
  sevHb,
  sevUrineProtein,
} from '@/services/anc-clinical';
import { isDownHigh } from '@/services/down-screening';
import type { AncVisitEntry, JourneyDetailResponse } from '@/types/api';

type Journey = JourneyDetailResponse['journey'];

export interface Finding {
  label: string;
  tone: StatusTone;
}

/** Oldest first, without the values that cannot be real: a pressure of 0/0 is
 *  a form left empty, and would otherwise read as normal. */
export function readVisits(visits: readonly AncVisitEntry[]): AncVisitEntry[] {
  return visits
    .map((v) => {
      const bp = plausibleBp(v.bpSystolic, v.bpDiastolic);
      return {
        ...v,
        gaWeeks: plausibleVital('gaWeeks', v.gaWeeks),
        weightKg: plausibleVital('weightKg', v.weightKg),
        bpSystolic: bp.sbp,
        bpDiastolic: bp.dbp,
        fetalHr: plausibleVital('pulse', v.fetalHr),
        hbGDl: plausibleHbGDl(v.hbGDl),
        hctPct: plausibleHctPct(v.hctPct),
      };
    })
    .sort(
      (a, b) =>
        Date.parse(a.visitDate) - Date.parse(b.visitDate) ||
        (a.visitNumber ?? 0) - (b.visitNumber ?? 0),
    );
}

const DANGER_SIGN_TH: Record<string, string> = {
  severe_headache: 'ปวดศีรษะรุนแรง',
  blurred_vision: 'ตาพร่ามัว',
  epigastric_pain: 'ปวดลิ้นปี่',
  vaginal_bleeding: 'เลือดออกทางช่องคลอด',
  reduced_fm: 'ลูกดิ้นน้อยลง',
  fever: 'ไข้',
  rom: 'น้ำเดิน',
  convulsion: 'ชัก',
};

const hasPlus = (v: string | null) => v !== null && v.includes('+');

const hasProtein = (v: AncVisitEntry) => sevUrineProtein(v.urineProtein) === 'abnormal';

/** High blood pressure and urine protein at the same visit; null otherwise. */
export function preeclampsiaFinding(v: AncVisitEntry): Finding | null {
  return sevBp(v.bpSystolic, v.bpDiastolic) === 'abnormal' && hasProtein(v)
    ? { label: 'สงสัยครรภ์เป็นพิษ', tone: 'danger' }
    : null;
}

function pressureFindings(v: AncVisitEntry): Finding[] {
  const bp = sevBp(v.bpSystolic, v.bpDiastolic);
  if (bp === 'abnormal') {
    return [preeclampsiaFinding(v) ?? { label: 'ความดันสูง', tone: 'danger' }];
  }
  return bp === 'borderline' ? [{ label: 'ความดันค่อนข้างสูง', tone: 'warn' }] : [];
}

/** What was off at one visit apart from her blood pressure. */
export function otherFindings(v: AncVisitEntry): Finding[] {
  const hb = sevHb(v.hbGDl);
  const found: Finding[] = [];
  if (hasProtein(v)) {
    found.push({ label: `โปรตีนในปัสสาวะ ${v.urineProtein}`, tone: 'danger' });
  }
  if (sevFhr(v.fetalHr) === 'abnormal') {
    found.push({ label: `หัวใจทารก ${v.fetalHr}`, tone: 'danger' });
  }
  if (hb === 'abnormal' || hb === 'borderline') {
    found.push({ label: `Hb ${v.hbGDl}`, tone: hb === 'abnormal' ? 'danger' : 'warn' });
  }
  if (hasPlus(v.urineGlucose)) {
    found.push({ label: `น้ำตาลในปัสสาวะ ${v.urineGlucose}`, tone: 'warn' });
  }
  if (sevFetalMovement(v.fetalMovementOk) === 'abnormal') {
    found.push({ label: DANGER_SIGN_TH.reduced_fm, tone: 'danger' });
  }
  for (const sign of v.dangerSigns ?? []) {
    found.push({ label: DANGER_SIGN_TH[sign] ?? sign, tone: 'danger' });
  }
  return found;
}

/** What was off at one visit. An empty list is not "normal": see visitGaps. */
export function visitFindings(v: AncVisitEntry): Finding[] {
  return [...pressureFindings(v), ...otherFindings(v)];
}

/** The core checks this visit has no record of. */
export function visitGaps(v: AncVisitEntry): string[] {
  return [
    sevBp(v.bpSystolic, v.bpDiastolic) === 'unknown' && 'ความดันโลหิต',
    sevFhr(v.fetalHr) === 'unknown' && 'ชีพจรทารก',
    sevHb(v.hbGDl) === 'unknown' && 'Hb',
    sevUrineProtein(v.urineProtein) === 'unknown' && 'โปรตีนในปัสสาวะ',
    sevFetalMovement(v.fetalMovementOk) === 'unknown' && 'การดิ้น',
  ].filter((g): g is string => g !== false);
}

/** What she was given at one visit, vaccines aside. */
export function careGiven(v: AncVisitEntry): string[] {
  return [v.ironFolicGiven && 'ธาตุเหล็กและโฟลิก', v.calciumGiven && 'แคลเซียม'].filter(
    (c): c is string => Boolean(c),
  );
}

/** Checks no visit has a record of: said once, not on every row. HOSxP never
 *  holds what was checked at another facility, so those visits say nothing. */
export function gapsInEveryVisit(visits: readonly AncVisitEntry[]): string[] {
  const [first, ...rest] = visits.filter((v) => !v.recordedElsewhere).map(visitGaps);
  return (first ?? []).filter((gap) => rest.every((gaps) => gaps.includes(gap)));
}

// ------------------------------------------------------- the line under her name

export interface JourneyAttention {
  /** Each entry is one finding, never broken across lines. */
  attention?: string[];
  attentionTone?: AttentionTone;
}

export function journeyAttention({
  journey: j,
  visits,
  watch,
  screening,
  now = new Date(),
}: {
  journey: Pick<Journey, 'careStage' | 'edc' | 'lastAncDate'>;
  /** From readVisits. */
  visits: readonly AncVisitEntry[];
  watch: JourneyDetailResponse['watch'];
  screening?: JourneyDetailResponse['screening'];
  now?: Date;
}): JourneyAttention {
  // After the birth these are history; the labour and newborn pages take over.
  if (j.careStage !== 'PREGNANCY') return {};
  const last = visits[visits.length - 1];
  const found = last ? otherFindings(last) : [];
  const pih = watch?.pih;
  const words = (tone: StatusTone, level: 'danger' | 'warn') => [
    ...(pih?.level === level ? [pih.label] : []),
    ...found.filter((f) => f.tone === tone).map((f) => f.label),
  ];

  const alarms = words('danger', 'danger');
  if (alarms.length > 0) return { attention: alarms, attentionTone: 'urgent' };

  const late = [...words('warn', 'warn'), ...screeningWords(screening)];
  if (j.edc && classifyEdcDue(j.edc, now) === 'overdue') {
    late.push(`เลยกำหนดคลอด ${-bangkokDaysUntil(j.edc, now)} วัน`);
  }
  const followup = classifyAncFollowup(j.lastAncDate, now);
  if (j.lastAncDate && followup !== 'ok') {
    const days = -bangkokDaysUntil(j.lastAncDate, now);
    late.push(`${followup === 'critical' ? 'ใกล้หลุดติดตาม' : 'ห่างนัด'} ${days} วัน`);
  }
  if (late.length > 0) return { attention: late, attentionTone: 'warn' };
  return { attention: [lastPressure(last)], attentionTone: 'calm' };
}

/** Results only. Most women have none yet, and her own cards say so. */
function screeningWords(screening: JourneyDetailResponse['screening']): string[] {
  const glucose = screening?.glucose.status;
  return [
    ...(glucose && GLUCOSE_ACT_ON.includes(glucose) ? [GLUCOSE_STATUS_TH[glucose]] : []),
    ...(screening?.down && isDownHigh(screening.down) ? [DOWN_HIGH_TH] : []),
  ];
}

/** A fact, not a verdict: one ordinary pressure does not say that all is well. */
function lastPressure(last: AncVisitEntry | undefined): string {
  if (!last) return 'ยังไม่มีบันทึกการตรวจครรภ์';
  const { bpSystolic: s, bpDiastolic: d } = last;
  return s === null && d === null ? 'ยังไม่มีบันทึกความดันโลหิต' : `ความดันครั้งล่าสุด ${s ?? '—'}/${d ?? '—'}`;
}

// ------------------------------------------------------------ history, vaccines

/** RTCOG OB 66-029: iron builds up in these, so none may be given. */
const NO_IRON: Partial<Record<string, string>> = {
  HB_H: 'Hb H disease',
  BETA_THAL_MAJOR: 'β-thalassemia major',
  BETA_THAL_HB_E: 'β-thalassemia / Hb E',
};

/** Booking history worth a warning (RTCOG OB 66-029); only what was recorded. */
export function historyFindings(j: Journey): Finding[] {
  const iron = NO_IRON[j.thalassemiaType ?? ''];
  const yes = (recorded: boolean | null, label: string, tone: StatusTone): Finding[] =>
    recorded ? [{ label, tone }] : [];
  const lab = (value: number | null, high: (v: number) => boolean, text: string): Finding[] =>
    value == null ? [] : [{ label: text, tone: high(value) ? 'danger' : 'neutral' }];
  return [
    ...yes(Boolean(iron), `ห้ามให้ธาตุเหล็ก (${iron})`, 'danger'),
    ...yes(j.priorPeDvt, 'เคยมี PE/DVT', 'danger'),
    ...yes(j.severeLungDisease, 'โรคปอดรุนแรง', 'danger'),
    ...yes(j.alloimmunizationCde, 'Alloimmunization (CDE)', 'danger'),
    ...yes(j.bariatricSurgeryHx, 'เคยผ่าตัดลดขนาดกระเพาะ', 'warn'),
    ...yes(j.teratogenExposure, 'สัมผัสสารก่อวิรูป', 'warn'),
    ...yes(j.congenitalInfection, 'ติดเชื้อที่มีผลต่อทารก', 'warn'),
    ...lab(
      j.proteinuria24hMg,
      (v) => v >= PROTEINURIA_24H_HIGH_MG,
      `โปรตีนปัสสาวะ 24 ชม. ${j.proteinuria24hMg} mg`,
    ),
    ...lab(
      j.creatinineMgDl,
      (v) => v > CREATININE_HIGH_MG_DL,
      `Creatinine ${j.creatinineMgDl} mg/dL`,
    ),
  ];
}

const VACCINES = [
  { type: 'TDAP', name: 'Tdap' },
  { type: 'INFLUENZA', name: 'ไข้หวัดใหญ่' },
  { type: 'COVID', name: 'COVID-19' },
] as const;
const TETANUS = 'บาดทะยัก (TT)';

export interface VaccineDose {
  name: string;
  detail: string;
}

/** The last dose of each vaccine in this pregnancy. No record is not "not
 *  given": most hospitals do not send vaccines at all. */
export function vaccineFacts(visits: readonly AncVisitEntry[]): {
  given: VaccineDose[];
  missing: string[];
} {
  const doses = visits.flatMap((v) => v.vaccinesGiven ?? []);
  const given = VACCINES.flatMap(({ type, name }): VaccineDose[] => {
    const last = doses.filter((d) => d.type === type).pop();
    if (!last) return [];
    const detail =
      last.givenAtGa != null
        ? `เมื่อ ${last.givenAtGa} สัปดาห์`
        : last.dose != null
          ? `เข็มที่ ${last.dose}`
          : 'ได้รับแล้ว';
    return [{ name, detail }];
  });
  const tetanus = visits.reduce<number | null>((keep, v) => v.ttDoseNo || keep, null);
  if (tetanus !== null) given.push({ name: TETANUS, detail: `เข็มที่ ${tetanus}` });
  const names: string[] = [...VACCINES.map((v) => v.name), TETANUS];
  return { given, missing: names.filter((n) => !given.some((g) => g.name === n)) };
}
