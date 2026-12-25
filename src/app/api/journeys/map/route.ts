// GET /api/journeys/map: how many pregnant women live in each sub-district.
import { NextResponse } from 'next/server';
import { getDatabase } from '@/db/connection';
import { ensureInit } from '@/lib/ensure-init';
import { logger } from '@/lib/logger';
import { requireSession } from '@/lib/session-guard';
import { getActiveProvinceCode } from '@/services/active-province';
import { getPregnancyMap } from '@/services/pregnancy-map';

export async function GET() {
  try {
    const session = await requireSession();
    if (session instanceof NextResponse) return session;

    await ensureInit();
    const db = await getDatabase();
    return NextResponse.json(await getPregnancyMap(db, await getActiveProvinceCode(db)));
  } catch (error) {
    logger.error('pregnancy_map_api_failed', { error });
    return NextResponse.json(
      { error: { code: 'INTERNAL_ERROR', message: 'เกิดข้อผิดพลาด กรุณาลองใหม่', details: null } },
      { status: 500 },
    );
  }
}
