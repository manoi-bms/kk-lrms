// The province this deployment serves (system_config, set on the admin page).
import type { DatabaseAdapter } from '@/db/adapter';

export const DEFAULT_PROVINCE_CODE = '40'; // Khon Kaen

export async function getActiveProvinceCode(db: DatabaseAdapter): Promise<string> {
  const [row] = await db.query<{ value: string | null }>(
    `SELECT value FROM system_config WHERE key = 'active_province_code'`,
  );
  return row?.value || DEFAULT_PROVINCE_CODE;
}
