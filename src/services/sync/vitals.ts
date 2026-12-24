// Vital signs sent by hospital browsers → cached_vital_signs.
import { randomUUID } from 'crypto';
import type { DatabaseAdapter } from '@/db/adapter';
import { plausibleBp, plausibleVital, type VitalName } from '@/config/vital-plausibility';
import type { LaborVitalReading, LaborVitalsSection } from '@/lib/labor-vitals-pull';
import { toIsoString } from '@/lib/dates';
import { isPlausibleEventDate } from '@/lib/hosxp-date';

const MAX_READINGS = 5000;
const MAX_AN_LENGTH = 20;

const isAn = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= MAX_AN_LENGTH;

/** The section crosses a trust boundary: keep only what is usable. */
export function parseLaborVitals(raw: unknown): LaborVitalsSection | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { readings, ans, complete } = raw as Record<string, unknown>;
  if (!Array.isArray(readings) || !Array.isArray(ans)) return null;
  const kept = readings.slice(0, MAX_READINGS).flatMap((r): LaborVitalReading[] => {
    if (typeof r !== 'object' || r === null) return [];
    const row = r as Record<string, unknown>;
    const { an, measuredAt } = row;
    if (!isAn(an) || typeof measuredAt !== 'string' || !isPlausibleEventDate(measuredAt)) return [];
    const real = (name: VitalName) =>
      typeof row[name] === 'number' ? plausibleVital(name, row[name]) : null;
    return [
      {
        an,
        source: row.source === 'delivery' ? 'delivery' : 'nurse_note',
        measuredAt: new Date(measuredAt).toISOString(),
        pulse: real('pulse'),
        ...plausibleBp(real('sbp'), real('dbp')),
        respiratoryRate: real('respiratoryRate'),
        temperature: real('temperature'),
        spo2: real('spo2'),
        bloodLossMl: real('bloodLossMl'),
      },
    ];
  });
  return {
    readings: kept,
    ans: ans.filter(isAn),
    complete: complete === true && readings.length <= MAX_READINGS,
  };
}

const COLUMNS = [
  'maternal_hr',
  'sbp',
  'dbp',
  'respiratory_rate',
  'temperature',
  'spo2',
  'pph_amount_ml',
] as const;
type Values = Record<(typeof COLUMNS)[number], number | null>;
type Stored = Values & { id: string; patient_id: string; measured_at: string; source: string };

const round = (v: number | null) => (v === null ? null : Math.round(v));
const toValues = (r: LaborVitalReading): Values => ({
  maternal_hr: round(r.pulse),
  sbp: round(r.sbp),
  dbp: round(r.dbp),
  respiratory_rate: round(r.respiratoryRate),
  temperature: r.temperature === null ? null : Math.round(r.temperature * 100) / 100,
  spo2: round(r.spo2),
  pph_amount_ml: round(r.bloodLossMl),
});

/** `first` wins, `second` fills its blanks; blood loss keeps the larger. A
 *  pressure is one measurement, so its halves never come from two forms. */
function join(first: Values, second: Values): Values {
  const joined = Object.fromEntries(COLUMNS.map((c) => [c, first[c] ?? second[c]])) as Values;
  const bp = first.sbp !== null || first.dbp !== null ? first : second;
  joined.sbp = bp.sbp;
  joined.dbp = bp.dbp;
  const losses = [first.pph_amount_ml, second.pph_amount_ml].filter((v) => v !== null);
  joined.pph_amount_ml = losses.length > 0 ? Math.max(...losses) : null;
  return joined;
}

export interface PersistVitalsResult {
  /** Rows added or changed. */
  written: number;
  removed: number;
  /** Women in the push whom this hospital has no admission for. */
  unknownAn: number;
}

/**
 * Writes only what changed. After a complete pull, corrections and deletions
 * made at the hospital are followed; after a partial one, values are only added.
 */
export async function persistLaborVitals(
  db: DatabaseAdapter,
  hospitalId: string,
  section: LaborVitalsSection,
): Promise<PersistVitalsResult> {
  const ans = [...new Set(section.ans)];
  if (ans.length === 0) return { written: 0, removed: 0, unknownAn: 0 };
  const marks = (list: unknown[]) => list.map(() => '?').join(', ');
  const patients = await db.query<{ id: string; an: string }>(
    `SELECT id, an FROM cached_patients WHERE hospital_id = ? AND an IN (${marks(ans)})`,
    [hospitalId, ...ans],
  );
  const result = { written: 0, removed: 0, unknownAn: ans.length - patients.length };
  if (patients.length === 0) return result;
  const idByAn = new Map(patients.map((p) => [p.an, p.id]));

  const incoming = new Map<string, { patientId: string; at: string; source: string; v: Values }>();
  for (const r of section.readings) {
    const patientId = idByAn.get(r.an);
    if (!patientId) continue;
    const at = new Date(r.measuredAt).toISOString();
    const key = `${patientId}|${at}`;
    const same = incoming.get(key);
    const v = toValues(r);
    if (same) same.v = join(same.v, v);
    else incoming.set(key, { patientId, at, source: r.source, v });
  }

  return db.transaction(async (tx) => {
    const ids = patients.map((p) => p.id);
    const stored = await tx.query<Stored>(
      `SELECT id, patient_id, measured_at, source, ${COLUMNS.join(', ')}
         FROM cached_vital_signs WHERE source IS NOT NULL AND patient_id IN (${marks(ids)})`,
      ids,
    );
    const storedByKey = new Map(
      stored.map((s) => [`${s.patient_id}|${toIsoString(s.measured_at)}`, s]),
    );
    const now = new Date().toISOString();
    for (const [key, r] of incoming) {
      const old = storedByKey.get(key);
      const v = old && !section.complete ? join(r.v, old) : r.v;
      if (old && COLUMNS.every((c) => old[c] === v[c])) continue;
      await tx.execute(
        `INSERT INTO cached_vital_signs
           (id, patient_id, measured_at, source, ${COLUMNS.join(', ')}, synced_at, created_at)
         VALUES (?, ?, ?, ?, ${marks([...COLUMNS])}, ?, ?)
         ON CONFLICT (patient_id, measured_at) DO UPDATE SET source = EXCLUDED.source,
           ${COLUMNS.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}, synced_at = EXCLUDED.synced_at`,
        [randomUUID(), r.patientId, r.at, r.source, ...COLUMNS.map((c) => v[c]), now, now],
      );
      result.written++;
    }
    // A woman with no reading at all is more likely a gap in the pull than every
    // one of hers deleted, so hers stay; old readings are not judged anyway.
    const heard = new Set([...incoming.values()].map((r) => r.patientId));
    const gone = section.complete
      ? [...storedByKey]
          .filter(([key, s]) => !incoming.has(key) && heard.has(s.patient_id))
          .map(([, s]) => s.id)
      : [];
    if (gone.length > 0) {
      await tx.execute(`DELETE FROM cached_vital_signs WHERE id IN (${marks(gone)})`, gone);
      result.removed = gone.length;
    }
    return result;
  });
}
