// What one bed tile says about its patient: four main facts, every other value
// that was recorded, and the names of what was not. Pure, so the promise that a
// recorded value is never hidden can be tested field by field.
import { isBedTileSectionEmpty } from '@/config/ward-display';
import { withThaiOffset } from '@/lib/hosxp-date';
import { evaluateWatch, type MaternalWatch, type WatchReading } from '@/services/maternal-watch';
import type { BedOccupancy, BedOccupancyFull } from '@/types/maternity-ward';

export interface BedFact {
  label: string;
  /** null = no record; the main row shows it as a dash. */
  value: string | null;
  /** A second, smaller line under the value. */
  note?: string;
  /** Colours the note; only for a value past a warning threshold. */
  noteTone?: 'danger' | 'warn';
}

export interface BedTileFacts {
  /** Blood pressure, pulse, fetal heart, contractions. Empty when none is recorded. */
  main: BedFact[];
  /** Recorded values only. */
  details: BedFact[];
  /** Thai names of what has no record. The cervix is not here: it has its own scale. */
  missing: string[];
}

/** The drawer opens on the ward feed's row, but its type promises only the base
 *  fields; a field that is not there counts as not recorded. */
export type OccupantFacts = BedOccupancy & Partial<BedOccupancyFull>;

/** Facts about the admission rather than how she is now. */
export const ADMISSION_FACT_LABELS: ReadonlySet<string> = new Set([
  'แพทย์',
  'สิทธิ',
  'ร่างกาย',
  'อาการแรกรับ',
]);

function text(v: unknown, suffix = ''): string | null {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  return `${v}${suffix}`;
}

function decimal(v: number | null | undefined, digits = 1): string | null {
  if (v === null || v === undefined || Number.isNaN(v)) return null;
  return v.toFixed(digits).replace(/\.0+$/, '');
}

function join(parts: Array<string | null>): string | null {
  return parts.filter((p) => p !== null).join(' ') || null;
}

function bloodPressure(o: OccupantFacts): string | null {
  if (o.last_bp_sys == null && o.last_bp_dia == null) return null;
  return `${o.last_bp_sys ?? '—'}/${o.last_bp_dia ?? '—'}`;
}

function bodyMetrics(o: OccupantFacts): string | null {
  const weight = decimal(o.last_weight ?? o.admit_bw_kg);
  const height = decimal(o.last_height ?? o.patient_height, 0);
  const bsa = decimal(o.last_bsa, 2);
  return join([weight && `BW ${weight} kg`, height && `Ht ${height} cm`, bsa && `BSA ${bsa}`]);
}

/**
 * Shock index, pressure and MEOWS from the tile's own live nurse note: every
 * value in it was taken together. Risk factors are not in this feed; they come
 * from useLaborRisk.
 */
export function bedWatch(
  o: OccupantFacts,
  now: Date,
): Pick<MaternalWatch, 'shock' | 'pih' | 'meows'> {
  const at =
    o.last_assess_date && o.last_assess_time
      ? new Date(withThaiOffset(`${o.last_assess_date.slice(0, 10)}T${o.last_assess_time}`))
      : null;
  // Without a time nobody can say the note is recent.
  const readings: WatchReading[] =
    at && !Number.isNaN(at.getTime())
      ? [
          {
            at: at.toISOString(),
            pulse: o.last_pulse ?? null,
            sbp: o.last_bp_sys ?? null,
            dbp: o.last_bp_dia ?? null,
            respiratoryRate: o.last_rr ?? null,
            temperature: o.last_temp ?? null,
            spo2: o.last_spo2 ?? null,
            bloodLossMl: null,
            urineProtein: null,
          },
        ]
      : [];
  const { shock, pih, meows } = evaluateWatch(
    { readings, deliveredAt: null, factors: [], factorsKnown: false },
    now,
  );
  return { shock, pih, meows };
}

export function bedTileFacts(o: OccupantFacts, now: Date = new Date()): BedTileFacts {
  const { shock } = bedWatch(o, now);
  const shockNote: Pick<BedFact, 'note' | 'noteTone'> =
    shock.value === null
      ? {}
      : {
          note: shock.label,
          ...(shock.level === 'danger' || shock.level === 'warn' ? { noteTone: shock.level } : {}),
        };
  const contractionNote = join([text(o.last_contr_duration, ' วินาที'), text(o.last_contr_strength)]);
  const vitals: BedFact[] = [
    { label: 'ความดัน', value: bloodPressure(o) },
    { label: 'ชีพจร', value: text(o.last_pulse), ...shockNote },
  ];
  const labour: BedFact[] = [
    { label: 'หัวใจทารก', value: text(o.last_fhr) },
    {
      label: 'หดรัดตัว',
      value: text(o.last_contr_freq, ' ใน 10 นาที'),
      ...(contractionNote ? { note: contractionNote } : {}),
    },
  ];
  const all = [...vitals, ...labour];
  const main = all.some((f) => f.value !== null || f.note) ? all : [];

  const otherVitals: BedFact[] = [
    { label: 'อุณหภูมิ', value: text(o.last_temp?.toFixed(1), ' °C') },
    { label: 'หายใจ', value: text(o.last_rr) },
    { label: 'SpO₂ RA', value: text(o.last_spo2) },
  ];
  const progress: BedFact[] = [
    { label: 'ส่วนนำ', value: text(o.last_station) },
    { label: 'ถุงน้ำ', value: text(o.last_amniotic) },
    { label: 'ปวด', value: text(o.last_pain, '/10') },
  ];
  const details = [
    ...otherVitals,
    { label: 'O₂', value: text(o.last_spo2_o2) },
    ...progress,
    { label: 'IV', value: text(o.last_iv_fluids) },
    { label: 'Oxytocin', value: text(o.last_oxytocin_uml, ' mU/นาที') },
    { label: 'หยด', value: text(o.last_oxytocin_drops, ' หยด/นาที') },
    { label: 'แพทย์', value: text(o.incharge_doctor_name) },
    { label: 'สิทธิ', value: text(o.pttype_name) },
    { label: 'ร่างกาย', value: bodyMetrics(o) },
    { label: 'อาการแรกรับ', value: text(o.prediag) },
  ].filter((f) => f.value !== null);

  const names = (facts: BedFact[]) => facts.filter((f) => f.value === null).map((f) => f.label);
  const missing = [
    ...(isBedTileSectionEmpty(o, 'vitals')
      ? ['สัญญาณชีพ']
      : // A gap in the main row is already on screen as a dash.
        names([...(main.length === 0 ? vitals : []), ...otherVitals]).map((n) =>
          n.replace(' RA', ''),
        )),
    ...(main.length === 0 ? ['การหดรัดตัวและหัวใจทารก'] : []),
    ...names(progress),
    ...(isBedTileSectionEmpty(o, 'fluids') ? ['สารน้ำและยา'] : []),
    ...(isBedTileSectionEmpty(o, 'admission') ? ['แพทย์และสิทธิ'] : []),
  ];

  return { main, details, missing };
}
