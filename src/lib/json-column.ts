// JSON columns arrive parsed from Postgres (JSONB) or as text (older columns).
// Anything unreadable is null, never a crash.
export function parseJson<T = unknown>(raw: unknown): T | null {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return null;
}

/** A column that holds a list of strings; anything else in it is dropped. */
export function parseStringList(raw: unknown): string[] {
  const list = parseJson(raw);
  return Array.isArray(list) ? list.filter((r): r is string => typeof r === 'string') : [];
}
