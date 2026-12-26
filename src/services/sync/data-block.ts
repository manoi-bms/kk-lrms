// Keeps erased or unreliable hospital data from coming back. A push can be under
// way while the data is erased, and some hospitals have no settings row yet, so
// neither the lock nor the mark may depend on one being there.
import { randomUUID } from 'node:crypto';
import type { DatabaseAdapter } from '@/db/adapter';

const lockKey = (hospitalId: string) => `hospital-data:${hospitalId}`;

/** Pushes may write side by side; an erase waits for them, and they for it. */
export async function lockForPush(tx: DatabaseAdapter, hospitalId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock_shared(hashtext(?))', [lockKey(hospitalId)]);
}

/** Call first in the transaction that marks the hospital and deletes its data. */
export async function lockForErase(tx: DatabaseAdapter, hospitalId: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext(?))', [lockKey(hospitalId)]);
}

function readMarks(db: DatabaseAdapter, hospitalId: string) {
  return db.query<{ status: string | null; purged: string | Date | null }>(
    `SELECT last_authenticity_status AS status, data_purged_at AS purged
       FROM hospital_bms_config WHERE hospital_id = ?`,
    [hospitalId],
  );
}

/** Call after `lockForPush`. */
export async function isDataBlocked(tx: DatabaseAdapter, hospitalId: string): Promise<boolean> {
  const marks = await readMarks(tx, hospitalId);
  return marks.some((mark) => mark.status === 'name_unstable' || mark.purged !== null);
}

/** An admin erased this hospital's data and has not cleared the mark since. */
export async function isErased(db: DatabaseAdapter, hospitalId: string): Promise<boolean> {
  return (await readMarks(db, hospitalId)).some((mark) => mark.purged !== null);
}

const SAVE_MARK = `INSERT INTO hospital_bms_config
  (id, hospital_id, tunnel_url, last_authenticity_status, last_authenticity_reason,
   last_authenticity_check_at, data_purged_at, created_at, updated_at)
  VALUES (?, ?, '', ?, ?, ?, ?, ?, ?)
  ON CONFLICT (hospital_id) DO UPDATE SET
    last_authenticity_status = EXCLUDED.last_authenticity_status,
    last_authenticity_reason = EXCLUDED.last_authenticity_reason,
    last_authenticity_check_at = EXCLUDED.last_authenticity_check_at,
    updated_at = EXCLUDED.updated_at`;

/** False when it was marked already. */
export async function markUnreliable(
  tx: DatabaseAdapter,
  hospitalId: string,
  reason: string | null,
): Promise<boolean> {
  const now = new Date().toISOString();
  const marked = await tx.query(
    `${SAVE_MARK}
     WHERE hospital_bms_config.last_authenticity_status IS DISTINCT FROM 'name_unstable'
     RETURNING hospital_id`,
    [randomUUID(), hospitalId, 'name_unstable', reason, now, null, now, now],
  );
  return marked.length > 0;
}

/** Blocks every sync path until someone sets the hospital up again. The token is
 *  blanked too, so a cached session has to be validated afresh. */
export async function markErased(tx: DatabaseAdapter, hospitalId: string): Promise<void> {
  const now = new Date().toISOString();
  await tx.execute(
    `${SAVE_MARK},
     data_purged_at = EXCLUDED.data_purged_at, session_jwt = NULL, session_expires_at = NULL`,
    [
      randomUUID(),
      hospitalId,
      'purged_pending_reonboard',
      'admin purged hospital data — sync suspended until re-onboarding',
      now,
      now,
      now,
      now,
    ],
  );
}
