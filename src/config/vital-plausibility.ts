/**
 * Data-quality bounds, not clinical thresholds: a value outside these cannot be
 * a real measurement, so it is an entry error and must not be stored or scored.
 * Whether a possible value is good or bad is decided elsewhere.
 */
export const VITAL_PLAUSIBLE = {
  pulse: { min: 20, max: 250 },
  sbp: { min: 40, max: 300 },
  dbp: { min: 20, max: 200 },
  respiratoryRate: { min: 4, max: 80 },
  temperature: { min: 30, max: 43 },
  spo2: { min: 40, max: 100 },
  /** Every birth loses some blood; 0 is what the form holds when nobody typed. */
  bloodLossMl: { min: 1, max: 15_000 },
  /** One woman's record holds 8105 kg, one 158158 cm, one week -6585. */
  weightKg: { min: 25, max: 250 },
  heightCm: { min: 120, max: 210 },
  /** Week 0 is a default, not a finding: nobody knows she is pregnant yet. */
  gaWeeks: { min: 1, max: 45 },
} as const;

export type VitalName = keyof typeof VITAL_PLAUSIBLE;

export function plausibleVital(name: VitalName, value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const { min, max } = VITAL_PLAUSIBLE[name];
  return value >= min && value <= max ? value : null;
}

/** Both halves, or nothing: a pressure whose halves contradict is an entry error. */
export function plausibleBp(
  sbp: number | null | undefined,
  dbp: number | null | undefined,
): { sbp: number | null; dbp: number | null } {
  const s = plausibleVital('sbp', sbp);
  const d = plausibleVital('dbp', dbp);
  return s !== null && d !== null && d >= s ? { sbp: null, dbp: null } : { sbp: s, dbp: d };
}
