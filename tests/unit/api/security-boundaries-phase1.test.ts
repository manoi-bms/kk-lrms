// TDD for Phase 1 Step 2: Handler-level auth (P0-12), SSE hardening (P0-12),
// SSRF rejection at route boundaries (P0-3), and privilege/credential lifecycle (P1-A1).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createTestDb } from '../../helpers/testDb';
import { SeedOrchestrator } from '@/db/seeds/index';
import { testSessionUser } from '../../helpers/session';
import type { DatabaseAdapter } from '@/db/adapter';
import { SseManager } from '@/lib/sse';
import { createApiKey, validateApiKey } from '@/services/webhook';
import { generateKey } from '@/lib/encryption';
import { UserRole } from '@/types/domain';

process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY ?? generateKey();

let db: DatabaseAdapter;
let mockSessionUser: Record<string, unknown> | null = null;

vi.mock('@/db/connection', () => ({ getDatabase: async () => db }));
vi.mock('@/lib/ensure-init', () => ({ ensureInit: async () => {} }));
vi.mock('@/lib/auth', () => ({
  auth: async () => (mockSessionUser ? { user: mockSessionUser } : null),
}));
vi.mock('@/lib/auth-utils', () => ({
  validateBmsSession: vi.fn(),
  mapPositionToRole: vi.fn(),
}));

import { validateBmsSession } from '@/lib/auth-utils';
import { GET as getJourneys } from '@/app/api/journeys/route';
import { GET as getHospitalJourneys } from '@/app/api/hospitals/[hcode]/journeys/route';
import { GET as getHospitalPatients } from '@/app/api/hospitals/[hcode]/patients/route';
import { GET as getIncomingPregnancies } from '@/app/api/hospitals/[hcode]/incoming-pregnancies/route';
import { GET as getMaternalScreenSummaries } from '@/app/api/hospitals/[hcode]/maternal-screen-summaries/route';
import { GET as getPatientDetail } from '@/app/api/patients/[an]/route';
import { GET as getPatientContractions } from '@/app/api/patients/[an]/contractions/route';
import { GET as getPatientMaternalScreenings } from '@/app/api/patients/[an]/maternal-screenings/route';
import { GET as getPatientPartogram } from '@/app/api/patients/[an]/partogram/route';
import { GET as getPatientVitals } from '@/app/api/patients/[an]/vitals/route';
import { GET as getDashboard } from '@/app/api/dashboard/route';
import { GET as getHighRisk } from '@/app/api/dashboard/high-risk/route';
import { GET as getOutcomes } from '@/app/api/dashboard/outcomes/route';
import { GET as getDashboardReferrals } from '@/app/api/dashboard/referrals/route';
import { GET as getDashboardReferralInsights } from '@/app/api/dashboard/referrals/insights/route';
import { GET as getDashboardSse } from '@/app/api/sse/dashboard/route';
import { GET as getCallsSse } from '@/app/api/sse/calls/route';
import { POST as postOnboardingHosxpSync } from '@/app/api/onboarding/hosxp-sync/route';
import { POST as postOnboardingWebhookKey } from '@/app/api/onboarding/webhook-key/route';
import { POST as postOnboardingConfirmPush } from '@/app/api/onboarding/confirm-push/route';
import { PUT as putAdminBmsConfig } from '@/app/api/admin/hospitals/[hcode]/bms-config/route';
import { POST as postAdminTestConnection } from '@/app/api/admin/hospitals/[hcode]/test-connection/route';
import { DELETE as deleteAdminHospital } from '@/app/api/admin/hospitals/[hcode]/route';
import { POST as postHospitalPreflight } from '@/app/api/auth/hospital-preflight/route';
import { POST as postCreateCall } from '@/app/api/calls/route';

describe('Phase 1 Step 2 — Auth, SSRF, SSE & Privilege Boundaries', () => {
  beforeEach(async () => {
    db = await createTestDb();
    await new SeedOrchestrator().run(db);
    mockSessionUser = null;
    SseManager.resetForTests();
  });

  afterEach(() => {
    SseManager.resetForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('P0-12: Handler-level authentication on PHI, dashboard & SSE routes', () => {
    const req = (path: string) => new NextRequest(`http://localhost${path}`);

    it('rejects unauthenticated requests with 401 across all 16 PHI/dashboard/SSE GET routes', async () => {
      mockSessionUser = null;
      const responses = await Promise.all([
        getJourneys(req('/api/journeys')),
        getHospitalJourneys(req('/api/hospitals/10670/journeys'), {
          params: Promise.resolve({ hcode: '10670' }),
        }),
        getHospitalPatients(req('/api/hospitals/10670/patients'), {
          params: Promise.resolve({ hcode: '10670' }),
        }),
        getIncomingPregnancies(req('/api/hospitals/10670/incoming-pregnancies'), {
          params: Promise.resolve({ hcode: '10670' }),
        }),
        getMaternalScreenSummaries(req('/api/hospitals/10670/maternal-screen-summaries'), {
          params: Promise.resolve({ hcode: '10670' }),
        }),
        getPatientDetail(req('/api/patients/10670-12345'), {
          params: Promise.resolve({ an: '10670-12345' }),
        }),
        getPatientContractions(req('/api/patients/10670-12345/contractions'), {
          params: Promise.resolve({ an: '10670-12345' }),
        }),
        getPatientMaternalScreenings(req('/api/patients/10670-12345/maternal-screenings'), {
          params: Promise.resolve({ an: '10670-12345' }),
        }),
        getPatientPartogram(req('/api/patients/10670-12345/partogram'), {
          params: Promise.resolve({ an: '10670-12345' }),
        }),
        getPatientVitals(req('/api/patients/10670-12345/vitals'), {
          params: Promise.resolve({ an: '10670-12345' }),
        }),
        getDashboard(),
        getHighRisk(),
        getOutcomes(req('/api/dashboard/outcomes')),
        getDashboardReferrals(),
        getDashboardReferralInsights(),
        getDashboardSse(req('/api/sse/dashboard')),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(401);
      }
    });

    it('sets X-Accel-Buffering: no and unregisters dashboard SSE client on request abort', async () => {
      mockSessionUser = testSessionUser({ hospitalCode: '10670' });
      const abort = new AbortController();
      const request = new NextRequest('http://localhost/api/sse/dashboard', {
        signal: abort.signal,
      });

      const res = await getDashboardSse(request);
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Accel-Buffering')).toBe('no');
      expect(SseManager.getInstance().getClientCount()).toBe(1);

      abort.abort();
      expect(SseManager.getInstance().getClientCount()).toBe(0);
    });

    it('isolates /api/sse/calls clients from dashboard broadcast() while delivering sendToUser()', async () => {
      mockSessionUser = testSessionUser({ id: 'bms:user-calls-1', hospitalCode: '10670' });
      const abort = new AbortController();
      const res = await getCallsSse(
        new NextRequest('http://localhost/api/sse/calls', { signal: abort.signal }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('X-Accel-Buffering')).toBe('no');

      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      const first = await reader.read();
      expect(dec.decode(first.value)).toContain('event: connected');

      // Dashboard broadcast must NOT leak onto /api/sse/calls stream
      SseManager.getInstance().broadcast('patient-update', { an: '99999' });
      // Direct user event MUST still arrive
      const delivered = SseManager.getInstance().sendToUser('bms:user-calls-1', 'call:invite', {
        callId: 'call-1',
      });
      expect(delivered).toBe(1);

      const next = await reader.read();
      const chunk = dec.decode(next.value);
      expect(chunk).toContain('event: call:invite');
      expect(chunk).not.toContain('patient-update');

      abort.abort();
      expect(SseManager.getInstance().getClientCount()).toBe(0);
    });
  });

  describe('P0-3: SSRF rejection at onboarding, admin BMS config, test-connection & preflight', () => {
    it('blocks private/metadata apiUrl on POST /api/onboarding/hosxp-sync before outbound fetch', async () => {
      mockSessionUser = testSessionUser({ hospitalCode: '10670', accessMode: 'readwrite' });
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const res = await postOnboardingHosxpSync(
        new NextRequest('http://localhost/api/onboarding/hosxp-sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            apiUrl: 'http://169.254.169.254/latest/meta-data',
            bearerToken: 'tok',
            marketplaceToken: 'mkt',
          }),
        }),
      );

      expect(res.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('blocks private tunnelUrl on PUT /api/admin/hospitals/[hcode]/bms-config', async () => {
      mockSessionUser = testSessionUser({
        role: UserRole.ADMIN,
        hospitalCode: '10670',
        accessMode: 'readwrite',
      });
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const res = await putAdminBmsConfig(
        new NextRequest('http://localhost/api/admin/hospitals/10670/bms-config', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ tunnelUrl: 'http://127.0.0.1:5432' }),
        }),
        { params: Promise.resolve({ hcode: '10670' }) },
      );

      expect(res.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('blocks previously stored unsafe tunnel_url on POST /api/admin/hospitals/[hcode]/test-connection', async () => {
      mockSessionUser = testSessionUser({
        role: UserRole.ADMIN,
        hospitalCode: '10670',
        accessMode: 'readwrite',
      });
      const hospitals = await db.query<{ id: string }>(
        'SELECT id FROM hospitals WHERE hcode = ?',
        ['10670'],
      );
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO hospital_bms_config (id, hospital_id, tunnel_url, session_jwt, database_type, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['cfg-ssrf', hospitals[0].id, 'http://169.254.169.254', 'jwt', 'postgresql', now, now],
      );

      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const res = await postAdminTestConnection(
        new NextRequest('http://localhost/api/admin/hospitals/10670/test-connection', {
          method: 'POST',
        }),
        { params: Promise.resolve({ hcode: '10670' }) },
      );

      expect(res.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('blocks unsafe identity.tunnelUrl during POST /api/auth/hospital-preflight before version check', async () => {
      vi.mocked(validateBmsSession).mockResolvedValueOnce({
        name: 'Dr Test',
        userCid: '1100500090006',
        role: UserRole.NURSE,
        hospitalCode: '10670',
        hospitalName: 'รพ.ขอนแก่น',
        tunnelUrl: 'http://169.254.169.254',
        databaseType: 'postgresql',
        jwt: 'jwt',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const res = await postHospitalPreflight(
        new NextRequest('http://localhost/api/auth/hospital-preflight', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: 'sess-ssrf' }),
        }),
      );

      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; reason?: string };
      expect(body.ok).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('P1-A1: Privilege & credential lifecycle boundaries', () => {
    it('rejects non-admin confirmReonboard: true on POST /api/onboarding/hosxp-sync with 403', async () => {
      mockSessionUser = testSessionUser({
        role: UserRole.NURSE,
        hospitalCode: '10670',
        accessMode: 'readwrite',
      });

      const res = await postOnboardingHosxpSync(
        new NextRequest('http://localhost/api/onboarding/hosxp-sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            apiUrl: 'https://10670.tunnel.hosxp.net',
            bearerToken: 'tok',
            marketplaceToken: 'mkt',
            databaseType: 'postgresql',
            confirmReonboard: true,
          }),
        }),
      );

      expect(res.status).toBe(403);
    });

    it('rejects readonly sessions on onboarding mutations and POST /api/calls with 403', async () => {
      mockSessionUser = testSessionUser({
        role: UserRole.NURSE,
        hospitalCode: '10670',
        accessMode: 'readonly',
      });

      const r1 = await postOnboardingHosxpSync(
        new NextRequest('http://localhost/api/onboarding/hosxp-sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            apiUrl: 'https://10670.tunnel.hosxp.net',
            bearerToken: 'tok',
            marketplaceToken: 'mkt',
          }),
        }),
      );
      const r2 = await postOnboardingWebhookKey(
        new NextRequest('http://localhost/api/onboarding/webhook-key', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        }),
      );
      const r3 = await postOnboardingConfirmPush(
        new NextRequest('http://localhost/api/onboarding/confirm-push', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ keyPrefix: 'abcd1234' }),
        }),
      );
      const r4 = await postCreateCall(
        new Request('http://localhost/api/calls', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ calleeUserIds: ['user-2'] }),
        }),
      );

      expect(r1.status).toBe(403);
      expect(r2.status).toBe(403);
      expect(r3.status).toBe(403);
      expect(r4.status).toBe(403);
    });

    it('rejects webhook-key minting for a deactivated hospital', async () => {
      await db.execute('UPDATE hospitals SET is_active = false WHERE hcode = ?', ['10670']);
      mockSessionUser = testSessionUser({
        role: UserRole.NURSE,
        hospitalCode: '10670',
        accessMode: 'readwrite',
      });

      const res = await postOnboardingWebhookKey(
        new NextRequest('http://localhost/api/onboarding/webhook-key', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({}),
        }),
      );

      expect(res.status).toBe(403);
    });

    it('rejects API keys belonging to a deactivated hospital and revokes keys on DELETE /api/admin/hospitals/[hcode]', async () => {
      const hospitals = await db.query<{ id: string }>(
        'SELECT id FROM hospitals WHERE hcode = ?',
        ['10670'],
      );
      const hospitalId = hospitals[0].id;
      const { rawKey } = await createApiKey(db, hospitalId, 'Active key');

      // Active hospital key validates
      expect(await validateApiKey(db, rawKey)).not.toBeNull();

      // Flipping hospitals.is_active=false alone invalidates validateApiKey even before revocation
      await db.execute('UPDATE hospitals SET is_active = false WHERE id = ?', [hospitalId]);
      expect(await validateApiKey(db, rawKey)).toBeNull();

      // Re-activate, then deactivate via admin DELETE endpoint — must revoke webhook keys too
      await db.execute('UPDATE hospitals SET is_active = true WHERE id = ?', [hospitalId]);
      expect(await validateApiKey(db, rawKey)).not.toBeNull();

      mockSessionUser = testSessionUser({
        role: UserRole.ADMIN,
        hospitalCode: '00000',
        accessMode: 'readwrite',
      });
      const res = await deleteAdminHospital(
        new NextRequest('http://localhost/api/admin/hospitals/10670', { method: 'DELETE' }),
        { params: Promise.resolve({ hcode: '10670' }) },
      );
      expect(res.status).toBe(200);

      const keys = await db.query<{ is_active: boolean | number; revoked_at: string | null }>(
        'SELECT is_active, revoked_at FROM webhook_api_keys WHERE hospital_id = ?',
        [hospitalId],
      );
      expect(keys.every((k) => !k.is_active && k.revoked_at !== null)).toBe(true);
    });
  });
});
