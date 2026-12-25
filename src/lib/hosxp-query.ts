// Small pieces shared by the feeds that read HOSxP from the hospital's browser.
import { normalizeHosxpDate, withThaiOffset } from '@/lib/hosxp-date';
import { strOrNull } from '@/lib/hosxp-row';

export type HosxpRow = Record<string, unknown>;
export type HosxpRunner = (sql: string) => Promise<HosxpRow[]>;

/** HN, AN and VN go into the SQL text, so only plain ones do. */
const PLAIN_ID = /^[0-9A-Za-z-]{1,20}$/;
export const isPlainId = (id: string): boolean => PLAIN_ID.test(id);
export const inList = (ids: readonly string[]): string => ids.map((id) => `'${id}'`).join(', ');

export const isAbort = (err: unknown): boolean =>
  err instanceof DOMException && err.name === 'AbortError';

/** For a feed the rest of the sync can do without. Cancelling still stops it. */
export function orNull(err: unknown): null {
  if (isAbort(err)) throw err;
  return null;
}

/** A HOSxP date and clock time as an instant, or null when it is not one. */
export function thaiTime(date: unknown, clock: string): string | null {
  const day = normalizeHosxpDate(strOrNull(date))?.slice(0, 10);
  const at = day ? withThaiOffset(`${day}T${clock}`) : null;
  return at !== null && Number.isFinite(Date.parse(at)) ? at : null;
}
