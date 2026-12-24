// Every recorded vital sign of a woman, whichever form it was written on.
import type { DatabaseAdapter } from '@/db/adapter';
import { toIsoString } from '@/lib/dates';
import type { ContractionEntry } from '@/types/api';
import type { WatchReading } from '@/services/maternal-watch';

export interface VitalReading extends WatchReading {
  /** Null for rows that were not synced (demo data). */
  source: 'nurse_note' | 'delivery' | 'partograph' | 'admission' | null;
  fetalHr: string | null;
}

type Row = Omit<VitalReading, 'at'> & { patientId: string; at: string };

/** Oldest first, one reading per time point: when two forms hold the same
 *  minute, the later-listed form only fills what the first left blank. */
export async function loadVitalReadings(
  db: DatabaseAdapter,
  patientIds: readonly string[],
): Promise<Map<string, VitalReading[]>> {
  const byPatient = new Map<string, Map<string, VitalReading>>();
  if (patientIds.length === 0) return new Map();
  const marks = patientIds.map(() => '?').join(', ');
  const rows = await db.query<Row>(
    `SELECT patient_id AS "patientId", measured_at AS "at", source, 1 AS form,
            maternal_hr AS "pulse", sbp, dbp, respiratory_rate AS "respiratoryRate",
            temperature, spo2, pph_amount_ml AS "bloodLossMl",
            NULL AS "urineProtein", fetal_hr AS "fetalHr"
       FROM cached_vital_signs WHERE patient_id IN (${marks})
     UNION ALL
     SELECT patient_id, observe_datetime, 'partograph', 2,
            pulse, bp_systolic, bp_diastolic, NULL,
            temperature, NULL, NULL, urine_protein, CAST(fetal_heart_rate AS VARCHAR)
       FROM cached_partograph_observations WHERE patient_id IN (${marks})
     UNION ALL
     SELECT id, admit_date, 'admission', 3,
            pulse_admit, bp_systolic_admit, bp_diastolic_admit, rr_admit,
            temperature_admit, NULL, NULL, NULL, NULL
       FROM cached_patients WHERE id IN (${marks})
        AND COALESCE(pulse_admit, bp_systolic_admit, bp_diastolic_admit, rr_admit) IS NOT NULL
     ORDER BY 2, 4`,
    [...patientIds, ...patientIds, ...patientIds],
  );
  for (const { patientId, ...row } of rows) {
    const at = toIsoString(row.at);
    if (at === null) continue;
    const times = byPatient.get(patientId) ?? new Map<string, VitalReading>();
    byPatient.set(patientId, times);
    const seen = times.get(at);
    const reading: VitalReading = {
      at,
      source: row.source,
      pulse: row.pulse,
      sbp: row.sbp,
      dbp: row.dbp,
      respiratoryRate: row.respiratoryRate,
      temperature: row.temperature,
      spo2: row.spo2,
      bloodLossMl: row.bloodLossMl,
      urineProtein: row.urineProtein,
      fetalHr: row.fetalHr,
    };
    times.set(at, seen ? fillBlanks(seen, reading) : reading);
  }
  return new Map([...byPatient].map(([id, times]) => [id, [...times.values()]]));
}

/** A pressure is one measurement, so its halves never come from two forms. */
function fillBlanks(first: VitalReading, second: VitalReading): VitalReading {
  const { sbp, dbp } = first.sbp !== null || first.dbp !== null ? first : second;
  return {
    ...first,
    sbp,
    dbp,
    pulse: first.pulse ?? second.pulse,
    respiratoryRate: first.respiratoryRate ?? second.respiratoryRate,
    temperature: first.temperature ?? second.temperature,
    spo2: first.spo2 ?? second.spo2,
    bloodLossMl: first.bloodLossMl ?? second.bloodLossMl,
    urineProtein: first.urineProtein ?? second.urineProtein,
    fetalHr: first.fetalHr ?? second.fetalHr,
  };
}

const INTENSITY: Record<string, ContractionEntry['intensity']> = {
  mild: 'MILD',
  moderate: 'MODERATE',
  strong: 'STRONG',
};

/** Contractions as written on the partograph, oldest first. */
export async function loadContractions(
  db: DatabaseAdapter,
  patientId: string,
): Promise<ContractionEntry[]> {
  const rows = await db.query<{
    at: string;
    per10Min: number | null;
    durationSec: number | null;
    strength: string | null;
  }>(
    `SELECT observe_datetime AS "at", contraction_per_10min AS "per10Min",
            contraction_duration_sec AS "durationSec", contraction_strength AS "strength"
       FROM cached_partograph_observations
      WHERE patient_id = ?
        AND (contraction_per_10min IS NOT NULL OR contraction_duration_sec IS NOT NULL
             OR contraction_strength IS NOT NULL)
      ORDER BY observe_datetime`,
    [patientId],
  );
  return rows.map((r) => ({
    measuredAt: toIsoString(r.at) ?? '',
    per10Min: r.per10Min,
    durationSec: r.durationSec,
    intensity: (r.strength && INTENSITY[r.strength.toLowerCase()]) || null,
  }));
}
