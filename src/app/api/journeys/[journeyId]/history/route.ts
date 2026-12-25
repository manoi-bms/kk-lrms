// GET /api/journeys/[journeyId]/history: vital signs, diagnoses and drug
// allergies from every visit the hospitals here hold for this woman. Open to
// every signed-in hospital so that the doctor who is asked about her can see
// them (owner, 2026-12-25); sensitive diagnoses never reach this server.
import { NextResponse, type NextRequest } from 'next/server';
import { getDatabase } from '@/db/connection';
import { auditActorFromSession } from '@/lib/audit-actor';
import { ensureInit } from '@/lib/ensure-init';
import { logger } from '@/lib/logger';
import { requireSession } from '@/lib/session-guard';
import { tryLogAccess } from '@/services/audit';
import { getHealthHistory } from '@/services/health-history';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message, details: null } }, { status, headers: NO_STORE });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ journeyId: string }> },
) {
  try {
    await ensureInit();
    const session = await requireSession();
    if (session instanceof NextResponse) return session;
    if (!session.user.hospitalCode) {
      return errorResponse(
        403,
        'FORBIDDEN',
        'บัญชีนี้ไม่ได้ผูกกับโรงพยาบาล จึงดูประวัติการรักษาไม่ได้ กรุณาแจ้งผู้ดูแลระบบ',
      );
    }

    const { journeyId } = await params;
    const db = await getDatabase();
    // Sent by the labour page, so that the history is of the woman admitted.
    const admissionId = request.nextUrl.searchParams.get('admission') ?? undefined;
    const isValid = [journeyId, admissionId].every((id) => id === undefined || UUID.test(id));
    const history = isValid ? await getHealthHistory(db, journeyId, admissionId) : null;
    if (!history) return errorResponse(404, 'NOT_FOUND', 'ไม่พบข้อมูลการตั้งครรภ์หรือการรับไว้คลอดนี้ กรุณาโหลดหน้าใหม่');

    await tryLogAccess(db, {
      ...auditActorFromSession(session),
      action: 'VIEW_HEALTH_HISTORY',
      resourceType: 'JOURNEY',
      resourceId: journeyId,
    });
    return NextResponse.json(history, { headers: NO_STORE });
  } catch (error) {
    logger.error('health_history_api_failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return errorResponse(
      500,
      'INTERNAL_ERROR',
      'โหลดประวัติการรักษาไม่สำเร็จ กรุณาลองใหม่อีกครั้ง หากยังไม่ได้ให้แจ้งผู้ดูแลระบบ',
    );
  }
}
