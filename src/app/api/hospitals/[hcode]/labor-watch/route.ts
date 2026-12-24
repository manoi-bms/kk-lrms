// GET /api/hospitals/[hcode]/labor-watch — PIH and PPH risk per AN for the ward
// board. The board's own feed is live HOSxP, which has the readings but not the
// antenatal risk history; the client joins the two by AN. No name, HN or CID.
import { NextResponse, type NextRequest } from 'next/server';
import { getDatabase } from '@/db/connection';
import { auditActorFromSession } from '@/lib/audit-actor';
import { ensureInit } from '@/lib/ensure-init';
import { logger } from '@/lib/logger';
import { requireSession } from '@/lib/session-guard';
import { tryLogAccess } from '@/services/audit';
import { listLaborRisk } from '@/services/watch-overview';
import type { LaborRiskResponse } from '@/types/api';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ hcode: string }> },
) {
  try {
    const session = await requireSession();
    if (session instanceof NextResponse) return session;
    await ensureInit();
    const { hcode } = await params;
    const db = await getDatabase();
    const response: LaborRiskResponse = { women: await listLaborRisk(db, hcode) };
    await tryLogAccess(db, {
      ...auditActorFromSession(session),
      action: 'VIEW_LABOR_WATCH',
      resourceType: 'HOSPITAL',
      resourceId: hcode,
    });
    return NextResponse.json(response);
  } catch (error) {
    logger.error('labor_watch_api_failed', { error });
    return NextResponse.json(
      { error: { code: 'INTERNAL_ERROR', message: 'เกิดข้อผิดพลาด กรุณาลองใหม่', details: null } },
      { status: 500 },
    );
  }
}
