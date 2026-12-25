import { NextResponse, type NextRequest } from 'next/server';
import { getDatabase } from '@/db/connection';
import { requireSession } from '@/lib/session-guard';
import { tryLogAccess } from '@/services/audit';
import { auditActorFromSession } from '@/lib/audit-actor';
import { ensureInit } from '@/lib/ensure-init';
import { logger } from '@/lib/logger';
import { readJourneyListForHospital } from '@/services/journey-access';

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    if (session instanceof NextResponse) return session;

    await ensureInit();
    const db = await getDatabase();
    const searchParams = request.nextUrl.searchParams;

    const result = await readJourneyListForHospital(
      db,
      {
        stage: searchParams.get('stage') ?? undefined,
        riskLevel: searchParams.get('risk_level') ?? undefined,
        hospitalId: searchParams.get('hospital_id') ?? undefined,
        q: searchParams.get('q') ?? undefined,
        cohort: searchParams.get('cohort') ?? undefined,
        area: searchParams.get('area') ?? undefined,
        nationality: searchParams.get('nationality') ?? undefined,
        sort: searchParams.get('sort') ?? undefined,
        page: parseInt(searchParams.get('page') ?? '1', 10),
        perPage: parseInt(searchParams.get('per_page') ?? '20', 10),
      },
      session.user.hospitalCode,
    );

    // PDPA access log — fire-and-forget (tryLogAccess never throws).
    await tryLogAccess(db, {
      ...auditActorFromSession(session),
      action: 'VIEW_JOURNEY_LIST',
      resourceType: 'JOURNEY_LIST',
    });

    return NextResponse.json(result);
  } catch (error) {
    logger.error('journeys_api_failed', { error });
    return NextResponse.json(
      { error: { code: 'INTERNAL_ERROR', message: 'เกิดข้อผิดพลาด กรุณาลองใหม่', details: null } },
      { status: 500 },
    );
  }
}
