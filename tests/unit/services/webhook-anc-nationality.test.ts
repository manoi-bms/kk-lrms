// A woman's nationality, as her hospital recorded it in HOSxP.
import { describe, it, expect, beforeEach, afterEach, beforeAll } from 'vitest';
import { createTestDb } from '../../helpers/testDb';
import type { DatabaseAdapter } from '@/db/adapter';
import { generateKey } from '@/lib/encryption';
import { processAncWebhook, type WebhookAncPatient, type WebhookAncPayload } from '@/services/webhook';
import type { SseManager } from '@/lib/sse';

const HOME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a2';
const sse = { broadcast(): void {} } as unknown as SseManager;

function patient(over: Partial<WebhookAncPatient> = {}): WebhookAncPatient {
  return {
    hn: 'HN-O1',
    name: 'นาง ทดสอบ ฝากที่อื่น',
    cid: '1100500090006',
    birthday: '1994-02-01',
    pregNo: 1,
    lmp: '2026-01-01',
    edc: '2026-10-08',
    ...over,
  } as WebhookAncPatient;
}

describe('nationality in an ANC push', () => {
  let db: DatabaseAdapter;

  beforeAll(() => {
    process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ?? generateKey();
  });

  beforeEach(async () => {
    db = await createTestDb();
    const now = new Date().toISOString();
    for (const [id, hcode, name] of [
      [HOME, '99903', 'รพ.ทดสอบ'],
      [OTHER, '99904', 'รพ.อีกแห่ง'],
    ]) {
      await db.execute(
        `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
         VALUES (?, ?, ?, 'F1', true, 'ONLINE', ?, ?)`,
        [id, hcode, name, now, now],
      );
    }
  });

  afterEach(async () => {
    await db.close();
  });

  const push = (over: Partial<WebhookAncPatient>, hospitalId = HOME) =>
    processAncWebhook(
      db,
      hospitalId,
      {
        type: 'anc_data',
        hospitalCode: hospitalId === HOME ? '99903' : '99904',
        patients: [patient(over)],
      } as WebhookAncPayload,
      sse,
    );

  const stored = async () => {
    const [row] = await db.query<{ code: string | null; name: string | null }>(
      `SELECT nationality_code AS code, nationality_name AS name FROM maternal_journeys`,
    );
    return row;
  };
  const LAO = { code: '056', name: 'ลาว' };
  const THAI = { code: '099', name: 'ไทย' };
  const NONE = { code: null, name: null };

  it('is stored, for a new pregnancy and a known one', async () => {
    await push({ nationality: LAO });
    expect(await stored()).toEqual(LAO);
    await push({ nationality: THAI });
    expect(await stored()).toEqual(THAI);
  });

  it('stays as it was when a push did not read it', async () => {
    await push({ nationality: LAO });
    await push({});
    expect(await stored()).toEqual(LAO);
  });

  it('is cleared when HOSxP no longer has one', async () => {
    await push({ nationality: LAO });
    await push({ nationality: null });
    expect(await stored()).toEqual(NONE);
  });

  it.each([
    { code: '56', name: 'ลาว' },
    { code: '056', name: '' },
    { code: 56, name: 'ลาว' },
    'ลาว',
  ])('ignores a malformed one without losing the patient: %j', async (nationality) => {
    await push({ nationality: nationality as never });
    expect(await stored()).toEqual(NONE);
  });
});
