// What a labour patient's numbers say: which readings are off, what raised her
// CPD score, and the one line under her name. Pure and client-safe. The cut-offs
// were moved here unchanged from the patient page's panels; where they differ
// from the hospital page is listed in the owner sign-off document.
import { isActivePhase } from '@/config/labour-progress';
import type { Fact, FactTone } from '@/components/shared/FactGrid';
import {
  GA_TERM_LABEL_TH,
  GA_TERM_TONE,
  LABOUR_PHASE_LABEL_TH,
  classifyGaTerm,
} from '@/config/obstetric-display';
import type { AttentionTone } from '@/config/page-headlines';
import { CPD_FACTOR_MAX_SCORES, CPD_FACTOR_WEIGHTS, isHighRisk } from '@/config/risk-levels';
import { MEOWS_BANDS, type WatchLevel } from '@/config/maternal-watch';
import { watchFindings, type MaternalWatch } from '@/services/maternal-watch';
import type { PatientDetailResponse, VitalSignEntry } from '@/types/api';

type Patient = PatientDetailResponse['patient'];

// ---------------------------------------------------------------- vital signs

export type VitalKey = 'bp' | 'maternalHr' | 'fetalHr' | 'pph';
export type VitalStatus = 'normal' | 'warning' | 'critical';

interface VitalLimits {
  normalMin: number;
  normalMax: number;
  warningMin: number;
  warningMax: number;
  /** Upper bounds that already count as raised: BP 140/90 and 160/110, blood
   *  loss 500 and 1,000 ml. */
  maxExclusive?: boolean;
}

export const VITAL_LIMITS = {
  maternalHr: { normalMin: 60, normalMax: 100, warningMin: 50, warningMax: 120 },
  fetalHr: { normalMin: 110, normalMax: 160, warningMin: 100, warningMax: 180 },
  sbp: { normalMin: 90, normalMax: 140, warningMin: 80, warningMax: 160, maxExclusive: true },
  dbp: { normalMin: 60, normalMax: 90, warningMin: 50, warningMax: 110, maxExclusive: true },
  pph: { normalMin: 0, normalMax: 500, warningMin: 0, warningMax: 1000, maxExclusive: true },
} as const satisfies Record<string, VitalLimits>;

const RANK: Record<VitalStatus, number> = { normal: 0, warning: 1, critical: 2 };

function judge(value: number, l: VitalLimits): VitalStatus {
  const under = (max: number) => (l.maxExclusive ? value < max : value <= max);
  if (value >= l.normalMin && under(l.normalMax)) return 'normal';
  return value >= l.warningMin && under(l.warningMax) ? 'warning' : 'critical';
}

export interface VitalReading {
  key: VitalKey;
  label: string;
  /** null = never measured. */
  value: string | null;
  unit: string;
  range: string;
  status: VitalStatus | null;
  /** What is off, with the reading ("ความดันสูง 142/88"); null when normal. */
  words: string | null;
  measuredAt: string | null;
  /** Up to ten readings, oldest first (systolic for blood pressure). */
  history: number[];
  limits: VitalLimits;
}

const HISTORY = 10;

function toBpm(raw: string | null): number | null {
  const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** The last entry where `read` finds a value, with that value. */
function latest<T>(vitals: readonly VitalSignEntry[], read: (v: VitalSignEntry) => T | null) {
  for (let i = vitals.length - 1; i >= 0; i--) {
    const value = read(vitals[i]);
    if (value !== null) return { value, measuredAt: vitals[i].measuredAt };
  }
  return null;
}

const history = (vitals: readonly VitalSignEntry[], read: (v: VitalSignEntry) => number | null) =>
  vitals
    .map(read)
    .filter((v): v is number => v !== null)
    .slice(-HISTORY);

function judgeBp({ sbp, dbp }: { sbp: number; dbp: number }): {
  status: VitalStatus;
  words: string;
} {
  const s = judge(sbp, VITAL_LIMITS.sbp);
  const d = judge(dbp, VITAL_LIMITS.dbp);
  // The worse half names it; systolic when both are equally off.
  const bySystolic = RANK[s] >= RANK[d];
  const status = bySystolic ? s : d;
  const high = bySystolic ? sbp >= VITAL_LIMITS.sbp.normalMax : dbp >= VITAL_LIMITS.dbp.normalMax;
  const name = `ความดัน${high ? 'สูง' : 'ต่ำ'}${status === 'critical' ? 'มาก' : ''}`;
  return { status, words: `${name} ${sbp}/${dbp}` };
}

/** Oldest-first vitals → the latest of each reading, blood pressure first. */
export function vitalReadings(vitals: readonly VitalSignEntry[]): VitalReading[] {
  const bp = latest(vitals, (v) =>
    v.sbp !== null && v.dbp !== null ? { sbp: v.sbp, dbp: v.dbp } : null,
  );
  const bpVerdict = bp && judgeBp(bp.value);

  const single = (
    key: 'maternalHr' | 'fetalHr' | 'pph',
    label: string,
    unit: string,
    range: string,
    read: (v: VitalSignEntry) => number | null,
    words: (value: number) => string,
  ): VitalReading => {
    const last = latest(vitals, read);
    const status = last && judge(last.value, VITAL_LIMITS[key]);
    return {
      key,
      label,
      unit,
      range,
      value: last && last.value.toLocaleString('en-US'),
      status,
      words: last && status !== 'normal' ? words(last.value) : null,
      measuredAt: last?.measuredAt ?? null,
      history: history(vitals, read),
      limits: VITAL_LIMITS[key],
    };
  };
  const pace = (value: number, l: VitalLimits) => (value > l.normalMax ? 'เร็ว' : 'ช้า');

  return [
    {
      key: 'bp',
      label: 'ความดันโลหิต',
      unit: 'mmHg',
      range: 'ปกติ: 90-139/60-89 mmHg',
      value: bp && `${bp.value.sbp}/${bp.value.dbp}`,
      status: bpVerdict && bpVerdict.status,
      words: bpVerdict && bpVerdict.status !== 'normal' ? bpVerdict.words : null,
      measuredAt: bp?.measuredAt ?? null,
      history: history(vitals, (v) => v.sbp),
      limits: VITAL_LIMITS.sbp,
    },
    single(
      'fetalHr',
      'ชีพจรทารก',
      'bpm',
      'ปกติ: 110-160 bpm',
      (v) => toBpm(v.fetalHr),
      (v) => `หัวใจทารก${pace(v, VITAL_LIMITS.fetalHr)} ${v}`,
    ),
    single(
      'maternalHr',
      'ชีพจรมารดา',
      'bpm',
      'ปกติ: 60-100 bpm',
      (v) => v.maternalHr,
      (v) => `ชีพจร${pace(v, VITAL_LIMITS.maternalHr)} ${v}`,
    ),
    single(
      'pph',
      'เลือดออกหลังคลอด',
      'ml',
      'ปกติ: < 500 ml',
      (v) => v.pphAmountMl,
      (v) => `เลือดออกหลังคลอด ${v.toLocaleString('en-US')} มล.`,
    ),
  ];
}

// ------------------------------------------------------- the line under her name

/** Each entry is one finding, never broken across lines. */
export interface PatientAttention {
  attention?: string[];
  attentionTone?: AttentionTone;
}

export function patientAttention({
  laborStatus,
  readings,
  cpdScore,
  watch = null,
}: {
  laborStatus: string;
  readings: readonly VitalReading[];
  cpdScore: number | null;
  watch?: MaternalWatch | null;
}): PatientAttention {
  // Once she has left, her last readings are history, not an alarm.
  if (laborStatus !== 'ACTIVE' && laborStatus !== 'DELIVERED') return {};
  const words = (status: VitalStatus) =>
    readings.flatMap((r) => (r.status === status && r.words ? [r.words] : []));

  const alarms = [...words('critical'), ...watchWords(watch, 'danger', readings)];
  // CPD is about whether this birth will obstruct; after the birth it is over.
  if (laborStatus === 'ACTIVE' && cpdScore !== null && isHighRisk(cpdScore)) {
    alarms.push(`คะแนน CPD สูง ${cpdScore}`);
  }
  if (alarms.length > 0) return { attention: alarms, attentionTone: 'urgent' };
  const borderline = [...words('warning'), ...watchWords(watch, 'warn', readings)];
  if (borderline.length > 0) return { attention: borderline, attentionTone: 'warn' };
  const measured = readings.some((r) => r.value !== null);
  return {
    attention: [measured ? 'สัญญาณชีพล่าสุดปกติ' : 'ยังไม่มีบันทึกสัญญาณชีพ'],
    attentionTone: 'calm',
  };
}

/** What the watch adds to the readings: ratios, and a pressure with protein. */
function watchWords(
  watch: MaternalWatch | null,
  level: WatchLevel,
  readings: readonly VitalReading[],
): string[] {
  const named = readings.flatMap((r) =>
    r.status === LEVEL_STATUS[level] && r.words ? [r.words] : [],
  );
  const at = (key: VitalReading['key']) =>
    readings.some((r) => r.key === key && r.status === LEVEL_STATUS[level]);
  const ratio = watch?.shock.level === level;
  const told = [
    ...(ratio || at('maternalHr') ? [MEOWS_BANDS.pulse.labelTh] : []),
    ...(ratio || at('bp') ? [MEOWS_BANDS.sbp.labelTh] : []),
    ...(at('bp') ? [MEOWS_BANDS.dbp.labelTh] : []),
  ];
  return watchFindings(watch ?? {})
    .filter(({ item }) => item.level === level)
    .flatMap(({ key, item }) => {
      if (key === 'shock') return [item.label];
      if (key === 'meows') {
        // The card below lists every sign; here, only a cause not yet named.
        const worst = item.reasons
          .slice(0, 1)
          .filter((r) => !told.some((sign) => r.startsWith(sign)));
        return [[item.label, ...worst].join(' ')];
      }
      if (key === 'pph') return named.some((w) => w.includes('เลือดออก')) ? [] : [item.label];
      return named.includes(item.label) ? [] : [[item.label, ...item.reasons].join(' ')];
    });
}
const LEVEL_STATUS: Partial<Record<WatchLevel, VitalStatus>> = {
  danger: 'critical',
  warn: 'warning',
};

// ---------------------------------------------------------------- CPD factors

export type Severity = 'normal' | 'borderline' | 'abnormal' | 'unknown';
export type FactorKey = keyof typeof CPD_FACTOR_MAX_SCORES;

export type ClinicalValues = Pick<
  Patient,
  | 'gravida'
  | 'gaWeeks'
  | 'gaDay'
  | 'ancCount'
  | 'heightCm'
  | 'weightKg'
  | 'weightDiffKg'
  | 'prePregnancyWeightKg'
  | 'fundalHeightCm'
  | 'usWeightG'
  | 'hematocritPct'
>;

export interface FactorRow {
  key: FactorKey;
  name: string;
  value: string | null;
  severity: Severity;
  note?: string;
  /** What it adds to the stored score; null = no score, or not in it. */
  points: number | null;
  max: number;
}

const FACTORS = Object.keys(CPD_FACTOR_MAX_SCORES) as FactorKey[];

/** Same bands as the score itself, so a value never contradicts its points. */
function byPoints(key: FactorKey, value: number): Severity {
  const points = CPD_FACTOR_WEIGHTS[key].evaluate(value);
  return points >= 2 ? 'abnormal' : points > 0 ? 'borderline' : 'normal';
}

const positive = (v: number | null): v is number => v !== null && v > 0;

/** Weight gain, and the two weights behind it when both are known. */
function weightGain(p: ClinicalValues): { gain: number | null; before: number | null } {
  const stated = p.weightDiffKg;
  const before = positive(p.prePregnancyWeightKg)
    ? p.prePregnancyWeightKg
    : positive(p.weightKg) && positive(stated)
      ? Number((p.weightKg - stated).toFixed(1))
      : null;
  const derived =
    positive(p.weightKg) && positive(p.prePregnancyWeightKg)
      ? Number((p.weightKg - p.prePregnancyWeightKg).toFixed(1))
      : null;
  return { gain: stated ?? derived, before };
}

const GA_SEVERITY: Partial<Record<string, Severity>> = {
  ok: 'normal',
  warn: 'borderline',
  danger: 'abnormal',
};

type Finding = Pick<FactorRow, 'value' | 'severity' | 'note'>;
const UNKNOWN: Finding = { value: null, severity: 'unknown' };

function finding(
  value: number | null | undefined,
  read: (v: number) => { severity: Severity; note?: string; text?: string },
): Finding {
  if (value == null) return UNKNOWN;
  const { text, ...rest } = read(value);
  return { value: text ?? String(value), ...rest };
}

function factorFinding(key: FactorKey, p: ClinicalValues): Finding {
  switch (key) {
    case 'gravida':
      // A first pregnancy adds points but is nothing abnormal.
      return finding(p.gravida, () => ({ severity: 'normal' }));
    case 'ancCount':
      return finding(p.ancCount, (v) =>
        v < 4
          ? { severity: 'abnormal', note: 'ต่ำกว่ามาตรฐาน' }
          : v < 8
            ? { severity: 'borderline', note: 'ยังไม่ครบ 8' }
            : { severity: 'normal' },
      );
    case 'gaWeeks':
      return finding(p.gaWeeks, (v) => {
        const term = classifyGaTerm(v);
        return {
          text: formatGa(v, p.gaDay),
          severity: (term && GA_SEVERITY[GA_TERM_TONE[term]]) ?? 'normal',
          note: term && term !== 'term' ? GA_TERM_LABEL_TH[term] : undefined,
        };
      });
    case 'heightCm':
      return finding(p.heightCm, (v) => ({ severity: byPoints(key, v) }));
    case 'weightDiffKg': {
      const { gain, before } = weightGain(p);
      return finding(gain, (v) => ({
        text: `${v >= 0 ? '+' : ''}${v}`,
        severity: byPoints(key, v),
        note:
          before !== null && positive(p.weightKg) ? `จาก ${before} เป็น ${p.weightKg}` : undefined,
      }));
    }
    case 'fundalHeightCm':
      return finding(p.fundalHeightCm, (v) =>
        v < 28 ? { severity: 'abnormal', note: 'เล็กกว่าเกณฑ์' } : { severity: byPoints(key, v) },
      );
    case 'usWeightG':
      return finding(p.usWeightG, (v) => ({
        text: v.toLocaleString('en-US'),
        severity: byPoints(key, v),
        note: v > 4000 ? 'ทารกตัวโต' : undefined,
      }));
    case 'hematocritPct':
      return finding(p.hematocritPct, (v) => {
        if (byPoints(key, v) !== 'normal') {
          return { severity: 'abnormal', note: v < 27 ? 'ซีดรุนแรง' : 'ซีด' };
        }
        return v < 33 ? { severity: 'borderline', note: 'ซีดเล็กน้อย' } : { severity: 'normal' };
      });
  }
}

/** The eight CPD factors with their values. With a score, the ones that raise
 *  it come first; a factor HOSxP never sent comes last. */
export function cpdFactorRows(
  p: ClinicalValues,
  cpd: Pick<NonNullable<PatientDetailResponse['cpdScore']>, 'factors' | 'missingFactors'> | null,
): FactorRow[] {
  const rows = FACTORS.map((key): FactorRow => {
    // The API stores what each factor ADDED to the score, not its raw value,
    // and PGlite/pg return NUMERIC columns as text.
    const stored = cpd && !cpd.missingFactors.includes(key) ? cpd.factors[key] : null;
    return {
      key,
      name: CPD_FACTOR_WEIGHTS[key].nameTh,
      ...factorFinding(key, p),
      points: stored == null ? null : Number(stored),
      max: CPD_FACTOR_MAX_SCORES[key],
    };
  });
  const order = (r: FactorRow) => (r.value === null && !r.points ? -1 : (r.points ?? 0));
  return rows.sort((a, b) => order(b) - order(a));
}

// ------------------------------------------------------------ on admission

export type AdmissionValues = Pick<
  Patient,
  | 'bpSystolicAdmit'
  | 'bpDiastolicAdmit'
  | 'pulseAdmit'
  | 'rrAdmit'
  | 'temperatureAdmit'
  | 'cervicalOpenCmAdmit'
  | 'effacementPctAdmit'
  | 'stationAdmit'
>;

type Verdict = { tone?: FactTone; note?: string };

function admissionBp(sbp: number | null, dbp: number | null): Verdict {
  // A half that was not recorded is unknown, not zero.
  const over = (s: number, d: number) => (sbp ?? 0) >= s || (dbp ?? 0) >= d;
  if (over(160, 110)) return { tone: 'danger', note: 'สูงมาก' };
  if (over(140, 90)) return { tone: 'warn', note: 'สูง' };
  if ((sbp ?? Infinity) < 90 || (dbp ?? Infinity) < 60) return { tone: 'warn', note: 'ต่ำ' };
  return {};
}

function admissionPulse(v: number): Verdict {
  if (v >= 100) return { tone: v >= 120 ? 'danger' : 'warn', note: 'เร็ว' };
  if (v < 60) return { tone: v < 50 ? 'danger' : 'warn', note: 'ช้า' };
  return {};
}

function admissionTemperature(v: number): Verdict {
  if (v >= 38.5) return { tone: 'danger', note: 'ไข้' };
  if (v >= 37.5) return { tone: 'warn', note: 'สูง' };
  return v < 35.5 ? { tone: 'danger', note: 'ต่ำ' } : {};
}

function admissionCervix(v: number): Verdict {
  if (v >= 8) return { tone: 'danger', note: 'มาถึงใกล้คลอด' };
  return isActivePhase(v)
    ? { tone: 'warn', note: LABOUR_PHASE_LABEL_TH.active }
    : { note: LABOUR_PHASE_LABEL_TH.latent };
}

/** Vitals and cervix at the moment of admission; only what was recorded. */
export function admissionFindings(p: AdmissionValues): Fact[] {
  const { bpSystolicAdmit: sbp, bpDiastolicAdmit: dbp } = p;
  const pulse = p.pulseAdmit;
  const temperature = p.temperatureAdmit;
  const cervix = p.cervicalOpenCmAdmit;
  const facts: Array<Fact | null> = [
    sbp === null && dbp === null
      ? null
      : {
          label: 'ความดันโลหิต',
          value: `${sbp ?? '—'}/${dbp ?? '—'}`,
          unit: 'mmHg',
          ...admissionBp(sbp, dbp),
        },
    pulse === null ? null : { label: 'ชีพจร', value: pulse, unit: 'bpm', ...admissionPulse(pulse) },
    temperature === null
      ? null
      : {
          label: 'อุณหภูมิ',
          value: temperature.toFixed(1),
          unit: '°C',
          ...admissionTemperature(temperature),
        },
    p.rrAdmit === null ? null : { label: 'หายใจ', value: p.rrAdmit, unit: 'ครั้ง/นาที' },
    cervix === null
      ? null
      : { label: 'ปากมดลูก', value: cervix, unit: 'ซม.', ...admissionCervix(cervix) },
    p.effacementPctAdmit === null
      ? null
      : { label: 'ความบาง (Effacement)', value: p.effacementPctAdmit, unit: '%' },
    p.stationAdmit ? { label: 'ระดับส่วนนำ (Station)', value: p.stationAdmit } : null,
  ];
  return facts.filter((f): f is Fact => f !== null);
}

// ------------------------------------------------------------------- wording

/** "G2 P1 A0 L1", with only the parts HOSxP sent. */
export function formatGpal(
  p: Pick<Patient, 'gravida' | 'para' | 'abortion' | 'livingChildren'>,
): string | null {
  if (p.gravida === null) return null;
  return [
    `G${p.gravida}`,
    p.para !== null && `P${p.para}`,
    p.abortion !== null && `A${p.abortion}`,
    p.livingChildren !== null && `L${p.livingChildren}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** "39⁺2" for 39 weeks 2 days. */
export function formatGa(weeks: number, day: number | null | undefined): string {
  return day ? `${weeks}⁺${day}` : String(weeks);
}
