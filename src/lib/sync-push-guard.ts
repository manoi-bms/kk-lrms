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

/** A response means the push is refused; 403 is permanent for the session. */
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
  const rows = await db.query<{ id: string; is_active: boolean | number }>(
    'SELECT id, is_active FROM hospitals WHERE hcode = ?',
    [hcode],
  );
  if (rows.length === 0) {
    return NextResponse.json({ error: 'hospital_not_registered', hcode }, { status: 403 });
  }
  if (rows[0].is_active !== true && rows[0].is_active !== 1) {
    return NextResponse.json({ error: 'hospital_inactive', hcode }, { status: 403 });
  }
  return { db, hospitalId: rows[0].id, hcode };
}
