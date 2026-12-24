// Down syndrome screening for one pregnancy. Pure and client-safe; weeks and
// labels are in config/down-screening.ts.
import type { AncLabInterpretation, DownScreenTest } from '@/config/anc-lab-canon';
import {
  DOWN_METHOD_TH,
  DOWN_SCREEN_WEEKS,
  DOWN_TEST_TH,
  type DownStatus,
} from '@/config/down-screening';

export interface DownReading {
  test: DownScreenTest;
  interpretation: AncLabInterpretation;
  /** YYYY-MM-DD; null when nobody recorded it. */
  date: string | null;
  week: number | null;
}

export interface DownInput {
  readings: readonly DownReading[];
  /** Coded fields, only from hospitals that use the webhook. */
  method: string | null;
  result: string | null;
  gaWeeks: number | null;
  pregnant: boolean;
}

export type DownOutcome = 'positive' | 'negative' | 'pending' | 'unclear';

export interface DownTestResult {
  name: string;
  outcome: DownOutcome;
  date: string | null;
  week: number | null;
}

export interface DownScreening {
  status: DownStatus;
  /** Newest first, undated last. */
  tests: DownTestResult[];
}

const OUTCOME: Partial<Record<AncLabInterpretation, DownOutcome>> = {
  positive: 'positive',
  abnormal: 'positive',
  negative: 'negative',
  missing: 'pending',
};
const CODED: Readonly<Record<string, DownOutcome>> = {
  HIGH_RISK: 'positive',
  LOW_RISK: 'negative',
  PENDING: 'pending',
};

function statusOf(chromosomes: DownOutcome[], screens: DownOutcome[], due: boolean): DownStatus {
  if (chromosomes.includes('positive')) return 'abnormal';
  if (chromosomes.includes('negative')) return 'normal';
  // A second screen does not clear a high-risk one: only the chromosomes do.
  if (screens.includes('positive')) return 'high_risk';
  if (screens.includes('negative')) return 'low_risk';
  const all = [...chromosomes, ...screens];
  if (all.includes('unclear')) return 'unclear';
  if (all.includes('pending')) return 'pending';
  return due ? 'no_result' : 'not_due';
}

export function evaluateDown(input: DownInput): DownScreening {
  const tests = input.readings.map(({ test, interpretation, date, week }) => ({
    chromosomes: test === 'KARYOTYPE',
    name: DOWN_TEST_TH[test],
    outcome: OUTCOME[interpretation] ?? 'unclear',
    date,
    week,
  }));
  if (input.result) {
    tests.push({
      chromosomes: false,
      name: DOWN_METHOD_TH[input.method ?? ''] ?? DOWN_TEST_TH.DOWN_SCREEN,
      outcome: CODED[input.result] ?? 'unclear',
      date: null,
      week: null,
    });
  }
  const outcomes = (chromosomes: boolean) =>
    tests.filter((t) => t.chromosomes === chromosomes).map((t) => t.outcome);
  const tooEarly =
    input.pregnant && input.gaWeeks !== null && input.gaWeeks < DOWN_SCREEN_WEEKS.from;
  return {
    status: statusOf(outcomes(true), outcomes(false), !tooEarly),
    tests: tests
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
      .map(({ name, outcome, date, week }) => ({ name, outcome, date, week })),
  };
}

/** Results that need a doctor to talk to her. */
export const isDownHigh = (d: DownScreening) => d.status === 'high_risk' || d.status === 'abnormal';
