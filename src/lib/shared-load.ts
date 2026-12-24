import type { DatabaseAdapter } from '@/db/adapter';

/**
 * One load of the whole register shared by every request for `ttlMs`: open tabs
 * poll the pages that need it. Tests skip the memo, because their database is
 * emptied between cases.
 */
export function sharedLoad<T>(
  ttlMs: number,
  load: (db: DatabaseAdapter, now: Date) => Promise<T>,
): (db: DatabaseAdapter, now?: Date) => Promise<T> {
  let recent: { until: number; result: Promise<T> } | null = null;
  return (db, now = new Date()) => {
    if (process.env.NODE_ENV === 'test') return load(db, now);
    if (!recent || recent.until < Date.now()) {
      const result = load(db, now);
      recent = { until: Date.now() + ttlMs, result };
      // A failure must not be served until the time is up.
      result.catch(() => {
        recent = null;
      });
    }
    return recent.result;
  };
}
