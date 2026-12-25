// Who may push HOSxP data, and for which hospital. The hospital always comes
// from the session, never from the body, so a user can only push their own.
import { NextResponse } from 'next/server';
import type { DatabaseAdapter } from '@/db/adapter';
import { getDatabase } from '@/db/connection';
import { auth } from '@/lib/auth';

export interface PushingHospital {
  db: DatabaseAdapter;
  hospitalId: string;
  hcode: string;
}

/** A response means the push is refused; 403 stops the tab for good, 409 does not. */
export async function requirePushingHospital(): Promise<PushingHospital | NextResponse> {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (session.user.accessMode === 'readonly') {
    return NextResponse.json({ error: 'readonly_session_cannot_push' }, { status: 403 });
  }
  const hcode = session.user.hospitalCode ?? null;
  if (!hcode) {
    return NextResponse.json({ error: 'no_hospital_code_in_session' }, { status: 400 });
  }
  const db = await getDatabase();
  const rows = await db.query<{
    id: string;
    is_active: boolean | number;
    data_purged_at: string | Date | null;
  }>(
    `SELECT h.id, h.is_active, c.data_purged_at
       FROM hospitals h LEFT JOIN hospital_bms_config c ON c.hospital_id = h.id
      WHERE h.hcode = ?`,
    [hcode],
  );
  if (rows.length === 0) {
    return NextResponse.json({ error: 'hospital_not_registered', hcode }, { status: 403 });
  }
  if (rows[0].is_active !== true && rows[0].is_active !== 1) {
    return NextResponse.json({ error: 'hospital_inactive', hcode }, { status: 403 });
  }
  // An admin erased this hospital's data: nothing comes back until someone there
  // opens the site again, which clears the mark (see onboarding-session.ts).
  if (rows.some((row) => row.data_purged_at !== null)) {
    return NextResponse.json({ error: 'hospital_data_purged', hcode }, { status: 409 });
  }
  return { db, hospitalId: rows[0].id, hcode };
}
