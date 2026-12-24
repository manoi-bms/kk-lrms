/**
 * How fast active labour should go. Every screen, warning and chart line that
 * judges progress reads these numbers, so they cannot disagree.
 *
 * Owner's rule, 2026-12-24: active phase from 4 cm, hourly steps, 1.2–1.5 cm an
 * hour expected. The alert line is the slow edge of that range and starts at
 * the hour active labour starts.
 */
export const ACTIVE_PHASE_FROM_CM = 4;
export const FULL_DILATION_CM = 10;

/** Expected dilation in active labour, in cm an hour. */
export const ACTIVE_PHASE_RATE = { slowest: 1.2, fastest: 1.5 } as const;
export const ACTIVE_PHASE_RATE_TH = `${ACTIVE_PHASE_RATE.slowest}–${ACTIVE_PHASE_RATE.fastest} ซม./ชม.`;

/** The action line runs this many hours behind the alert line. */
export const ACTION_LINE_DELAY_HOURS = 4;

export const isActivePhase = (cervixCm: number): boolean => cervixCm >= ACTIVE_PHASE_FROM_CM;

/** Dilation `hours` after a reading of `fromCm` at `rate` cm an hour, up to full. */
export function expectedDilationCm(
  fromCm: number,
  hours: number,
  rate: number = ACTIVE_PHASE_RATE.slowest,
): number {
  return Math.min(FULL_DILATION_CM, fromCm + rate * hours);
}

/** Hours from `fromCm` to full dilation at `rate` cm an hour. */
export function hoursToFullDilation(
  fromCm: number,
  rate: number = ACTIVE_PHASE_RATE.slowest,
): number {
  return Math.max(0, FULL_DILATION_CM - fromCm) / rate;
}
