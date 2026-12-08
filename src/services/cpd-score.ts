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

function isPlausibleFactorValue(key: keyof CpdFactors, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const { min, max } = FACTOR_PLAUSIBILITY_BOUNDS[key];
  return value >= min && value <= max;
}

export interface CpdScoreResult {
  score: number;
  riskLevel: RiskLevel;
  recommendation: string;
  factorScores: Record<string, number>;
  missingFactors: string[];
}

export function handleMissingFactors(factors: Partial<CpdFactors>): string[] {
  return ALL_FACTOR_KEYS.filter((key) => !isPlausibleFactorValue(key, factors[key]));
}

export function calculateCpdScore(factors: Partial<CpdFactors>): CpdScoreResult {
  const missing = handleMissingFactors(factors);
  const factorScores: Record<string, number> = {};
  let totalScore = 0;

  for (const key of ALL_FACTOR_KEYS) {
    const value = factors[key];
    if (isPlausibleFactorValue(key, value)) {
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
