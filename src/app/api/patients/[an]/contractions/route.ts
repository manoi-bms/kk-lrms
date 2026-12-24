// T074: GET /api/patients/[an]/contractions — contraction data
import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/db/connection';
import { requireSession } from '@/lib/session-guard';
import { tryLogAccess } from '@/services/audit';
import { auditActorFromSession } from '@/lib/audit-actor';
import { ensureInit } from '@/lib/ensure-init';
import { parsePatientId } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { loadContractions } from '@/services/vital-readings';
import type { ContractionsResponse } from '@/types/api';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ an: string }> }) {
  try {
    const session = await requireSession();
    if (session instanceof NextResponse) return session;

    await ensureInit();
    const { an: patientId } = await params;
    const parsed = parsePatientId(patientId);
    if (!parsed) {
      return NextResponse.json(
        { error: 'Invalid patient ID format', code: 'BAD_REQUEST' },
        { status: 400 },
      );
    }
    const { hcode, an } = parsed;
    const db = await getDatabase();
    await tryLogAccess(db, {
      ...auditActorFromSession(session),
      action: 'VIEW_CONTRACTIONS',
      resourceType: 'PATIENT',
      resourceId: an,
    });

    // Get patient ID
    const patients = await db.query<{ id: string }>(
      'SELECT cp.id FROM cached_patients cp JOIN hospitals h ON h.id = cp.hospital_id WHERE cp.an = ? AND h.hcode = ? LIMIT 1',
      [an, hcode],
    );

    if (patients.length === 0) {
      return NextResponse.json({ error: 'Patient not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    const response: ContractionsResponse = {
      contractions: await loadContractions(db, patients[0].id),
    };
    return NextResponse.json(response);
  } catch (error) {
    logger.error('contractions_api_failed', { error });
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 },
    );
  }
}
