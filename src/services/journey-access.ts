/**
 * Who may read a journey's lab results, which include HIV and syphilis outcomes.
 * The journey pages are province-wide, so this is the only gate on these rows.
 *
 * A link counts as full access only if another party vouches for it. A hospital
 * can create its own visit, lab, admission or referral-from rows, or set
 * current_hospital_id, simply by pushing data, so those cannot unlock anyone
 * else's results. They unlock only rows from that hospital, which it already
 * holds in its own HOSxP, so a fabricated row reveals nothing.
 *
 * Role and the exempt or read-only hcodes grant nothing: mapPositionToRole can
 * make any director an ADMIN, and those hcodes are not care providers.
 */
import type { DatabaseAdapter } from '@/db/adapter';
import { isHospitalAncLabel } from '@/config/anc-classifying-canon';
import { ANC_RESTRICTED_RISK_KEYS, isRestrictedDiagnosisCode } from '@/config/anc-risk-rules';
import { listJourneyLabResults, type JourneyLabResult } from '@/services/anc-lab-results';
import { getJourneyDetail, listJourneys, type JourneyListFilters } from '@/services/journey-list';
import {
  getReferralDetail,
  listReferrals,
  type ReferralListFilters,
} from '@/services/referral-list';
import type {
  JourneyDetailResponse,
  JourneyListResponse,
  ReferralDetail,
  ReferralListResponse,
} from '@/types/api';
import { ReferralStatus } from '@/types/domain';

export type JourneyLabTier = 'full' | 'own_results';

export type JourneyLabRead =
  | { status: 'not_found' }
  | { status: 'denied' }
  | { status: 'ok'; tier: JourneyLabTier; results: JourneyLabResult[] };

/**
 * Pending referrals count because receiving staff need results before arrival;
 * the sender is the other, authenticated hospital. Rejected and expired do not.
 */
const FULL_ACCESS_REFERRAL_STATUSES = [
  ReferralStatus.INITIATED,
  ReferralStatus.ACCEPTED,
  ReferralStatus.IN_TRANSIT,
  ReferralStatus.ARRIVED,
] as const;

/**
 * Needs the viewer as `h` and the journey as `mj`; binds the statuses once.
 * It does not matter whether the sender registered the woman: she is often
 * referred on by a hospital that did not, and the receiving team still needs
 * her results. A made-up referral opens her record only to the hospital it
 * names, never to the one that made it up.
 */
const IS_REFERRAL_DESTINATION = `EXISTS (SELECT 1 FROM cached_referrals r
                     WHERE r.journey_id = mj.id
                       AND r.to_hospital_id = h.id
                       AND r.from_hospital_id <> r.to_hospital_id
                       AND r.status IN (${FULL_ACCESS_REFERRAL_STATUSES.map(() => '?').join(', ')}))`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface LinkRow {
  hospital_id: string;
  is_registering: boolean;
  is_referral_destination: boolean;
  has_own_records: boolean;
}

async function hospitalLink(
  db: DatabaseAdapter,
  journeyId: string,
  hospitalCode: string,
): Promise<LinkRow | undefined> {
  const rows = await db.query<LinkRow>(
    `SELECT h.id AS hospital_id,
            (mj.hospital_id = h.id) AS is_registering,
            ${IS_REFERRAL_DESTINATION} AS is_referral_destination,
            (EXISTS (SELECT 1 FROM cached_anc_visits v
                      WHERE v.journey_id = mj.id AND v.hospital_id = h.id)
             OR EXISTS (SELECT 1 FROM cached_anc_lab_results l
                         WHERE l.journey_id = mj.id AND l.hospital_id = h.id)
             OR EXISTS (SELECT 1 FROM cached_patients p
                         WHERE p.journey_id = mj.id AND p.hospital_id = h.id)) AS has_own_records
       FROM hospitals h
       INNER JOIN maternal_journeys mj ON mj.id = ?
      WHERE h.hcode = ?`,
    [...FULL_ACCESS_REFERRAL_STATUSES, journeyId, hospitalCode],
  );
  return rows[0];
}

function hasFullAccess(link: LinkRow | undefined): boolean {
  return Boolean(link?.is_registering || link?.is_referral_destination);
}

/** The same test as hasFullAccess, for a whole page of journeys in one query. */
async function journeysWithFullAccess(
  db: DatabaseAdapter,
  journeyIds: string[],
  hospitalCode: string | null | undefined,
): Promise<Set<string>> {
  if (!hospitalCode || journeyIds.length === 0) return new Set();
  const rows = await db.query<{ id: string }>(
    `SELECT mj.id
       FROM hospitals h
       INNER JOIN maternal_journeys mj ON mj.id IN (${journeyIds.map(() => '?').join(', ')})
      WHERE h.hcode = ?
        AND (mj.hospital_id = h.id OR ${IS_REFERRAL_DESTINATION})`,
    [...journeyIds, hospitalCode, ...FULL_ACCESS_REFERRAL_STATUSES],
  );
  return new Set(rows.map((row) => row.id));
}

const RESTRICTED_RULE_TEXT_RE =
  /\b(hiv|syphilis|vdrl|rpr|nipt|cfdna|quad test|trisomy)\b|ซิฟิลิส|เอชไอวี|ดาวน์/i;

function isRestrictedRule(rule: string): boolean {
  return ANC_RESTRICTED_RISK_KEYS.has(rule) || RESTRICTED_RULE_TEXT_RE.test(rule);
}

function hasRestrictedCode(referral: { diagnosisCode: string | null }): boolean {
  return Boolean(referral.diagnosisCode && isRestrictedDiagnosisCode(referral.diagnosisCode));
}

interface WithholdableReferral {
  id: string;
  journeyId: string;
  diagnosisCode: string | null;
  reason: string;
  rejectionReason?: string | null;
}

/**
 * The free text goes from every row, not only rows with a restricted code: it
 * can name HIV or syphilis when the code does not, and blanking only some rows
 * would show which ones do. For the same reason nothing marks a row as blanked.
 */
function blankReferral<T extends WithholdableReferral>(referral: T, keepText: boolean): T {
  const next: T = { ...referral };
  if (hasRestrictedCode(next)) next.diagnosisCode = null;
  if (!keepText) {
    next.reason = '';
    if (next.rejectionReason !== undefined) next.rejectionReason = null;
  }
  return next;
}

/** The referrals this hospital sent or was sent, whatever became of them. */
async function referralsInvolving(
  db: DatabaseAdapter,
  referralIds: string[],
  hospitalCode: string | null | undefined,
): Promise<Set<string>> {
  if (!hospitalCode || referralIds.length === 0) return new Set();
  const rows = await db.query<{ id: string }>(
    `SELECT r.id
       FROM cached_referrals r
       INNER JOIN hospitals h ON h.id IN (r.from_hospital_id, r.to_hospital_id)
      WHERE h.hcode = ? AND r.id IN (${referralIds.map(() => '?').join(', ')})`,
    [hospitalCode, ...referralIds],
  );
  return new Set(rows.map((row) => row.id));
}

/**
 * Applied wherever referrals leave the server. A hospital without full access
 * to the woman still reads the text of a referral it sent or received.
 */
export async function withholdRestrictedReferralsForHospital<T extends WithholdableReferral>(
  db: DatabaseAdapter,
  referrals: T[],
  hospitalCode: string | null | undefined,
): Promise<T[]> {
  if (referrals.length === 0) return referrals;
  const journeyIds = [...new Set(referrals.map((r) => r.journeyId))];
  const [fullAccess, involved] = await Promise.all([
    journeysWithFullAccess(db, journeyIds, hospitalCode),
    referralsInvolving(
      db,
      referrals.map((r) => r.id),
      hospitalCode,
    ),
  ]);
  return referrals.map((r) =>
    fullAccess.has(r.journeyId) ? r : blankReferral(r, involved.has(r.id)),
  );
}

/** In place of a hospital's own wording, which could name HIV in any words. */
const LOCAL_RISK_ITEM_TH = 'รายการเสี่ยงที่โรงพยาบาลกำหนดเอง';

function withholdRules(rules: readonly string[]): string[] {
  const kept = rules
    .filter((rule) => !isRestrictedRule(rule))
    .map((rule) => (isHospitalAncLabel(rule) ? LOCAL_RISK_ITEM_TH : rule));
  return [...new Set(kept)];
}

/** Removes HIV, syphilis and Down syndrome results from a journey detail, except its referrals. */
function withholdSerology(detail: JourneyDetailResponse): JourneyDetailResponse {
  return {
    ...detail,
    journey: {
      ...detail.journey,
      hivResult: null,
      vdrlResult: null,
      pastMedicalHistory: null,
      aneuploidyMethod: null,
      aneuploidyResult: null,
    },
    screening: detail.screening && { ...detail.screening, down: null },
    latestRisk: detail.latestRisk && {
      ...detail.latestRisk,
      triggeredRules: withholdRules(detail.latestRisk.triggeredRules),
    },
  };
}

export type JourneyDetailRead = JourneyDetailResponse & { serologyWithheld: boolean };

/**
 * The only way the detail route reads a journey. The page stays province-wide,
 * but HIV and syphilis status follow the labs route's full tier. Own-records
 * hospitals are excluded too: these columns can come from any hospital.
 */
export async function readJourneyDetailForHospital(
  db: DatabaseAdapter,
  journeyId: string,
  hospitalCode: string | null | undefined,
): Promise<JourneyDetailRead | null> {
  const detail = await getJourneyDetail(db, journeyId);
  if (detail === null) return null;
  const link = hospitalCode ? await hospitalLink(db, journeyId, hospitalCode) : undefined;
  if (hasFullAccess(link)) return { ...detail, serologyWithheld: false };
  return {
    ...withholdSerology(detail),
    referrals: await withholdRestrictedReferralsForHospital(db, detail.referrals, hospitalCode),
    serologyWithheld: true,
  };
}

/**
 * The only way the pregnancy board reads its list. The board is province-wide,
 * but a list or a count by Down syndrome result would give each one away, so
 * those hold only the women this hospital has full access to.
 */
export async function readJourneyListForHospital(
  db: DatabaseAdapter,
  filters: JourneyListFilters,
  hospitalCode: string | null | undefined,
  now?: Date,
): Promise<JourneyListResponse> {
  return listJourneys(db, filters, now, (ids) => journeysWithFullAccess(db, ids, hospitalCode));
}

/** The only way the referral board reads its list; the board stays province-wide. */
export async function readReferralListForHospital(
  db: DatabaseAdapter,
  filters: ReferralListFilters,
  hospitalCode: string | null | undefined,
): Promise<ReferralListResponse> {
  const list = await listReferrals(db, filters);
  return {
    ...list,
    referrals: await withholdRestrictedReferralsForHospital(db, list.referrals, hospitalCode),
  };
}

/** The only way the referral detail dialog reads a referral. */
export async function readReferralDetailForHospital(
  db: DatabaseAdapter,
  id: string,
  hospitalCode: string | null | undefined,
): Promise<ReferralDetail | null> {
  const referral = await getReferralDetail(db, id);
  if (referral === null) return null;
  const [visible] = await withholdRestrictedReferralsForHospital(db, [referral], hospitalCode);
  return visible;
}

/** The only way the labs route reads results, so tier and filter cannot drift. */
export async function readJourneyLabsForHospital(
  db: DatabaseAdapter,
  journeyId: string,
  hospitalCode: string | null | undefined,
): Promise<JourneyLabRead> {
  if (!UUID.test(journeyId)) return { status: 'not_found' };
  const journeys = await db.query<{ id: string }>('SELECT id FROM maternal_journeys WHERE id = ?', [
    journeyId,
  ]);
  if (journeys.length === 0) return { status: 'not_found' };
  if (!hospitalCode) return { status: 'denied' };

  const link = await hospitalLink(db, journeyId, hospitalCode);
  if (hasFullAccess(link)) {
    return { status: 'ok', tier: 'full', results: await listJourneyLabResults(db, journeyId) };
  }
  if (link?.has_own_records) {
    // Only this hospital's rows: see the module note on what a link proves.
    const results = await listJourneyLabResults(db, journeyId, {
      onlyHospitalId: link.hospital_id,
    });
    return { status: 'ok', tier: 'own_results', results };
  }
  return { status: 'denied' };
}
