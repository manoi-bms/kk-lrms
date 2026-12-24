// T073: GET /api/patients/[an]/vitals — vital signs time series
import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/db/connection';
import { requireSession } from '@/lib/session-guard';
import { tryLogAccess } from '@/services/audit';
import { auditActorFromSession } from '@/lib/audit-actor';
import { ensureInit } from '@/lib/ensure-init';
import { parsePatientId } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { loadVitalReadings } from '@/services/vital-readings';
import type { VitalSignsResponse } from '@/types/api';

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
      action: 'VIEW_VITALS',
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

    // Nurse notes and the partograph together. The admission reading has its
    // own place on the page, so it is not repeated here.
    const readings = (await loadVitalReadings(db, [patients[0].id])).get(patients[0].id) ?? [];
    const response: VitalSignsResponse = {
      vitals: readings
        .filter((r) => r.source !== 'admission')
        .map((r) => ({
          measuredAt: r.at,
          maternalHr: r.pulse,
          fetalHr: r.fetalHr,
          sbp: r.sbp,
          dbp: r.dbp,
          pphAmountMl: r.bloodLossMl,
          respiratoryRate: r.respiratoryRate,
          temperature: r.temperature,
          spo2: r.spo2,
        })),
    };
    return NextResponse.json(response);
  } catch (error) {
    logger.error('vitals_api_failed', { error });
    return NextResponse.json(
      { error: 'Internal server error', code: 'INTERNAL_ERROR' },
      { status: 500 },
    );
  }
}
