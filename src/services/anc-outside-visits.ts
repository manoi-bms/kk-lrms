/**
 * Antenatal visits a woman made at another facility, as her own hospital
 * recorded them in HOSxP (person_anc_other_precare). HOSxP keeps the date and
 * the place but no measurements, so they count as care received and nothing
 * more is read into them.
 */
import { v4 as uuidv4 } from 'uuid';
import type { DatabaseAdapter } from '@/db/adapter';
import { plausibleVital } from '@/config/vital-plausibility';
import { toIsoDate } from '@/lib/dates';
import { parseHosxpEventDate } from '@/lib/hosxp-date';

export interface AncOutsideVisit {
  date: string;
  visitNumber?: number | null;
  /** 5-digit code of the facility she went to. */
  hcode?: string | null;
  hospitalName?: string | null;
}

/** More than any pregnancy needs; a longer list is a sender's mistake. */
const MAX_PER_PATIENT = 40;
const HCODE_WIDTH = 9;
const NAME_WIDTH = 200;
const WEEK_MS = 7 * 86_400_000;

function text(value: unknown, width: number): string | null {
  const t = typeof value === 'string' ? value.trim() : '';
  return t !== '' && t.length <= width ? t : null;
}

/** The sender's list, or null when none was sent and nothing may change. */
export function readOutsideVisits(value: unknown): AncOutsideVisit[] | null {
  if (!Array.isArray(value)) return null;
  return value
    .slice(0, MAX_PER_PATIENT)
    .filter((v): v is AncOutsideVisit => typeof v?.date === 'string');
}

/**
 * Replaces the outside visits this hospital recorded for one pregnancy. A day
 * that already has a visit is left alone, so nothing is counted twice, and a
 * date outside this pregnancy is dropped. Returns how many were stored.
 */
export async function replaceOutsideVisits(
  tx: DatabaseAdapter,
  journeyId: string,
  hospitalId: string,
  visits: readonly AncOutsideVisit[],
): Promise<number> {
  await tx.execute(
    `DELETE FROM cached_anc_visits
      WHERE journey_id = ? AND hospital_id = ? AND recorded_elsewhere IS TRUE`,
    [journeyId, hospitalId],
  );
  if (visits.length === 0) return 0;

  const onRecord = await tx.query<{ visit_date: string | Date }>(
    `SELECT visit_date FROM cached_anc_visits WHERE journey_id = ?`,
    [journeyId],
  );
  const taken = new Set(onRecord.map((r) => toIsoDate(r.visit_date)));
  const [journey] = await tx.query<{ lmp: string | Date | null }>(
    `SELECT lmp FROM maternal_journeys WHERE id = ?`,
    [journeyId],
  );
  const lmp = toIsoDate(journey?.lmp);
  const now = new Date().toISOString();
  let stored = 0;
  for (const v of visits) {
    const day = parseHosxpEventDate(v.date)?.slice(0, 10);
    if (!day || taken.has(day)) continue;
    const weeks = lmp ? Math.floor((Date.parse(day) - Date.parse(lmp)) / WEEK_MS) : null;
    const gaWeeks = plausibleVital('gaWeeks', weeks);
    if (weeks !== null && gaWeeks === null) continue;
    taken.add(day);
    await tx.execute(
      `INSERT INTO cached_anc_visits
         (id, journey_id, hospital_id, visit_date, visit_number, ga_weeks,
          recorded_elsewhere, elsewhere_hcode, elsewhere_name, synced_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, TRUE, ?, ?, ?, ?)`,
      [
        uuidv4(),
        journeyId,
        hospitalId,
        day,
        Number.isInteger(v.visitNumber) ? v.visitNumber : 0,
        gaWeeks,
        text(v.hcode, HCODE_WIDTH),
        text(v.hospitalName, NAME_WIDTH),
        now,
        now,
      ],
    );
    stored++;
  }
  return stored;
}
