// Rules behind /hospitals/[hcode]: what each woman's row should say, who comes
// first, and what the figures count. Pure and client-safe.
import { HOSPITAL_CONSOLE, needsPartographNudge, STALE_ADMISSION } from '@/config/hospital-network';
import {
  WATCH_READING_MAX_AGE_HOURS,
  type WatchKey,
  type WatchLevel,
} from '@/config/maternal-watch';
import { isHighRisk } from '@/config/risk-levels';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import { watchFindings } from '@/services/maternal-watch';
import type { JourneyListItem } from '@/types/api';
import { RiskLevel } from '@/types/domain';
import type { ConsoleLaborPatient } from '@/types/hospital-console';

/** danger = check her now, warn = watch, note = a risk factor or a gap in the record. */
export type SignalTone = 'danger' | 'warn' | 'note';

export interface LaborSignal {
  key: WatchKey | 'bp' | 'fhr' | 'cpd' | 'stay' | 'discharge' | 'partograph';
  tone: SignalTone;
  label: string;
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export function hoursAdmitted(admitDate: string | null, now: Date = new Date()): number | null {
  const start = admitDate ? Date.parse(admitDate) : NaN;
  return Number.isNaN(start) ? null : (now.getTime() - start) / HOUR;
}

/** How long she has been in, as a tone: null while it is ordinary. */
export function stayTone(
  admitDate: string | null,
  now: Date = new Date(),
): 'danger' | 'warn' | null {
  const hours = hoursAdmitted(admitDate, now);
  if (hours === null || hours < HOSPITAL_CONSOLE.longStayHours) return null;
  return hours >= HOSPITAL_CONSOLE.veryLongStayHours ? 'danger' : 'warn';
}

export function cpdTone(level: RiskLevel | null): 'danger' | 'warn' | null {
  if (level === RiskLevel.HIGH) return 'danger';
  return level === RiskLevel.MEDIUM ? 'warn' : null;
}

export function bpTone(
  sbp: number | null | undefined,
  dbp: number | null | undefined,
): 'danger' | 'warn' | null {
  if (sbp == null || dbp == null) return null;
  const { bpSevere, bpHigh } = HOSPITAL_CONSOLE;
  if (sbp >= bpSevere.sbp || dbp >= bpSevere.dbp) return 'danger';
  return sbp >= bpHigh.sbp || dbp >= bpHigh.dbp ? 'warn' : null;
}

/** The reading as a number, and which side of the normal range it falls on. */
export function readFetalHeart(
  raw: string | null | undefined,
): { bpm: number; off: 'fast' | 'slow' | null } | null {
  const bpm = raw ? parseInt(raw, 10) : NaN;
  if (!Number.isFinite(bpm)) return null;
  const { min, max } = HOSPITAL_CONSOLE.fetalHeartNormal;
  return { bpm, off: bpm > max ? 'fast' : bpm < min ? 'slow' : null };
}

/** The stored level, corrected upwards when the score itself is already high. */
export function laborRiskLevel(
  p: Pick<ConsoleLaborPatient, 'cpd_score' | 'cpd_risk_level'>,
): RiskLevel | null {
  if (p.cpd_score != null && isHighRisk(p.cpd_score)) return RiskLevel.HIGH;
  return Object.values(RiskLevel).find((l) => l === p.cpd_risk_level) ?? null;
}

const SIGNAL_TONE: Partial<Record<WatchLevel, SignalTone>> = { danger: 'danger', warn: 'warn' };

export function laborSignals(p: ConsoleLaborPatient, now: Date = new Date()): LaborSignal[] {
  const out: LaborSignal[] = [];
  // Yesterday's reading is history: shown with its time, but no alarm.
  const recent = <T>(r: { value: T; at: string } | null | undefined): T | null =>
    r && now.getTime() - Date.parse(r.at) <= WATCH_READING_MAX_AGE_HOURS * HOUR ? r.value : null;
  const pressure = recent(p.latest?.bp);
  for (const { key, item } of watchFindings(p.watch ?? {})) {
    out.push({ key, tone: SIGNAL_TONE[item.level] ?? 'note', label: item.label });
  }
  const bp = bpTone(pressure?.sbp, pressure?.dbp);
  // The watch already names a high pressure, with the worst reading of the day.
  if (bp && !out.some((s) => s.key === 'pih' && s.tone !== 'note')) {
    const words = bp === 'danger' ? 'ความดันสูงมาก' : 'ความดันสูง';
    out.push({ key: 'bp', tone: bp, label: `${words} ${pressure?.sbp}/${pressure?.dbp}` });
  }
  const fhr = readFetalHeart(recent(p.latest?.fetalHr));
  if (fhr?.off) {
    const words = fhr.off === 'fast' ? 'หัวใจทารกเร็ว' : 'หัวใจทารกช้า';
    out.push({ key: 'fhr', tone: 'danger', label: `${words} ${fhr.bpm}` });
  }
  if (p.cpd_score != null && isHighRisk(p.cpd_score)) {
    out.push({ key: 'cpd', tone: 'danger', label: `คะแนน CPD สูง ${p.cpd_score}` });
  }
  const hours = hoursAdmitted(p.admit_date, now);
  const active = p.labor_status === 'ACTIVE';
  if (active && hours !== null && hours >= STALE_ADMISSION.checkDischargeAfterDays * 24) {
    // The usual cause is a discharge never entered in HOSxP, so name that.
    out.push({ key: 'discharge', tone: 'warn', label: 'ตรวจสอบการจำหน่าย' });
  } else if (hours !== null && hours >= HOSPITAL_CONSOLE.longStayHours) {
    out.push({
      key: 'stay',
      tone: 'warn',
      label: `รับไว้เกิน ${HOSPITAL_CONSOLE.longStayHours} ชม.`,
    });
  }
  if (active && needsPartographNudge(p.admit_date, p.partograph_alert_count ?? null, now)) {
    out.push({ key: 'partograph', tone: 'note', label: 'ยังไม่มีพาร์โทกราฟ' });
  }
  return out;
}

export function hasLaborAlarm(p: ConsoleLaborPatient, now: Date = new Date()): boolean {
  return laborSignals(p, now).some((s) => s.tone === 'danger');
}

/** A dangerous reading first, then the higher CPD score; unscored last. The
 *  same order as the dashboard: bleeding now outranks a birth that may obstruct. */
export function sortByUrgency(
  patients: readonly ConsoleLaborPatient[],
  now: Date = new Date(),
): ConsoleLaborPatient[] {
  return patients
    .map((p) => ({
      p,
      danger: laborSignals(p, now).some((s) => s.tone === 'danger' && s.key !== 'cpd') ? 1 : 0,
      score: p.cpd_score ?? -1,
    }))
    .sort((a, b) => b.danger - a.danger || b.score - a.score)
    .map(({ p }) => p);
}

export function laborRiskCounts(patients: readonly ConsoleLaborPatient[]) {
  const counts = { low: 0, medium: 0, high: 0, unscored: 0 };
  for (const p of patients) {
    const level = laborRiskLevel(p);
    if (level === RiskLevel.HIGH) counts.high++;
    else if (level === RiskLevel.MEDIUM) counts.medium++;
    else if (level === RiskLevel.LOW) counts.low++;
    else counts.unscored++;
  }
  return counts;
}

/** Cervix near full dilatation while still in active labour. */
export function isNearSecondStage(p: ConsoleLaborPatient): boolean {
  return (
    p.labor_status === 'ACTIVE' &&
    (p.latest?.cervixCm?.value ?? 0) >= HOSPITAL_CONSOLE.nearSecondStageCervixCm
  );
}

/** Due today up to `days` ahead, by Thai calendar day. */
export function dueWithinDays(
  journeys: ReadonlyArray<Pick<JourneyListItem, 'edc'>>,
  days: number,
  now: Date = new Date(),
): number {
  return journeys.filter(({ edc }) => {
    const left = edc ? bangkokDaysUntil(edc, now) : null;
    return left !== null && left >= 0 && left <= days;
  }).length;
}

export function isAncVisitOverdue(lastAncDate: string | null, now: Date = new Date()): boolean {
  if (!lastAncDate) return false;
  return (now.getTime() - Date.parse(lastAncDate)) / DAY >= HOSPITAL_CONSOLE.ancOverdueAfterDays;
}

const TRIMESTERS = [
  { key: 'T3', title: 'ไตรมาสที่ 3', range: '28 สัปดาห์ขึ้นไป', from: 28 },
  { key: 'T2', title: 'ไตรมาสที่ 2', range: '13–27 สัปดาห์', from: 13 },
  { key: 'T1', title: 'ไตรมาสที่ 1', range: '0–12 สัปดาห์', from: 0 },
] as const;
const UNKNOWN_GA = { key: 'unknown', title: 'ไม่ทราบอายุครรภ์', range: null } as const;

export interface TrimesterGroup {
  key: 'T3' | 'T2' | 'T1' | 'unknown';
  title: string;
  range: string | null;
  highRisk: number;
  rows: JourneyListItem[];
}

const ANC_RISK_ORDER: Record<string, number> = { HR3: 0, HR2: 1, HR1: 2, LOW: 3 };
const riskOrder = (j: JourneyListItem) => ANC_RISK_ORDER[j.ancRiskLevel] ?? 4;

/** Nearest to delivery first; higher risk first within a trimester. */
export function groupByTrimester(journeys: readonly JourneyListItem[]): TrimesterGroup[] {
  const keyOf = (weeks: number | null) =>
    weeks == null ? 'unknown' : (TRIMESTERS.find((t) => weeks >= t.from)?.key ?? 'unknown');
  return [...TRIMESTERS, UNKNOWN_GA]
    .map(({ key, title, range }) => {
      const rows = journeys
        .filter((j) => keyOf(j.gaWeeks) === key)
        .sort((a, b) => riskOrder(a) - riskOrder(b));
      return {
        key,
        title,
        range,
        rows,
        highRisk: rows.filter((j) => j.ancRiskLevel === 'HR3').length,
      };
    })
    .filter((g) => g.rows.length > 0);
}
