// Phase 1 Reliability, Sync Purge, PostgresAdapter, SchemaSync & DevOps Config TDD suite (P0-10, P0-11, P0-13, P1-O1)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { NextRequest } from 'next/server';
import { createTestDb } from '../../helpers/testDb';
import type { DatabaseAdapter } from '@/db/adapter';
import { PgliteAdapter, createPglite } from '@/db/pglite-adapter';
import { SchemaSync } from '@/db/schema-sync';
import type { TableDefinition } from '@/db/table-definition';
import { startOnboardingHosxpSync, stopOnboardingHosxpSync } from '@/services/sync/onboarding-session';
import * as browserPollModule from '@/lib/browser-poll';

// --- Mocks for /api/sync/browser-authenticity route test ---
const routeMocks = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  session: null as { user: { id: string; role: string; hospitalCode: string; accessMode: string } } | null,
}));

vi.mock('@/db/connection', () => ({
  getDatabase: async () => routeMocks.db,
}));
vi.mock('@/lib/ensure-init', () => ({
  ensureInit: async () => {},
}));
vi.mock('@/lib/auth', () => ({
  auth: async () => routeMocks.session,
}));

// --- Mock for pg.Pool so PostgresAdapter pool & rollback error paths are unit-testable ---
const pgPoolMocks = vi.hoisted(() => ({
  lastConfig: null as Record<string, unknown> | null,
  lastInstance: null as (EventEmitter & {
    connect: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
  }) | null,
}));

vi.mock('pg', async () => {
  const { EventEmitter: EE } = await import('node:events');
  class MockPool extends EE {
    connect = vi.fn();
    query = vi.fn();
    end = vi.fn(async () => {});
    constructor(config: Record<string, unknown>) {
      super();
      pgPoolMocks.lastConfig = config;
      pgPoolMocks.lastInstance = this;
    }
  }
  return {
    Pool: MockPool,
    types: { setTypeParser: vi.fn() },
  };
});

import { POST as postBrowserAuthenticity } from '@/app/api/sync/browser-authenticity/route';
import { PostgresAdapter } from '@/db/postgres-adapter';

// ---------------------------------------------------------------------------
// P0-10A: browser-poll sqlString & partial probe failure
// ---------------------------------------------------------------------------

describe('P0-10A: browser-poll SQL escaping & partial name-probe failure safety', () => {
  const origFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('escapes both backslashes and single quotes in sqlString (MySQL safety)', () => {
    const internals = (
      browserPollModule as unknown as {
        _authenticityInternals?: {
          sqlString: (v: string) => string;
          probeAllPatientsNames: (
            candidates: browserPollModule.ProbeCandidate[],
            opts: { config: { apiUrl: string; bearerToken: string }; marketplaceToken: string },
          ) => Promise<browserPollModule.BulkProbeResult>;
        };
      }
    )._authenticityInternals;

    expect(internals).toBeDefined();
    expect(internals!.sqlString("O'Connor")).toBe("O''Connor");
    expect(internals!.sqlString("foo\\' OR 1=1--")).toBe("foo\\\\'' OR 1=1--");
    expect(internals!.sqlString('trailing\\')).toBe('trailing\\\\');
  });

  it('marks probeFailed=true (never name_unstable) when labor list is empty and ANC probe errors', async () => {
    const internals = (
      browserPollModule as unknown as {
        _authenticityInternals?: {
          probeAllPatientsNames: (
            candidates: browserPollModule.ProbeCandidate[],
            opts: { config: { apiUrl: string; bearerToken: string }; marketplaceToken: string },
          ) => Promise<browserPollModule.BulkProbeResult>;
        };
      }
    )._authenticityInternals;
    expect(internals).toBeDefined();

    // Simulate gateway failing on person query (HTTP 504) while labor candidates are empty
    globalThis.fetch = vi.fn(async () => new Response('Gateway Timeout', { status: 504 })) as typeof fetch;

    const res = await internals!.probeAllPatientsNames(
      [{ source: 'anc', cid: '1100100012345', fname: 'สมหญิง', lname: 'ใจดี' }],
      { config: { apiUrl: 'https://hosp.example/api', bearerToken: 'tok' }, marketplaceToken: 'mt' },
    );

    expect(res.probeFailed).toBe(true);
    expect(res.reason).toBeUndefined();
  });

  it('marks probeFailed=true when labor probe succeeds but ANC probe fails (prevents silent drop)', async () => {
    const internals = (
      browserPollModule as unknown as {
        _authenticityInternals?: {
          probeAllPatientsNames: (
            candidates: browserPollModule.ProbeCandidate[],
            opts: { config: { apiUrl: string; bearerToken: string }; marketplaceToken: string },
          ) => Promise<browserPollModule.BulkProbeResult>;
        };
      }
    )._authenticityInternals;
    expect(internals).toBeDefined();

    globalThis.fetch = vi.fn(async (_url, init) => {
      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      if (bodyStr.includes('FROM patient')) {
        return new Response(
          JSON.stringify({ data: [{ hn: 'HN1', fname: 'สมหญิง', lname: 'ใจดี' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Timeout', { status: 504 });
    }) as typeof fetch;

    const res = await internals!.probeAllPatientsNames(
      [
        { source: 'labor', hn: 'HN1', fname: 'สมหญิง', lname: 'ใจดี' },
        { source: 'anc', cid: '1100100012345', fname: 'สมศรี', lname: 'มีสุข' },
      ],
      { config: { apiUrl: 'https://hosp.example/api', bearerToken: 'tok' }, marketplaceToken: 'mt' },
    );

    expect(res.probeFailed).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// P0-10B: POST /api/sync/browser-authenticity purge atomicity, FK safety,
// cross-hospital scoping, truthful counts, and atomic CAS transition
// ---------------------------------------------------------------------------

describe('P0-10B: POST /api/sync/browser-authenticity purge safety', () => {
  let db: DatabaseAdapter;
  const origEncKey = process.env.ENCRYPTION_KEY;

  beforeEach(async () => {
    process.env.ENCRYPTION_KEY = 'b'.repeat(64);
    db = await createTestDb();
    routeMocks.db = db;
    const now = new Date().toISOString();

    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES ('h-a', '11001', 'รพ.เอ', 'F2', TRUE, 'ONLINE', ?, ?),
              ('h-b', '10670', 'รพ.บี', 'A_S', TRUE, 'ONLINE', ?, ?)`,
      [now, now, now, now],
    );
    await db.execute(
      `INSERT INTO hospital_bms_config (id, hospital_id, tunnel_url, last_authenticity_status, created_at, updated_at)
       VALUES ('cfg-b', 'h-b', 'https://b.example', 'authentic', ?, ?)`,
      [now, now],
    );

    // Journey owned by h-b (should be purged when h-b flips to name_unstable)
    await db.execute(
      `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para, care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
       VALUES ('j-b', 'h-b', 'h-b', 'HNB', 'enc', 'enc_cid', 'hash-b', 25, 1, 0, 'PREGNANCY', 'LOW', 1, ?, ?, ?, ?, ?)`,
      [now, now, now, now, now],
    );
    await db.execute(
      `INSERT INTO cached_anc_visits (id, journey_id, visit_date, visit_number, synced_at, created_at)
       VALUES ('v-b1', 'j-b', ?, 1, ?, ?)`,
      [now, now, now],
    );
    await db.execute(
      `INSERT INTO cached_anc_risks (id, journey_id, risk_level, triggered_rules, risk_factors, screened_at, created_at)
       VALUES ('rk-b1', 'j-b', 'HR1', '[]', '{}', ?, ?)`,
      [now, now],
    );
    await db.execute(
      `INSERT INTO cached_newborns (id, journey_id, infant_number, born_at, synced_at, created_at)
       VALUES ('nb-b1', 'j-b', 1, ?, ?, ?)`,
      [now, now, now],
    );
    await db.execute(
      `INSERT INTO cached_referrals (id, journey_id, from_hospital_id, to_hospital_id, status, reason, urgency_level, initiated_at, created_at, updated_at)
       VALUES ('rf-b1', 'j-b', 'h-b', 'h-a', 'INITIATED', 'test', 'ROUTINE', ?, ?, ?)`,
      [now, now, now],
    );

    // Journey owned by h-a and referred into h-b (current_hospital_id = 'h-b')!
    // Must NEVER be deleted by h-b's authenticity purge!
    await db.execute(
      `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para, care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
       VALUES ('j-a-referred', 'h-a', 'h-b', 'HNA', 'enc', 'enc_cid', 'hash-a', 27, 1, 0, 'PREGNANCY', 'HR2', 2, ?, ?, ?, ?, ?)`,
      [now, now, now, now, now],
    );

    // Labor patient at h-b WITH a maternal_screening_assessments FK referencing both labor_admission_id and journey_id!
    await db.execute(
      `INSERT INTO cached_patients (id, hospital_id, hn, an, name, cid, cid_hash, age, gravida, ga_weeks, anc_count, admit_date, labor_status, journey_id, synced_at, created_at, updated_at)
       VALUES ('p-b1', 'h-b', 'HNB', 'ANB1', 'enc', 'enc_cid', 'hash-b', 25, 1, 39, 4, ?, 'ACTIVE', 'j-b', ?, ?, ?)`,
      [now, now, now, now],
    );
    await db.execute(
      `INSERT INTO maternal_screening_assessments (id, labor_admission_id, hospital_id, journey_id, source_system, assessed_at, input_json, local_tier, emergency_acuity, is_complete, suspected_conditions_json, matches_json, missing_fields_json, rule_set_version, created_at)
       VALUES ('msa-b1', 'p-b1', 'h-b', 'j-b', 'WEBHOOK', ?, '{}', 'NO_LOCAL_MATCH', 'UNKNOWN', FALSE, '[]', '[]', '[]', '0.1.0-provisional', ?)`,
      [now, now],
    );

    routeMocks.session = {
      user: { id: 'u1', role: 'NURSE', hospitalCode: '10670', accessMode: 'readwrite' },
    };
  });

  afterEach(async () => {
    await db.close();
  });

  it('forgets the health history h-b sent, also of a woman h-a still follows', async () => {
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO cached_health_profiles (id, hospital_id, cid_hash, synced_at, created_at)
       VALUES ('hp-a', 'h-a', 'hash-a', ?, ?), ('hp-b', 'h-b', 'hash-a', ?, ?)`,
      [now, now, now, now],
    );
    await db.execute(
      `INSERT INTO cached_health_visits (id, hospital_id, cid_hash, visit_no, kind, visited_at, content_hash, synced_at, created_at)
       VALUES ('hv-a', 'h-a', 'hash-a', '1', 'opd', ?, 'x', ?, ?), ('hv-b', 'h-b', 'hash-a', '1', 'opd', ?, 'x', ?, ?)`,
      [now, now, now, now, now, now],
    );
    const res = await postBrowserAuthenticity(
      new NextRequest('http://localhost/api/sync/browser-authenticity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'name_unstable', reason: '0 matches' }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await db.query('SELECT id FROM cached_health_profiles')).toEqual([{ id: 'hp-a' }]);
    expect(await db.query('SELECT id FROM cached_health_visits')).toEqual([{ id: 'hv-a' }]);
  });

  it('purges h-b data cleanly with maternal_screening_assessments FK, preserves h-a referred journey, reports truthful counts, and runs at-most-once', async () => {
    const req1 = new NextRequest('http://localhost/api/sync/browser-authenticity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'name_unstable', reason: '0 matches' }),
    });
    const res1 = await postBrowserAuthenticity(req1);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    // Truthful deleted row counts via RETURNING id (not hardcoded 0 from void execute!)
    expect(body1.purged).toEqual({
      journeys: 1,
      ancVisits: 1,
      ancRisks: 1,
      newborns: 1,
      referrals: 1,
      laborPatients: 1,
    });

    // h-b's journey, labor patient, and maternal screening assessment are gone
    expect(
      await db.query(`SELECT id FROM maternal_journeys WHERE id = 'j-b'`),
    ).toHaveLength(0);
    expect(
      await db.query(`SELECT id FROM cached_patients WHERE id = 'p-b1'`),
    ).toHaveLength(0);
    expect(
      await db.query(`SELECT id FROM maternal_screening_assessments WHERE id = 'msa-b1'`),
    ).toHaveLength(0);

    // h-a's referred-in journey was NOT collateral damage!
    expect(
      await db.query(`SELECT id FROM maternal_journeys WHERE id = 'j-a-referred'`),
    ).toHaveLength(1);

    // Second name_unstable confirmation must NOT re-purge (purged === null)
    const req2 = new NextRequest('http://localhost/api/sync/browser-authenticity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'name_unstable', reason: 'still 0 matches' }),
    });
    const res2 = await postBrowserAuthenticity(req2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.purged).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// P0-11A: PostgresAdapter pool error listener, env pool sizing, rollback safety
// ---------------------------------------------------------------------------

describe('P0-11A: PostgresAdapter pool & transaction resilience', () => {
  const origPoolMax = process.env.DATABASE_POOL_MAX;
  const origStmtTimeout = process.env.DATABASE_STATEMENT_TIMEOUT_MS;

  afterEach(() => {
    if (origPoolMax === undefined) delete process.env.DATABASE_POOL_MAX;
    else process.env.DATABASE_POOL_MAX = origPoolMax;
    if (origStmtTimeout === undefined) delete process.env.DATABASE_STATEMENT_TIMEOUT_MS;
    else process.env.DATABASE_STATEMENT_TIMEOUT_MS = origStmtTimeout;
  });

  it('attaches pool error listener (does not throw unhandled error) and configures default max=30 & statement_timeout', () => {
    delete process.env.DATABASE_POOL_MAX;
    delete process.env.DATABASE_STATEMENT_TIMEOUT_MS;

    new PostgresAdapter('postgres://user:pass@localhost:5432/kklrms');
    expect(pgPoolMocks.lastConfig?.max).toBe(30);
    expect(pgPoolMocks.lastConfig?.statement_timeout).toBe(15000);
    expect(pgPoolMocks.lastInstance?.listenerCount('error')).toBeGreaterThanOrEqual(1);

    // Emitting an idle error must NOT throw an unhandled error event
    expect(() =>
      pgPoolMocks.lastInstance!.emit('error', new Error('idle client disconnected')),
    ).not.toThrow();
  });

  it('respects DATABASE_POOL_MAX and destroys poisoned client when ROLLBACK fails while rethrowing original error', async () => {
    process.env.DATABASE_POOL_MAX = '45';
    const adapter = new PostgresAdapter('postgres://user:pass@localhost:5432/kklrms');
    expect(pgPoolMocks.lastConfig?.max).toBe(45);

    const releaseSpy = vi.fn();
    const rollbackErr = new Error('connection terminated during rollback');
    const mockClient = {
      query: vi.fn(async (sql: string) => {
        if (sql === 'BEGIN') return { rows: [] };
        if (sql === 'ROLLBACK') throw rollbackErr;
        return { rows: [] };
      }),
      release: releaseSpy,
    };
    pgPoolMocks.lastInstance!.connect.mockResolvedValueOnce(mockClient);

    const originalErr = new Error('unique violation on insert');
    await expect(
      adapter.transaction(async () => {
        throw originalErr;
      }),
    ).rejects.toThrow('unique violation on insert');

    // Must pass rollbackErr to client.release(err) so pg-pool destroys the broken client
    expect(releaseSpy).toHaveBeenCalledWith(rollbackErr);
  });
});

// ---------------------------------------------------------------------------
// P0-11B: onboarding-session does not leak no-op setInterval handles
// ---------------------------------------------------------------------------

describe('P0-11B: startOnboardingHosxpSync does not allocate a leaked setInterval', () => {
  let db: DatabaseAdapter;
  const origEncKey = process.env.ENCRYPTION_KEY;

  beforeEach(async () => {
    process.env.ENCRYPTION_KEY = 'b'.repeat(64);
    db = await createTestDb();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES ('h-onb', '11005', 'รพ.ทดสอบ', 'F2', TRUE, 'ONLINE', ?, ?)`,
      [now, now],
    );
  });

  afterEach(async () => {
    stopOnboardingHosxpSync('h-onb');
    vi.restoreAllMocks();
    if (origEncKey === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = origEncKey;
    await db.close();
  });

  it('starts browser-only session record without calling setInterval', async () => {
    const { SseManager } = await import('@/lib/sse');
    const sseManager = SseManager.getInstance();
    const intervalSpy = vi.spyOn(globalThis, 'setInterval');
    const res = await startOnboardingHosxpSync({
      db,
      hospitalId: 'h-onb',
      hcode: '11005',
      bmsUrl: 'https://hosp.example/api',
      bearerToken: 'jwt-123456789012',
      marketplaceToken: 'mt-123456789012',
      databaseType: 'mysql',
      sseManager,
    });

    expect(res.started).toBe(true);
    expect(intervalSpy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// P0-13: SchemaSync.syncIndexes surfaces errors instead of silent catch {}
// ---------------------------------------------------------------------------

describe('P0-13: SchemaSync does not silently swallow index creation failures', () => {
  it('rethrows when a UNIQUE index cannot be created due to duplicate rows', async () => {
    const db = new PgliteAdapter(createPglite());
    try {
      await db.execute('CREATE TABLE dup_items (id TEXT PRIMARY KEY, code TEXT)');
      await db.execute("INSERT INTO dup_items (id, code) VALUES ('1', 'SAME'), ('2', 'SAME')");

      const tables: TableDefinition[] = [
        {
          name: 'dup_items',
          fields: [
            { name: 'id', type: 'uuid', primaryKey: true },
            { name: 'code', type: 'string', maxLength: 50 },
          ],
          indexes: [{ name: 'idx_dup_items_code_uniq', columns: ['code'], unique: true }],
        },
      ];

      await expect(SchemaSync.sync(db, tables, 'postgresql')).rejects.toThrow();
    } finally {
      await db.close();
    }
  });
});

// ---------------------------------------------------------------------------
// P1-O1: docker-compose.yml & CI workflow alignment
// ---------------------------------------------------------------------------

describe('P1-O1: DevOps config parity (docker-compose.yml & .github/workflows/ci.yml)', () => {
  const root = join(__dirname, '../../..');

  it('docker-compose.yml forwards all documented runtime feature & safety env vars', () => {
    const compose = readFileSync(join(root, 'docker-compose.yml'), 'utf8');
    for (const envVar of [
      'DATABASE_POOL_MAX',
      'DATABASE_STATEMENT_TIMEOUT_MS',
      'CSRF_TRUSTED_ORIGINS',
      'AUDIT_LOG_RETENTION_DAYS',
      'MOPH_ALERTS_ENABLED',
      'MOPH_PROMPT_API_URL',
      'CLINICAL_CHAT_ENABLED',
      'CLINICAL_CHAT_BASE_URL',
      'CLINICAL_CHAT_MODEL',
    ]) {
      expect(compose, `docker-compose.yml missing ${envVar}`).toContain(`${envVar}:`);
    }
  });

  it('CI workflow uses Node 22 matching Dockerfile', () => {
    const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain("node-version: '22'");
  });
});
