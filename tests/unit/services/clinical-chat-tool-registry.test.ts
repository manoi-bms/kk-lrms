// @vitest-environment node
//
// What each chat tool promises to return. Scripts are written from these
// declarations, so one that no longer matches the data makes the model read a
// field that is not there — and "undefined" is an easy thing to report as zero.
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { validateToolArguments } from '@earendil-works/pi-ai';
import { createTestDb } from '../../helpers/testDb';
import type { DatabaseAdapter } from '@/db/adapter';
import { SeedOrchestrator } from '@/db/seeds/index';
import { encrypt, generateKey, getEncryptionKey } from '@/lib/encryption';
import {
  chatToolsForMode,
  runChatTool,
  type ChatToolContext,
} from '@/services/chat/tool-registry';
import { CHAT_SOURCE_LABELS } from '@/config/chat-source-labels';

let db: DatabaseAdapter;
let hcode: string;

const context = (over: Partial<ChatToolContext> = {}): ChatToolContext => ({
  db,
  hospitalCode: hcode,
  mode: 'clinical',
  bmsSessionId: 'session-for-test',
  budget: new Map(),
  ledger: [],
  ...over,
});

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = generateKey();
  db = await createTestDb();
  await new SeedOrchestrator().run(db);
  const [hospital] = await db.query<{ id: string; hcode: string }>(
    `SELECT id, hcode FROM hospitals WHERE is_active = true ORDER BY hcode LIMIT 1`,
  );
  hcode = hospital.hcode;
  const now = new Date().toISOString();
  for (let i = 1; i <= 12; i++) {
    await db.execute(
      `INSERT INTO cached_patients (id, hospital_id, hn, an, name, cid, cid_hash, age, gravida, para, ga_weeks, admit_date, synced_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 30, ?, 1, ?, ?, ?, ?, ?)`,
      [
        `p${i}`,
        hospital.id,
        `HN${i}`,
        `AN${i}`,
        encrypt('สมหญิง ทดสอบ', getEncryptionKey()),
        encrypt('1100500090006', getEncryptionKey()),
        `hash${i}`,
        i === 1 ? null : 2,
        i === 1 ? null : 38,
        now,
        now,
        now,
        now,
      ],
    );
  }
}, 60_000);

afterEach(() => vi.unstubAllGlobals());

/** The textbook service answers as an event stream. */
function stubTextbook() {
  const frame = (type: string, data = {}) => `data: ${JSON.stringify({ type, data })}\n\n`;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(frame('token', { delta: 'oxytocin [ref 1]' }) + frame('done'))),
  );
}

const ARGS: Record<string, Record<string, unknown>> = {
  get_patient_context: { hn: 'HN1' },
  load_playbook: { id: 'referral-triage' },
  ask_medical_ebook: { question: 'PPH รักษาอย่างไร' },
};

const everyTool = () => {
  const byName = new Map(
    (['statistics', 'clinical'] as const).flatMap((mode) =>
      chatToolsForMode(mode).map((tool) => [tool.function.name, { mode, tool }] as const),
    ),
  );
  return [...byName.values()];
};

describe('chat tools — declared results', () => {
  it('covers all eight tools', () => {
    expect(everyTool()).toHaveLength(8);
  });

  it('returns exactly what each tool declares', async () => {
    stubTextbook();
    for (const { mode, tool } of everyTool()) {
      const { name } = tool.function;
      const result = await runChatTool(context({ mode }), name, ARGS[name] ?? {});
      expect(result, name).toMatchObject({ ok: true });
      const data = JSON.parse(result.content) as Record<string, unknown>;
      expect(tool.output, name).toBeDefined();
      expect(tool.output, name).toMatchObject({ additionalProperties: false });
      // The validator converts types ("12" to 12), so compare: a count that
      // arrives as text would make a script join digits instead of adding.
      const checked = validateToolArguments(
        { name, description: '', parameters: tool.output as object },
        { type: 'toolCall', id: 'x', name, arguments: data as never },
      );
      expect(checked, name).toEqual(data);
    }
  });

  it('has a Thai label for every source an answer can name', () => {
    const names = [...everyTool().map(({ tool }) => tool.function.name), 'codemode'];
    for (const name of names) expect(CHAT_SOURCE_LABELS[name], name).toMatch(/[ก-๙]/);
  });
});

describe('chat tools — how often per question', () => {
  it('lets one question cover ten patients, and no more', async () => {
    const ctx = context();
    const results = [];
    for (let i = 1; i <= 11; i++) {
      results.push(await runChatTool(ctx, 'get_patient_context', { hn: `HN${i}` }));
    }
    expect(results.slice(0, 10).every((r) => r.ok)).toBe(true);
    expect(results[10].content).toContain('budget_exhausted');
  });

  it('keeps the textbook lookup at two, since each one is slow', async () => {
    stubTextbook();
    const ctx = context();
    const ask = (question: string) => runChatTool(ctx, 'ask_medical_ebook', { question });
    expect([(await ask('a')).ok, (await ask('b')).ok, (await ask('c')).ok]).toEqual([
      true,
      true,
      false,
    ]);
  });
});
