// @vitest-environment node
//
// A whole question through the chat service with a real database: the scope and
// masking rules must hold inside a script exactly as they do for a direct call.
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { createTestDb } from '../../helpers/testDb';
import { stubLlm, toolMessages } from '../../helpers/llm-stream';
import type { DatabaseAdapter } from '@/db/adapter';
import { encrypt, generateKey, getEncryptionKey } from '@/lib/encryption';
import { logger } from '@/lib/logger';
import { askClinicalQuestion } from '@/services/chat/chat-service';

let db: DatabaseAdapter;
const NAME = 'สมหญิง ทดสอบระบบ';
const CID = '1100500090006';

async function seed(id: string, hcode: string, hn: string, age: number) {
  const now = new Date().toISOString();
  await db.execute(
    `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
     VALUES (?, ?, ?, 'M2', true, 'ONLINE', ?, ?)`,
    [id, hcode, `รพ.${hcode}`, now, now],
  );
  await db.execute(
    `INSERT INTO cached_patients (id, hospital_id, hn, an, name, cid, cid_hash, age, gravida, para, ga_weeks, admit_date, synced_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2, 1, 38, ?, ?, ?, ?)`,
    [
      `p-${id}`,
      id,
      hn,
      `AN-${hn}`,
      encrypt(NAME, getEncryptionKey()),
      encrypt(CID, getEncryptionKey()),
      `hash-${id}`,
      age,
      now,
      now,
      now,
      now,
    ],
  );
}

const script = (code: string) => ({
  toolCalls: [{ id: 's', name: 'codemode', args: JSON.stringify({ code }) }],
});

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = generateKey();
  db = await createTestDb();
  await seed('own', '10001', 'HN-OWN', 27);
  await seed('other', '10002', 'HN-OTHER', 44);
}, 60_000);

describe('askClinicalQuestion — scripts keep the rules of direct calls', () => {
  let info: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    info = vi.spyOn(logger, 'info');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const ask = (question: string) =>
    askClinicalQuestion(question, { db, hospitalCode: '10001', mode: 'clinical' });

  it("never reaches another hospital's patient, masks the name, and hides the citizen ID", async () => {
    const { bodies } = stubLlm([
      script(`
        const out = [];
        for (const hn of ['HN-OWN', 'HN-OTHER']) {
          try { out.push(await tools.get_patient_context({ hn })); }
          catch (e) { out.push({ hn, error: e.message }); }
        }
        return out;
      `),
      { content: 'ตอบแล้ว' },
    ]);

    const reply = await ask('อายุเท่าไร');

    const told = JSON.parse(toolMessages(bodies[1])[0]) as Array<Record<string, unknown>>;
    expect(told[0]).toMatchObject({ hn: 'HN-OWN', age: 27 });
    expect(told[1].error).toContain('ไม่พบผู้ป่วยนี้ในโรงพยาบาลปัจจุบัน');
    const everything = JSON.stringify(bodies);
    expect(everything).not.toContain(NAME);
    expect(everything).not.toContain(CID);
    expect(everything).not.toMatch(/44/);
    expect(reply).toEqual({ answer: 'ตอบแล้ว', sources: ['get_patient_context', 'codemode'] });
  });

  it('does not claim a calculation from data when the script fetched none', async () => {
    stubLlm([script(`return 40 + 2;`), { content: '42' }]);
    expect((await ask('บวกเลข')).sources).toEqual([]);
  });

  it('logs which tools ran, never the script or what it read', async () => {
    stubLlm([
      script(`return await tools.get_patient_context({ hn: 'HN-OWN' });`),
      { content: 'ตอบแล้ว' },
    ]);
    await ask('อายุเท่าไร');
    const logged = JSON.stringify(info.mock.calls);
    expect(logged).toContain('codemode:ok');
    expect(logged).toContain('get_patient_context:ok:script');
    expect(logged).not.toContain('HN-OWN');
  });
});
