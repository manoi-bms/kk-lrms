// HOSxP date hygiene. Some sites store Buddhist-Era years (พ.ศ. = ค.ศ.+543)
// in DATE columns — e.g. birth_date '2556-11-03' at รพ.พล. One such row
// poisons any MAX(date)-based sync cutoff, so every HOSxP event date passes
// through here before it is cached.

import { formatBangkokDate, formatBangkokStamp } from '@/lib/bangkok-time';
import { formatDurationTh } from '@/lib/relative-time';

/** Convert a leading Buddhist-Era year (>2400) to Gregorian; null-safe. */
export function normalizeHosxpDate(value: string | null | undefined): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  if (s.length === 0) return null;
  const m = s.match(/^(\d{4})(.*)$/);
  if (!m) return s;
  const year = Number(m[1]);
  if (year > 2400) return String(year - 543) + m[2];
  return s;
}

/** True when a clinical event date is not in the future (1-day tolerance for
 *  timezone skew). Dates that are still implausible AFTER BE normalization
 *  must not enter the cache. */
export function isPlausibleEventDate(
  iso: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!iso) return false;
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return false;
  return ms <= now.getTime() + 86_400_000;
}

const EVENT_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)?)?$/;

/**
 * A HOSxP event date in the form Postgres accepts, or null. Strict because
 * Date.parse accepts strings Postgres rejects ("1", "March 7", "2026-02-31"),
 * and a date in the future would outrank every real one.
 */
export function parseHosxpEventDate(value: string | null | undefined): string | null {
  const match = EVENT_DATE.exec(normalizeHosxpDate(value) ?? '');
  if (!match) return null;
  const [, y, m, d, hh, mi, ss = '00', zone = ''] = match;
  const calendar = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (
    calendar.getUTCFullYear() !== Number(y) ||
    calendar.getUTCMonth() !== Number(m) - 1 ||
    calendar.getUTCDate() !== Number(d)
  ) {
    return null;
  }
  if (hh !== undefined && (Number(hh) > 23 || Number(mi) > 59 || Number(ss) > 59)) return null;
  const iso = hh === undefined ? `${y}-${m}-${d}` : `${y}-${m}-${d}T${hh}:${mi}:${ss}${zone}`;
  return isPlausibleEventDate(iso) ? iso : null;
}

/** HOSxP date-times carry no zone and are always Thai clock time. Stored bare in
 *  a UTC database they land 7 hours late, so name the zone before writing. A
 *  value that already names one, or is only a date, is returned unchanged. */
export function withThaiOffset(value: string): string;
export function withThaiOffset(value: string | null | undefined): string | null;
export function withThaiOffset(value: string | null | undefined): string | null {
  if (value == null) return null;
  const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/);
  return m ? `${m[1]}T${m[2]}+07:00` : value;
}

/** A HOSxP date (with its time in a second column, or in the same value) as
 *  "19 เม.ย. 2569 10:05 น."; the date alone when no time was recorded. */
export function formatHosxpDateTime(
  date: string | null | undefined,
  time?: string | null,
): string | null {
  const m = normalizeHosxpDate(date)?.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return null;
  const clock = time === undefined ? m[2] : time?.match(/^\d{2}:\d{2}/)?.[0];
  const at = new Date(`${m[1]}T${clock ?? '00:00'}:00+07:00`);
  if (Number.isNaN(at.getTime())) return null;
  return clock ? formatBangkokStamp(at) : formatBangkokDate(at);
}

/** How long from an admission to a later moment (now, or a discharge): "2 วัน 3 ชม.".
 *  Null when either is unknown or they are the wrong way round. */
export function formatStay(
  regdate: string | null | undefined,
  regtime: string | null | undefined,
  until: Date = new Date(),
): string | null {
  const day = normalizeHosxpDate(regdate)?.slice(0, 10);
  if (!day) return null;
  const from = withThaiOffset(`${day}T${regtime || '00:00:00'}`);
  // Also false for an unreadable date on either side.
  return Date.parse(from) <= until.getTime() ? formatDurationTh(from, until.getTime()) : null;
}
