// Newborn outcome thresholds — WHO definitions, defined once so the
// outcomes KPIs (services/newborn.ts) and the patient-detail newborn card
// can never disagree on what counts as LBW or a low Apgar.
export const NEWBORN_THRESHOLDS = {
  /** Low birth weight: below 2,500 g (WHO). */
  lbwGrams: 2500,
  /** Apgar at 5 minutes below 7 predicts complications (standard cutoff). */
  apgarLowAt5min: 7,
} as const;

/** HOSxP stores 1 and 2; hospitals sending by webhook may use letters. */
const INFANT_SEX_TH = new Map([
  ['1', 'ชาย'],
  ['M', 'ชาย'],
  ['2', 'หญิง'],
  ['F', 'หญิง'],
]);

/** Null for a blank or unknown code. */
export function infantSexTh(code: string | number | null | undefined): string | null {
  return INFANT_SEX_TH.get(String(code ?? '')) ?? null;
}
