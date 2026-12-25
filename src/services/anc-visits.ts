// The antenatal visits of a pregnancy as screens read them.
import type { DatabaseAdapter } from '@/db/adapter';
import { toIsoString } from '@/lib/dates';
import { parseJson } from '@/lib/json-column';
import type { AncVisitEntry } from '@/types/api';

// Tolerant parser — HOSxP / webhook may store this as a JSON string (Postgres)
// or an already-deserialized array (SQLite json column). Returns null on garbage.
function parseDangerSigns(raw: unknown): string[] | null {
  if (raw == null) return null;
  if (Array.isArray(raw)) return raw.filter((s): s is string => typeof s === 'string');
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((s): s is string => typeof s === 'string')
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function toAncVisitEntry(v: Record<string, unknown>): AncVisitEntry {
  return {
    visitDate: toIsoString(v.visit_date as string | Date) ?? '',
    visitNumber: v.visit_number as number,
    hospitalName: (v.visit_hospital_name as string | null) ?? null,
    hcode: (v.visit_hcode as string | null) ?? null,
    recordedElsewhere: v.recorded_elsewhere === true,
    gaWeeks: v.ga_weeks as number | null,
    fundalHeightCm: v.fundal_height_cm as number | null,
    weightKg: v.weight_kg as number | null,
    bpSystolic: v.bp_systolic as number | null,
    bpDiastolic: v.bp_diastolic as number | null,
    fetalHr: v.fetal_hr as number | null,
    presentation: (v.presentation as string | null) ?? null,
    engagement: (v.engagement as string | null) ?? null,
    passQuality: v.pass_quality == null ? null : !!v.pass_quality,
    urineProtein: (v.urine_protein as string | null) ?? null,
    urineGlucose: (v.urine_glucose as string | null) ?? null,
    hbGDl: v.hb_g_dl == null ? null : Number(v.hb_g_dl),
    hctPct: v.hct_pct == null ? null : Number(v.hct_pct),
    ttDoseNo: v.tt_dose_no as number | null,
    ironFolicGiven: v.iron_folic_given == null ? null : !!v.iron_folic_given,
    calciumGiven: v.calcium_given == null ? null : !!v.calcium_given,
    dangerSigns: parseDangerSigns(v.danger_signs_json),
    fetalMovementOk: v.fetal_movement_ok == null ? null : !!v.fetal_movement_ok,
    vaccinesGiven: parseJson<AncVisitEntry['vaccinesGiven']>(v.vaccines_given_json) ?? null,
    urineKetone: (v.urine_ketone as string | null) ?? null,
    urineCultureResult: (v.urine_culture_result as string | null) ?? null,
    iodineGiven: v.iodine_given == null ? null : !!v.iodine_given,
    multivitaminGiven: v.multivitamin_given == null ? null : !!v.multivitamin_given,
    vitaminDIu: (v.vitamin_d_iu as number | null) ?? null,
    nstResult: (v.nst_result as AncVisitEntry['nstResult']) ?? null,
    bppScore: (v.bpp_score as number | null) ?? null,
    umbilicalDopplerResult:
      (v.umbilical_doppler_result as AncVisitEntry['umbilicalDopplerResult']) ?? null,
    psychosocialScreen:
      parseJson<AncVisitEntry['psychosocialScreen']>(v.psychosocial_screen_json) ?? null,
  };
}

// LEFT JOIN hospitals so each visit can show where it happened (referred
// patients attend ANC across hospitals). Secondary sort by visit_number
// stabilises ties on visit_date.
const visitsSql = (where: string) => `
  SELECT cv.*, COALESCE(cv.hospital_id, mj.hospital_id) AS recorded_at_hospital_id,
         CASE WHEN cv.recorded_elsewhere IS TRUE
              THEN COALESCE(cv.elsewhere_name, eh.name) ELSE vh.name END AS visit_hospital_name,
         CASE WHEN cv.recorded_elsewhere IS TRUE
              THEN cv.elsewhere_hcode ELSE vh.hcode END AS visit_hcode
    FROM cached_anc_visits cv
    JOIN maternal_journeys mj ON mj.id = cv.journey_id
    LEFT JOIN hospitals vh ON vh.id = cv.hospital_id
    LEFT JOIN hospitals eh ON eh.hcode = cv.elsewhere_hcode
   WHERE ${where}
   ORDER BY cv.visit_date, cv.visit_number`;

export async function loadAncVisits(
  db: DatabaseAdapter,
  journeyId: string,
): Promise<AncVisitEntry[]> {
  const rows = await db.query<Record<string, unknown>>(visitsSql('cv.journey_id = ?'), [journeyId]);
  return rows.map(toAncVisitEntry);
}

export interface WomansAncVisit {
  journeyId: string;
  /** The hospital whose HOSxP holds the visit. */
  hospitalId: string;
  visit: AncVisitEntry;
}

/** Every pregnancy of the same woman, at every hospital; without a citizen ID
 *  only this one. */
export async function loadAncVisitsOfWoman(
  db: DatabaseAdapter,
  cidHash: string | null,
  journeyId: string,
): Promise<WomansAncVisit[]> {
  const rows = await db.query<Record<string, unknown>>(
    visitsSql("(mj.cid_hash = ? OR (mj.id = ? AND COALESCE(mj.cid_hash, '') = ''))"),
    [cidHash, journeyId],
  );
  return rows.map((row) => ({
    journeyId: row.journey_id as string,
    hospitalId: row.recorded_at_hospital_id as string,
    visit: toAncVisitEntry(row),
  }));
}
