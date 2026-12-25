// POST /api/sync/health-history: earlier visits and drug allergies of up to 200
// women, pulled from HOSxP by the hospital's browser after its main push. Apart
// from that push because it is large and slow, and must never hold it up.
import { NextResponse, type NextRequest } from 'next/server';
import { ensureInit } from '@/lib/ensure-init';
import { logger } from '@/lib/logger';
import { requirePushingHospital } from '@/lib/sync-push-guard';
import { parseHealthHistory, persistHealthHistory } from '@/services/sync/health-history';

export async function POST(request: NextRequest) {
  try {
    await ensureInit();
    const pushing = await requirePushingHospital();
    if (pushing instanceof NextResponse) return pushing;
    const { db, hospitalId, hcode } = pushing;

    const [config] = await db.query<{ data_purged_at: string | null }>(
      'SELECT data_purged_at FROM hospital_bms_config WHERE hospital_id = ?',
      [hospitalId],
    );
    // An admin erased this hospital's data; nothing comes back until it is set up again.
    if (config?.data_purged_at) {
      return NextResponse.json({ error: 'hospital_data_purged' }, { status: 403 });
    }

    const section = parseHealthHistory(await request.json().catch(() => null));
    if (!section) return NextResponse.json({ error: 'invalid_history' }, { status: 400 });

    const result = await persistHealthHistory(db, hospitalId, section);
    logger.info('health_history_synced', {
      hcode,
      women: section.women.length,
      complete: section.complete,
      ...section.read,
      ...result,
    });
    return NextResponse.json(result);
  } catch (error) {
    // Name only: a database error message can quote the values it failed on.
    logger.error('health_history_sync_failed', {
      errorName: error instanceof Error ? error.name : 'unknown',
    });
    return NextResponse.json({ error: 'internal_error' }, { status: 500 });
  }
}
