// T062: CPD score calculation service
import type { CpdFactors } from '@/types/domain';
import { RiskLevel } from '@/types/domain';
import {
  CPD_FACTOR_WEIGHTS,
  classifyRiskLevel,
  RISK_LEVELS,
} from '@/config/risk-levels';
import { HCT_PCT_PLAUSIBLE_MAX, HCT_PCT_PLAUSIBLE_MIN } from '@/config/lab-plausibility';

const ALL_FACTOR_KEYS: (keyof CpdFactors)[] = [
  'gravida',
  'ancCount',
  'gaWeeks',
  'heightCm',
  'weightDiffKg',
  'fundalHeightCm',
  'usWeightG',
  'hematocritPct',
];

// Physiological / unit-sanity bounds (not clinical thresholds) so HOSxP zero
// sentinels, NaN, or unit mismatches (meters instead of cm, kg instead of g,
// fraction instead of %) are treated as missing rather than generating bogus
// high or low CPD points.
const FACTOR_PLAUSIBILITY_BOUNDS: Readonly<
  Record<keyof CpdFactors, { min: number; max: number }>
> = {
  gravida: { min: 1, max: 30 },
  ancCount: { min: 0, max: 50 },
  gaWeeks: { min: 1, max: 50 },
  heightCm: { min: 100, max: 230 },
  weightDiffKg: { min: -30, max: 80 },
  fundalHeightCm: { min: 10, max: 60 },
  usWeightG: { min: 200, max: 7000 },
  hematocritPct: { min: HCT_PCT_PLAUSIBLE_MIN, max: HCT_PCT_PLAUSIBLE_MAX },
};

function normalizePlausibleFactor(key: keyof CpdFactors, value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  // PGlite/Postgres drivers can return DECIMAL columns (e.g. hematocrit_pct,
  // height_cm, weight_diff_kg) as numeric strings like "28.00".
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num)) return null;
  const { min, max } = FACTOR_PLAUSIBILITY_BOUNDS[key];
  return num >= min && num <= max ? num : null;
}

export interface CpdScoreResult {
  score: number;
  riskLevel: RiskLevel;
  recommendation: string;
  factorScores: Record<string, number>;
  missingFactors: string[];
}

export function handleMissingFactors(factors: Partial<CpdFactors>): string[] {
  return ALL_FACTOR_KEYS.filter((key) => normalizePlausibleFactor(key, factors[key]) === null);
}

export function calculateCpdScore(factors: Partial<CpdFactors>): CpdScoreResult {
  const missing = handleMissingFactors(factors);
  const factorScores: Record<string, number> = {};
  let totalScore = 0;

  for (const key of ALL_FACTOR_KEYS) {
    const value = normalizePlausibleFactor(key, factors[key]);
    if (value !== null) {
      const weight = CPD_FACTOR_WEIGHTS[key];
      const factorScore = weight.evaluate(value);
      factorScores[key] = factorScore;
      totalScore += factorScore;
    }
  }

  const riskLevel = classifyRiskLevel(totalScore);
  const recommendation = generateRecommendation(riskLevel);

  return {
    score: totalScore,
    riskLevel,
    recommendation,
    factorScores,
    missingFactors: missing,
  };
}

export function generateRecommendation(riskLevel: RiskLevel): string {
  return RISK_LEVELS[riskLevel].action;
}
