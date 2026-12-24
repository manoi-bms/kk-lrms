import { plausibleVital } from '@/config/vital-plausibility';

const GESTATION_DAYS = 280;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Live GA: prefer the synced ga_weeks; otherwise derive from EDC (40 weeks
 *  minus time-to-EDC). Keeps GA current between syncs and fills the ~14% of
 *  registry rows where HOSxP sends EDC but no GA. Returns null outside a
 *  plausible 0–44 week window. */
export function effectiveGaWeeks(
  gaWeeks: number | null,
  edc: string | null,
  now: Date = new Date(),
): number | null {
  const recorded = plausibleVital('gaWeeks', gaWeeks);
  if (recorded !== null) return recorded;
  if (!edc) return null;
  const gaDays = GESTATION_DAYS - Math.round((new Date(edc).getTime() - now.getTime()) / DAY_MS);
  const weeks = Math.floor(gaDays / 7);
  return weeks >= 0 && weeks <= 44 ? weeks : null;
}
