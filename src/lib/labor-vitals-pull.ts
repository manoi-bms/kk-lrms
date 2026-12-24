// Vital signs of women admitted for labour, from the two places HOSxP keeps
// them: the inpatient nurse note, and the labour record's reading taken after
// the placenta (with blood loss). Runs in the hospital's browser.
import { intOrNull, numOrNull, strOrNull } from '@/lib/hosxp-row';
import { normalizeHosxpDate, withThaiOffset } from '@/lib/hosxp-date';
import { plausibleVital, type VitalName } from '@/config/vital-plausibility';

type Row = Record<string, unknown>;

export type VitalSource = 'nurse_note' | 'delivery';

export interface LaborVitalReading {
  an: string;
  source: VitalSource;
  measuredAt: string;
  pulse: number | null;
  sbp: number | null;
  dbp: number | null;
  respiratoryRate: number | null;
  temperature: number | null;
  spo2: number | null;
  bloodLossMl: number | null;
}

export interface LaborVitalsSection {
  readings: LaborVitalReading[];
  /** The women asked about, with or without readings. */
  ans: string[];
  /** Both sources answered in full, so a reading missing here is gone there. */
  complete: boolean;
}

/** Far above a full ward: about 10 notes a day for each admitted woman. */
export const LABOR_VITALS_ROW_LIMIT = 2000;

const admitted = (table: string) => `
    FROM ${table}
    JOIN ipt i ON i.an = t.an
    JOIN ward w ON w.ward = i.ward AND w.is_maternity_ward = 'Y'
   WHERE i.confirm_discharge = 'N'
     AND i.ipt_admit_type_id = 3`;

/** `extended`: SpO2 and measured blood loss, which old HOSxP builds lack. */
export const nurseNoteVitalsSql = (extended: boolean): string => `
  SELECT t.an, t.note_date, t.note_time, t.bp_systolic, t.bp_diastolic,
         t.pulse, t.heart_rate, t.respiratory_rate, t.temperature${
           extended ? ',\n         t.spo2_ra, t.spo2_o2, t.fluid_blood_loss_int' : ''
         }${admitted('ipd_nurse_note t')}
   ORDER BY t.note_date DESC, t.note_time DESC
   LIMIT ${LABOR_VITALS_ROW_LIMIT}`;

export const deliveryVitalsSql = (): string => `
  SELECT t.an, t.labour_finishdate, t.labour_finishtime,
         t.placenta_bloodloss, t.placenta_bps, t.placenta_bpd, t.placenta_heart${admitted('labor t')}
     AND t.labour_finishdate IS NOT NULL
   ORDER BY t.labour_finishdate DESC, t.labour_finishtime DESC
   LIMIT ${LABOR_VITALS_ROW_LIMIT}`;

const real = (name: VitalName, value: unknown) => plausibleVital(name, numOrNull(value));

function thaiTime(date: unknown, clock: string): string | null {
  const day = normalizeHosxpDate(strOrNull(date))?.slice(0, 10);
  const at = day ? withThaiOffset(`${day}T${clock}`) : null;
  return at !== null && Number.isFinite(Date.parse(at)) ? at : null;
}

const hasValue = (r: LaborVitalReading) =>
  [r.pulse, r.sbp, r.dbp, r.respiratoryRate, r.temperature, r.spo2, r.bloodLossMl].some(
    (v) => v !== null,
  );

function fromNote(row: Row): LaborVitalReading | null {
  const an = strOrNull(row.an);
  const clock = strOrNull(row.note_time);
  const measuredAt = clock ? thaiTime(row.note_date, clock) : null;
  if (!an || !measuredAt) return null;
  return {
    an,
    source: 'nurse_note',
    measuredAt,
    pulse: real('pulse', row.pulse) ?? real('pulse', row.heart_rate),
    sbp: real('sbp', row.bp_systolic),
    dbp: real('dbp', row.bp_diastolic),
    respiratoryRate: real('respiratoryRate', row.respiratory_rate),
    temperature: real('temperature', row.temperature),
    spo2: real('spo2', row.spo2_ra) ?? real('spo2', row.spo2_o2),
    bloodLossMl: real('bloodLossMl', intOrNull(row.fluid_blood_loss_int)),
  };
}

function fromDelivery(row: Row): LaborVitalReading | null {
  const an = strOrNull(row.an);
  const clock = strOrNull(row.labour_finishtime);
  const measuredAt = thaiTime(row.labour_finishdate, clock ?? '00:00:00');
  if (!an || !measuredAt) return null;
  // Blood loss belongs to the birth whatever the hour. A pressure with no time
  // cannot be ranked against the others, so it is left out.
  const timed = (name: VitalName, value: unknown) => (clock ? real(name, value) : null);
  return {
    an,
    source: 'delivery',
    measuredAt,
    pulse: timed('pulse', row.placenta_heart),
    sbp: timed('sbp', row.placenta_bps),
    dbp: timed('dbp', row.placenta_bpd),
    respiratoryRate: null,
    temperature: null,
    spo2: null,
    bloodLossMl: real('bloodLossMl', row.placenta_bloodloss),
  };
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';
const orNull = (err: unknown): null => {
  if (isAbort(err)) throw err;
  return null;
};

/** Null when there is nobody to ask about or neither source answered. */
export async function pullLaborVitals(
  run: (sql: string) => Promise<Row[]>,
  ans: string[],
): Promise<LaborVitalsSection | null> {
  if (ans.length === 0) return null;
  const [notes, births] = await Promise.all([
    run(nurseNoteVitalsSql(true)).catch(async (err) => {
      if (isAbort(err)) throw err;
      return run(nurseNoteVitalsSql(false)).catch(orNull);
    }),
    run(deliveryVitalsSql()).catch(orNull),
  ]);
  if (notes === null && births === null) return null;
  const wanted = new Set(ans);
  return {
    ans,
    complete: [notes, births].every((r) => r !== null && r.length < LABOR_VITALS_ROW_LIMIT),
    readings: [...(notes ?? []).map(fromNote), ...(births ?? []).map(fromDelivery)].filter(
      (r): r is LaborVitalReading => r !== null && wanted.has(r.an) && hasValue(r),
    ),
  };
}
