// Loads what glucose-screening.ts and down-screening.ts need. Her own page, the
// board's lists and the dashboard all read it here, so a chip and a count can
// never disagree.
//
// Down results are restricted like HIV: journey-access.ts decides who sees one.
import type { DatabaseAdapter } from '@/db/adapter';
import { ancFreshnessSql, ancRegistryScopeSql } from '@/config/anc-freshness';
import {
  DOWN_SCREEN_TESTS,
  GLUCOSE_SCREEN_TESTS,
  type DownScreenTest,
  type GlucoseScreenTest,
} from '@/config/anc-lab-canon';
import type { DownStatus } from '@/config/down-screening';
import { GLUCOSE_STATUSES, type GlucoseStatus } from '@/config/glucose-screening';
import { toIsoDate, toIsoString } from '@/lib/dates';
import { getEncryptionKey } from '@/lib/encryption';
import { effectiveGaWeeks } from '@/lib/gestational-age';
import { parseStringList } from '@/lib/json-column';
import { logger } from '@/lib/logger';
import { sharedLoad } from '@/lib/shared-load';
import { readSensitiveResult } from '@/services/anc-lab-results';
import { evaluateDown, type DownReading, type DownScreening } from '@/services/down-screening';
import {
  evaluateGlucose,
  type GlucoseReading,
  type GlucoseScreening,
} from '@/services/glucose-screening';

export interface PregnancyScreening {
  glucose: GlucoseScreening;
  down: DownScreening;
}
/** `hospitalId`: where she is cared for now, as on the pregnancy board. */
export type RegistryScreening = Map<string, PregnancyScreening & { hospitalId: string }>;

interface WomanRow {
  id: string;
  hospitalId: string;
  careStage: string;
  age: number | null;
  gaWeeks: number | null;
  edc: string | Date | null;
  ogttResult: string | null;
  downMethod: string | null;
  downResult: string | null;
  recordedFactors: unknown;
  rules: unknown;
  urineSugar: (string | null)[] | null;
}

interface LabRow {
  journeyId: string;
  test: GlucoseScreenTest | DownScreenTest;
  takenAt: string | Date | null;
  gaWeeks: number | null;
  value: number | string | null;
  ciphertext: string | null;
  concealed: boolean;
}

const isDownTest = (test: LabRow['test']): test is DownScreenTest =>
  (DOWN_SCREEN_TESTS as readonly string[]).includes(test);
const marks = (list: readonly unknown[]) => list.map(() => '?').join(', ');

/** `where` selects from maternal_journeys mj. */
async function load(
  db: DatabaseAdapter,
  where: string,
  params: unknown[],
  now: Date,
): Promise<RegistryScreening> {
  const [women, labs] = await Promise.all([
    db.query<WomanRow>(
      `SELECT mj.id, mj.current_hospital_id AS "hospitalId", mj.care_stage AS "careStage", mj.age,
              mj.ga_weeks AS "gaWeeks", mj.edc, mj.ogtt_result AS "ogttResult",
              mj.aneuploidy_method AS "downMethod", mj.aneuploidy_result AS "downResult",
              mj.gdm_risk_factors_json AS "recordedFactors", r.triggered_rules AS "rules",
              u.found AS "urineSugar"
         FROM maternal_journeys mj
         LEFT JOIN LATERAL (
           SELECT triggered_rules FROM cached_anc_risks
            WHERE journey_id = mj.id ORDER BY screened_at DESC LIMIT 1) r ON true
         LEFT JOIN LATERAL (
           SELECT ARRAY_AGG(a.urine_glucose) AS found FROM cached_anc_visits a
            WHERE a.journey_id = mj.id AND a.urine_glucose IS NOT NULL) u ON true
        WHERE ${where}`,
      params,
    ),
    db.query<LabRow>(
      `SELECT l.journey_id AS "journeyId", l.canonical_test AS "test", l.result_date AS "takenAt",
              l.ga_weeks AS "gaWeeks", l.numeric_value AS "value", l.concealed,
              CASE WHEN l.canonical_test IN (${marks(DOWN_SCREEN_TESTS)})
                   THEN l.raw_result END AS "ciphertext"
         FROM cached_anc_lab_results l
         JOIN maternal_journeys mj ON mj.id = l.journey_id
        WHERE l.canonical_test IN (${marks([...DOWN_SCREEN_TESTS, ...GLUCOSE_SCREEN_TESTS])})
          AND ${where}`,
      [...DOWN_SCREEN_TESTS, ...DOWN_SCREEN_TESTS, ...GLUCOSE_SCREEN_TESTS, ...params],
    ),
  ]);
  const byWoman = new Map<string, LabRow[]>();
  for (const lab of labs) {
    const own = byWoman.get(lab.journeyId);
    if (own) own.push(lab);
    else byWoman.set(lab.journeyId, [lab]);
  }
  return new Map(
    women.map((w) => [
      w.id,
      { ...screeningOf(w, byWoman.get(w.id) ?? [], now), hospitalId: w.hospitalId },
    ]),
  );
}

function screeningOf(w: WomanRow, labs: readonly LabRow[], now: Date): PregnancyScreening {
  const edc = toIsoString(w.edc);
  const glucose: GlucoseReading[] = [];
  const down: DownReading[] = [];
  for (const { test, takenAt, gaWeeks, value, ciphertext, concealed } of labs) {
    const at = toIsoString(takenAt);
    const week = at && edc ? effectiveGaWeeks(null, edc, new Date(at)) : gaWeeks;
    // Her due date says this sample is not from this pregnancy.
    if (at && edc && week === null) continue;
    const date = toIsoDate(takenAt);
    if (isDownTest(test)) {
      const interpretation = readSensitiveResult(test, concealed, ciphertext, getEncryptionKey());
      down.push({ test, interpretation, date, week });
    } else if (value !== null && date !== null) {
      glucose.push({ test, value: Number(value), date, week });
    }
  }
  const pregnant = w.careStage === 'PREGNANCY';
  const gaWeeks = effectiveGaWeeks(w.gaWeeks, edc, now);
  return {
    glucose: evaluateGlucose({
      readings: glucose,
      ancLabels: parseStringList(w.rules),
      age: w.age,
      urineSugar: w.urineSugar ?? [],
      recordedFactors: parseStringList(w.recordedFactors),
      ogttResult: w.ogttResult,
      gaWeeks,
      pregnant,
    }),
    down: evaluateDown({
      readings: down,
      method: w.downMethod,
      result: w.downResult,
      gaWeeks,
      pregnant,
    }),
  };
}

/** Every current pregnancy: the same women as the board and the dashboard. */
export async function loadRegistryScreening(
  db: DatabaseAdapter,
  now: Date = new Date(),
): Promise<RegistryScreening> {
  const fresh = ancFreshnessSql('mj', now);
  return load(
    db,
    `mj.care_stage = 'PREGNANCY' AND ${ancRegistryScopeSql('mj')} AND ${fresh.clause}`,
    fresh.params,
    now,
  );
}

export const getRegistryScreening = sharedLoad(30_000, loadRegistryScreening);

/** One pregnancy, judged as on the board; null when it could not be read. */
export async function tryJourneyScreening(
  db: DatabaseAdapter,
  journeyId: string,
  now: Date = new Date(),
): Promise<PregnancyScreening | null> {
  try {
    const found = (await load(db, 'mj.id = ?', [journeyId], now)).get(journeyId);
    return found ? { glucose: found.glucose, down: found.down } : null;
  } catch (error) {
    logger.error('journey_screening_failed', { error });
    return null;
  }
}

const DOWN_GROUPS = ['high', 'none', 'waiting', 'not_due', 'low'] as const;
type DownGroup = (typeof DOWN_GROUPS)[number];
const DOWN_GROUP: Record<DownStatus, DownGroup> = {
  abnormal: 'high',
  high_risk: 'high',
  no_result: 'none',
  pending: 'waiting',
  unclear: 'waiting',
  not_due: 'not_due',
  low_risk: 'low',
  normal: 'low',
};

export interface ScreeningOverview {
  total: number;
  glucose: Record<GlucoseStatus, number>;
  /** Grouped, so a rare result is not counted out one woman at a time. */
  down: Record<DownGroup, number>;
}

function tally<K extends string>(keys: readonly K[], found: readonly K[]): Record<K, number> {
  const counts = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const k of found) counts[k]++;
  return counts;
}

export async function getScreeningOverview(
  db: DatabaseAdapter,
  now: Date = new Date(),
): Promise<ScreeningOverview> {
  const women = [...(await getRegistryScreening(db, now)).values()];
  return {
    total: women.length,
    glucose: tally(
      GLUCOSE_STATUSES,
      women.map((w) => w.glucose.status),
    ),
    down: tally(
      DOWN_GROUPS,
      women.map((w) => DOWN_GROUP[w.down.status]),
    ),
  };
}
