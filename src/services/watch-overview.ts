// Loads what maternal-watch.ts needs from the database, for women admitted for
// labour and for current pregnancies. Every screen that shows a watch level
// gets it from here, so a chip and a count can never disagree.
import type { DatabaseAdapter } from '@/db/adapter';
import { ancFreshnessSql, ancRegistryScopeSql } from '@/config/anc-freshness';
import { plausibleHbGDl, plausibleHctPct } from '@/config/lab-plausibility';
import {
  PIH_AGE_YEARS,
  PIH_BMI,
  PIH_BP,
  PPH_ANAEMIA,
  PPH_GA_WEEKS,
  PPH_MAX_BIRTHS,
  type WatchFactor,
} from '@/config/maternal-watch';
import { VITAL_PLAUSIBLE } from '@/config/vital-plausibility';
import { toIsoString } from '@/lib/dates';
import { logger } from '@/lib/logger';
import {
  countWatch,
  evaluateWatch,
  factorsFromAncRules,
  isAlerting,
  pihWatch,
  pphWatch,
  worstWatchLevel,
  type MaternalWatch,
  type WatchLevelCounts,
  type WatchReading,
} from '@/services/maternal-watch';
import type { LaborRisk } from '@/types/api';
import { latestReadings, loadVitalReadings, type LatestReadings } from '@/services/vital-readings';

/** What the antenatal record says about one pregnancy. */
interface PregnancyHistory {
  id: string;
  hospitalId: string;
  age: number | null;
  gravida: number | null;
  rules: string[] | string | null;
  visits: number;
  highBpVisits: number;
  lastBpAt: string | null;
  lastSbp: number | null;
  lastDbp: number | null;
  lastProtein: string | null;
  hct: number | null;
  hb: number | null;
}

/** `where` selects from maternal_journeys mj. */
async function loadHistories(
  db: DatabaseAdapter,
  where: string,
  params: unknown[],
): Promise<PregnancyHistory[]> {
  const possible = `a.bp_systolic BETWEEN ${VITAL_PLAUSIBLE.sbp.min} AND ${VITAL_PLAUSIBLE.sbp.max}
        AND a.bp_diastolic BETWEEN ${VITAL_PLAUSIBLE.dbp.min} AND ${VITAL_PLAUSIBLE.dbp.max}
        AND a.bp_diastolic < a.bp_systolic`;
  return db.query<PregnancyHistory>(
    `SELECT mj.id, mj.current_hospital_id AS "hospitalId", mj.age, mj.gravida, r.triggered_rules AS "rules",
            COALESCE(v.visits, 0) AS "visits", COALESCE(v.high, 0) AS "highBpVisits",
            bp.visit_date AS "lastBpAt", bp.bp_systolic AS "lastSbp",
            bp.bp_diastolic AS "lastDbp", bp.urine_protein AS "lastProtein",
            hct.hct_pct AS "hct", hb.hb_g_dl AS "hb"
       FROM maternal_journeys mj
       LEFT JOIN LATERAL (
         SELECT triggered_rules FROM cached_anc_risks
          WHERE journey_id = mj.id ORDER BY screened_at DESC LIMIT 1) r ON true
       LEFT JOIN LATERAL (
         SELECT COUNT(*)::int AS visits,
                (COUNT(*) FILTER (WHERE ${possible}
                  AND (a.bp_systolic >= ${PIH_BP.high.sbp} OR a.bp_diastolic >= ${PIH_BP.high.dbp})
                ))::int AS high
           FROM cached_anc_visits a WHERE a.journey_id = mj.id) v ON true
       LEFT JOIN LATERAL (
         SELECT a.visit_date, a.bp_systolic, a.bp_diastolic, a.urine_protein
           FROM cached_anc_visits a WHERE a.journey_id = mj.id AND ${possible}
          ORDER BY a.visit_date DESC LIMIT 1) bp ON true
       LEFT JOIN LATERAL (
         SELECT hct_pct FROM cached_anc_visits
          WHERE journey_id = mj.id AND hct_pct IS NOT NULL
          ORDER BY visit_date DESC LIMIT 1) hct ON true
       LEFT JOIN LATERAL (
         SELECT hb_g_dl FROM cached_anc_visits
          WHERE journey_id = mj.id AND hb_g_dl IS NOT NULL
          ORDER BY visit_date DESC LIMIT 1) hb ON true
      WHERE ${where}`,
    params,
  );
}

function rulesOf(h: PregnancyHistory | undefined): string[] {
  const raw = typeof h?.rules === 'string' ? (JSON.parse(h.rules) as unknown) : h?.rules;
  return Array.isArray(raw) ? raw.filter((r): r is string => typeof r === 'string') : [];
}

/** True when a recorded blood count is low; false when it is fine or absent. */
function isAnaemic(hct: number | null, hb: number | null): boolean {
  const h = plausibleHctPct(hct);
  if (h !== null) return h < PPH_ANAEMIA.hctPct;
  const g = plausibleHbGDl(hb);
  return g !== null && g < PPH_ANAEMIA.hbGDl;
}

function factorsOf(
  h: PregnancyHistory | undefined,
  facts: { age: number | null; gravida: number | null; hct: number | null; earlierHighBp: boolean },
  more: WatchFactor[] = [],
): WatchFactor[] {
  const found: WatchFactor[] = [...factorsFromAncRules(rulesOf(h)), ...more];
  if (facts.earlierHighBp) found.push('bp_before');
  if (facts.gravida === 1) found.push('first_pregnancy');
  if ((facts.age ?? 0) >= PIH_AGE_YEARS) found.push('age_40');
  if (isAnaemic(facts.hct ?? h?.hct ?? null, facts.hct === null ? (h?.hb ?? null) : null)) {
    found.push('hct_low');
  }
  return [...new Set(found)];
}

// ------------------------------------------------------------------- labour

interface AdmissionRow {
  id: string;
  journeyId: string | null;
  age: number | null;
  gravida: number | null;
  para: number | null;
  gaWeeks: number | null;
  heightCm: number | null;
  weightKg: number | null;
  hct: number | null;
  deliveredAt: string | null;
}

/** Below this the admission was not for a birth, or the age is an error. */
const BIRTH_GA_WEEKS = { min: 20, max: 45 };
const within = (v: number | null, r: { min: number; max: number }): v is number =>
  v !== null && v >= r.min && v <= r.max;

function admissionFactors(a: AdmissionRow): WatchFactor[] {
  const found: WatchFactor[] = [];
  if ((a.para ?? 0) > PPH_MAX_BIRTHS) found.push('many_births');
  if (
    within(a.gaWeeks, BIRTH_GA_WEEKS) &&
    (a.gaWeeks < PPH_GA_WEEKS.min || a.gaWeeks > PPH_GA_WEEKS.max)
  ) {
    found.push('ga_not_term');
  }
  // Weight before pregnancy only: weight at term would call too many women obese.
  if (
    within(a.heightCm, VITAL_PLAUSIBLE.heightCm) &&
    within(a.weightKg, VITAL_PLAUSIBLE.weightKg) &&
    a.weightKg / (a.heightCm / 100) ** 2 >= PIH_BMI
  ) {
    found.push('bmi_35');
  }
  return found;
}

/**
 * loadLaborWatch for a page that has other things to show: a failure is logged
 * and the page still opens, with no watch for anyone. Screens must then say the
 * result is missing, not leave the space empty.
 */
export async function tryLaborWatch(
  db: DatabaseAdapter,
  patientIds: readonly string[],
): Promise<Map<string, MaternalWatch>> {
  return orNobody('labor_watch_failed', patientIds, () => loadLaborWatch(db, patientIds));
}

/** Her newest pressure, pulses and cervix, on the same terms as tryLaborWatch. */
export async function tryLatestReadings(
  db: DatabaseAdapter,
  patientIds: readonly string[],
): Promise<Map<string, LatestReadings>> {
  return orNobody('latest_readings_failed', patientIds, async () => {
    const readings = await loadVitalReadings(db, patientIds);
    return new Map(patientIds.map((id) => [id, latestReadings(readings.get(id) ?? [])]));
  });
}

/** One pregnancy, judged as on the board; null once she is admitted or on failure. */
export async function tryJourneyWatch(
  db: DatabaseAdapter,
  journeyId: string,
): Promise<AncWatch | null> {
  const found = await orNobody('journey_watch_failed', [journeyId], async () => {
    const where = `mj.id = ? AND mj.care_stage = 'PREGNANCY'`;
    const histories = await loadHistories(db, where, [journeyId]);
    return new Map(histories.map((h) => [h.id, ancWatchOf(h)]));
  });
  return found.get(journeyId) ?? null;
}

async function orNobody<T>(
  event: string,
  ids: readonly string[],
  load: () => Promise<Map<string, T>>,
): Promise<Map<string, T>> {
  try {
    return await load();
  } catch (error) {
    logger.error(event, { error, women: ids.length });
    return new Map();
  }
}

export async function loadLaborWatch(
  db: DatabaseAdapter,
  patientIds: readonly string[],
  now: Date = new Date(),
): Promise<Map<string, MaternalWatch>> {
  if (patientIds.length === 0) return new Map();
  const marks = (n: number) => Array.from({ length: n }, () => '?').join(', ');
  const [admissions, readings] = await Promise.all([
    db.query<AdmissionRow>(
      `SELECT id, journey_id AS "journeyId", age, gravida, para, ga_weeks AS "gaWeeks",
              height_cm AS "heightCm", pre_pregnancy_weight_kg AS "weightKg",
              hematocrit_pct AS "hct", delivered_at AS "deliveredAt"
         FROM cached_patients WHERE id IN (${marks(patientIds.length)})`,
      [...patientIds],
    ),
    loadVitalReadings(db, patientIds),
  ]);
  const journeyIds = [...new Set(admissions.flatMap((a) => a.journeyId ?? []))];
  const histories = new Map(
    (journeyIds.length > 0
      ? await loadHistories(db, `mj.id IN (${marks(journeyIds.length)})`, journeyIds)
      : []
    ).map((h) => [h.id, h]),
  );
  return new Map(
    admissions.map((a) => {
      const h = a.journeyId ? histories.get(a.journeyId) : undefined;
      return [
        a.id,
        evaluateWatch(
          {
            readings: readings.get(a.id) ?? [],
            deliveredAt: toIsoString(a.deliveredAt),
            factors: factorsOf(
              h,
              {
                age: a.age,
                gravida: a.gravida ?? h?.gravida ?? null,
                hct: plausibleHctPct(a.hct),
                earlierHighBp: (h?.highBpVisits ?? 0) > 0,
              },
              admissionFactors(a),
            ),
            factorsKnown: h !== undefined && (h.visits > 0 || h.rules !== null),
          },
          now,
        ),
      ];
    }),
  );
}

// ---------------------------------------------------------------- pregnancy

export type AncWatch = Pick<MaternalWatch, 'pih' | 'pph'>;
/** `hospitalId`: where she is cared for now, as on the pregnancy board. */
export type RegistryWatch = Map<string, AncWatch & { hospitalId: string }>;

/**
 * Current pregnancies, judged at their last visit with a blood pressure. The
 * 24-hour rule is for a ward; here `at` carries the visit date instead, and the
 * registry already leaves out women not seen for 60 days.
 */
export async function loadAncWatch(
  db: DatabaseAdapter,
  now: Date = new Date(),
): Promise<RegistryWatch> {
  const fresh = ancFreshnessSql('mj', now);
  const histories = await loadHistories(
    db,
    `mj.care_stage = 'PREGNANCY' AND ${ancRegistryScopeSql('mj')} AND ${fresh.clause}`,
    fresh.params,
  );
  return new Map(histories.map((h) => [h.id, { ...ancWatchOf(h), hospitalId: h.hospitalId }]));
}

const ANC_WATCH_TTL_MS = 30_000;
let recent: { until: number; watch: Promise<RegistryWatch> } | null = null;

/**
 * loadAncWatch shared by every request for 30 seconds: it reads the whole
 * registry, and the pregnancy board polls it from every open tab. Tests skip
 * the memo, because their database is emptied between cases.
 */
export function getAncWatch(db: DatabaseAdapter, now: Date = new Date()): Promise<RegistryWatch> {
  if (process.env.NODE_ENV === 'test') return loadAncWatch(db, now);
  if (!recent || recent.until < Date.now()) {
    const watch = loadAncWatch(db, now);
    recent = { until: Date.now() + ANC_WATCH_TTL_MS, watch };
    // A failure must not be served for 30 seconds.
    watch.catch(() => {
      recent = null;
    });
  }
  return recent.watch;
}

function ancWatchOf(h: PregnancyHistory): AncWatch {
  const at = toIsoString(h.lastBpAt);
  const readings: WatchReading[] = at
    ? [
        {
          at,
          sbp: h.lastSbp,
          dbp: h.lastDbp,
          urineProtein: h.lastProtein,
          pulse: null,
          respiratoryRate: null,
          temperature: null,
          spo2: null,
          bloodLossMl: null,
        },
      ]
    : [];
  const lastWasHigh =
    (h.lastSbp ?? 0) >= PIH_BP.high.sbp || (h.lastDbp ?? 0) >= PIH_BP.high.dbp ? 1 : 0;
  const input = {
    readings,
    deliveredAt: null,
    factors: factorsOf(h, {
      age: h.age,
      gravida: h.gravida,
      hct: null,
      earlierHighBp: h.highBpVisits - lastWasHigh > 0,
    }),
    factorsKnown: h.visits > 0 || h.rules !== null,
  };
  const asAt = at ? new Date(at) : new Date();
  return { pih: pihWatch(input, asAt), pph: pphWatch(input, asAt) };
}

// ----------------------------------------------------------------- overview

/** PIH and PPH risk of every woman now in labour at one hospital. */
export async function listLaborRisk(
  db: DatabaseAdapter,
  hcode: string,
  now: Date = new Date(),
): Promise<LaborRisk[]> {
  const women = await db.query<{ id: string; an: string }>(
    `SELECT cp.id, cp.an FROM cached_patients cp
       JOIN hospitals h ON h.id = cp.hospital_id
      WHERE h.hcode = ? AND cp.labor_status = 'ACTIVE'`,
    [hcode],
  );
  const watches = await loadLaborWatch(
    db,
    women.map((w) => w.id),
    now,
  );
  return women.flatMap(({ id, an }) => {
    const w = watches.get(id);
    return w ? [{ an, pih: w.pih, pph: w.pph }] : [];
  });
}

export interface WatchOverview {
  /** Women whose worst level is danger, and women with danger or warn. */
  labor: { total: number; danger: number; alerting: number } & Record<
    keyof MaternalWatch,
    WatchLevelCounts
  >;
  anc: { total: number } & Record<keyof AncWatch, WatchLevelCounts>;
}

export async function getWatchOverview(
  db: DatabaseAdapter,
  now: Date = new Date(),
): Promise<WatchOverview> {
  const admitted = await db.query<{ id: string }>(
    `SELECT cp.id FROM cached_patients cp JOIN hospitals h ON h.id = cp.hospital_id
      WHERE cp.labor_status = 'ACTIVE' AND h.is_active = true`,
    [],
  );
  const [labor, anc] = await Promise.all([
    loadLaborWatch(
      db,
      admitted.map((p) => p.id),
      now,
    ),
    getAncWatch(db, now),
  ]);
  return {
    labor: {
      ...countWatch([...labor.values()], ['shock', 'pih', 'pph', 'meows']),
      danger: [...labor.values()].filter((w) => worstWatchLevel(w) === 'danger').length,
      alerting: [...labor.values()].filter(isAlerting).length,
    },
    anc: countWatch([...anc.values()], ['pih', 'pph']),
  };
}
