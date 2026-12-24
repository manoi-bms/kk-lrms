// TDD for Phase 1 Step 3: Cross-hospital isolation (P0-2), raw CID elimination (P0-4),
// and PDPA serology/free-text/cp.*/AI-chat PHI fixes (P0-14).
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'node:crypto';
import { createTestDb } from '../../helpers/testDb';
import { testSessionUser } from '../../helpers/session';
import type { DatabaseAdapter } from '@/db/adapter';
import { generateKey, encrypt, getEncryptionKey } from '@/lib/encryption';
import {
  processAncWebhook,
  processWebhookPayload,
  processReferralCreate,
  processReferralUpdate,
  type WebhookAncPayload,
} from '@/services/webhook';
import {
  readJourneyDetailForHospital,
  readJourneyLabsForHospital,
  readReferralDetailForHospital,
  readReferralListForHospital,
} from '@/services/journey-access';
import { getHospitalPatientList } from '@/services/dashboard';
import { buildAlertFlex } from '@/config/moph-alert-templates';
import { logger } from '@/lib/logger';
import { maskCidsInText } from '@/lib/pii-mask';
import { buildChatContext } from '@/services/chat/context-builder';
import { executeToolCall } from '@/services/chat/tool-router';
import { getPatientContextTool } from '@/services/chat/tools';
import type { SseManager } from '@/lib/sse';
import { UserRole } from '@/types/domain';

let db: DatabaseAdapter;
let mockSessionUser: Record<string, unknown> | null = null;

vi.mock('@/db/connection', () => ({ getDatabase: async () => db }));
vi.mock('@/lib/ensure-init', () => ({ ensureInit: async () => {} }));
vi.mock('@/lib/auth', () => ({
  auth: async () => (mockSessionUser ? { user: mockSessionUser } : null),
}));

import { GET as getPatientDetail } from '@/app/api/patients/[an]/route';
import { GET as getAdminMophAlerts } from '@/app/api/admin/moph-alerts/route';

const HOSP_A = { id: '00000000-0000-4000-8000-0000000001a1', hcode: '99801' };
const HOSP_B = { id: '00000000-0000-4000-8000-0000000001b2', hcode: '99802' };
const HOSP_C = { id: '00000000-0000-4000-8000-0000000001c3', hcode: '99803' };
const VALID_CID = '1100500090006';
const sse = { broadcast: vi.fn() } as unknown as SseManager;

describe('Phase 1 Step 3 — PDPA & Cross-Hospital Isolation', () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY = generateKey();
  });

  beforeEach(async () => {
    db = await createTestDb();
    mockSessionUser = null;
    const now = new Date().toISOString();
    for (const h of [HOSP_A, HOSP_B, HOSP_C]) {
      await db.execute(
        `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
         VALUES (?, ?, ?, 'M2', true, 'ONLINE', ?, ?)`,
        [h.id, h.hcode, `รพ.${h.hcode}`, now, now],
      );
    }
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await db.close();
  });

  async function seedJourneyAtA() {
    await processAncWebhook(
      db,
      HOSP_A.id,
      {
        type: 'anc_data',
        hospitalCode: HOSP_A.hcode,
        patients: [
          {
            hn: 'HN-A1',
            name: 'นาง สมหญิง รักษาดี',
            cid: VALID_CID,
            birthday: '1994-05-10',
            pregNo: 1,
            lmp: '2026-01-01T00:00:00Z',
            pastMedicalHistory: 'Known HIV+ on TDF/3TC/DTG',
          },
        ],
      } as WebhookAncPayload,
      sse,
    );
    const rows = await db.query<{ id: string }>('SELECT id FROM maternal_journeys');
    return rows[0].id;
  }

  describe('P0-2: Cross-hospital isolation & forged referral blocking', () => {
    it('blocks Hospital B from deleting Hospital A journey via ANC action:delete', async () => {
      const journeyId = await seedJourneyAtA();

      await processAncWebhook(
        db,
        HOSP_B.id,
        {
          type: 'anc_data',
          hospitalCode: HOSP_B.hcode,
          patients: [
            {
              hn: 'HN-B9',
              name: 'นาง สมหญิง รักษาดี',
              cid: VALID_CID,
              action: 'delete',
            },
          ],
        } as WebhookAncPayload,
        sse,
      );

      const remaining = await db.query<{ id: string }>(
        'SELECT id FROM maternal_journeys WHERE id = ?',
        [journeyId],
      );
      expect(remaining).toHaveLength(1);
    });

    it('cleans maternal_screening_assessments FK cleanly on own-hospital labor and ANC deletes', async () => {
      const journeyId = await seedJourneyAtA();
      await processWebhookPayload(
        db,
        HOSP_A.id,
        {
          hospitalCode: HOSP_A.hcode,
          patients: [
            {
              an: 'AN-SCR1',
              hn: 'HN-A1',
              cid: VALID_CID,
              name: 'นาง สมหญิง รักษาดี',
              age: 30,
              admit_date: '2026-09-01T08:00:00Z',
              labor_status: 'ACTIVE',
            },
          ],
        } as never,
        sse,
      );
      const patientId = (
        await db.query<{ id: string }>('SELECT id FROM cached_patients WHERE an = ?', ['AN-SCR1'])
      )[0].id;
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO maternal_screening_assessments
           (id, hospital_id, labor_admission_id, journey_id, source_system, source_pk,
            assessed_at, input_json, local_tier, emergency_acuity, is_complete,
            suspected_conditions_json, matches_json, missing_fields_json,
            rule_set_version, created_at)
         VALUES (?, ?, ?, ?, 'hosxp', 'scr-1', ?, '{}', 'LOW', 'STABLE', true,
                 '[]', '[]', '[]', 'v1', ?)`,
        [uuidv4(), HOSP_A.id, patientId, journeyId, now, now],
      );

      // Own-hospital ANC delete must null journey_id on maternal_screening_assessments and succeed
      await expect(
        processAncWebhook(
          db,
          HOSP_A.id,
          {
            type: 'anc_data',
            hospitalCode: HOSP_A.hcode,
            patients: [{ hn: 'HN-A1', name: 'นาง สมหญิง รักษาดี', cid: VALID_CID, action: 'delete' }],
          } as WebhookAncPayload,
          sse,
        ),
      ).resolves.toBeDefined();

      // Own-hospital labor delete must remove maternal_screening_assessments and succeed
      await expect(
        processWebhookPayload(
          db,
          HOSP_A.id,
          {
            hospitalCode: HOSP_A.hcode,
            patients: [
              {
                an: 'AN-SCR1',
                hn: 'HN-A1',
                cid: VALID_CID,
                name: 'นาง สมหญิง รักษาดี',
                action: 'delete',
              },
            ],
          } as never,
          sse,
        ),
      ).resolves.toBeDefined();
    });

    it('rejects self-referral and prevents unrelated hospital from hijacking current_hospital_id in processReferralCreate', async () => {
      const journeyId = await seedJourneyAtA();

      await expect(
        processReferralCreate(
          db,
          HOSP_A.id,
          {
            type: 'referral',
            hospitalCode: HOSP_A.hcode,
            referralId: 'SELF-1',
            hn: 'HN-A1',
            cid: VALID_CID,
            name: 'นาง สมหญิง รักษาดี',
            toHospitalCode: HOSP_A.hcode,
            reason: 'self',
          },
          sse,
        ),
      ).rejects.toThrow();

      await processReferralCreate(
        db,
        HOSP_B.id,
        {
          type: 'referral',
          hospitalCode: HOSP_B.hcode,
          referralId: 'FORGED-1',
          hn: 'HN-B1',
          cid: VALID_CID,
          name: 'นาง สมหญิง รักษาดี',
          toHospitalCode: HOSP_C.hcode,
          reason: 'forged',
        },
        sse,
      );

      const j = (
        await db.query<{ current_hospital_id: string }>(
          'SELECT current_hospital_id FROM maternal_journeys WHERE id = ?',
          [journeyId],
        )
      )[0];
      expect(j.current_hospital_id).toBe(HOSP_A.id);
    });

    // Women are often referred on by a hospital that never registered them, so
    // the receiving team must not lose HIV and syphilis results because of it.
    it('keeps full access for a receiving hospital whose sender did not register her', async () => {
      const journeyId = await seedJourneyAtA();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO cached_referrals
           (id, journey_id, from_hospital_id, to_hospital_id, status, urgency_level, reason, initiated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'INITIATED', 'ROUTINE', 'preterm labour', ?, ?, ?)`,
        [uuidv4(), journeyId, HOSP_B.id, HOSP_C.id, now, now, now],
      );

      const labsRead = await readJourneyLabsForHospital(db, journeyId, HOSP_C.hcode);
      expect(labsRead).toMatchObject({ status: 'ok', tier: 'full' });

      const detailRead = await readJourneyDetailForHospital(db, journeyId, HOSP_C.hcode);
      expect(detailRead?.serologyWithheld).toBe(false);
      expect(detailRead?.referrals[0]?.reason).toBe('preterm labour');
    });

    it('shows a hospital only the text of its own referral when it creates one', async () => {
      const journeyId = await seedJourneyAtA();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO cached_referrals
           (id, journey_id, from_hospital_id, to_hospital_id, status, urgency_level, reason, initiated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ARRIVED', 'ROUTINE', 'written by B', ?, ?, ?),
                (?, ?, ?, ?, 'ARRIVED', 'ROUTINE', 'HIV on ART', ?, ?, ?)`,
        [
          uuidv4(),
          journeyId,
          HOSP_B.id,
          HOSP_C.id,
          now,
          now,
          now,
          uuidv4(),
          journeyId,
          HOSP_A.id,
          HOSP_C.id,
          now,
          now,
          now,
        ],
      );

      const labsRead = await readJourneyLabsForHospital(db, journeyId, HOSP_B.hcode);
      expect(labsRead).toMatchObject({ status: 'ok', tier: 'non_sensitive' });

      const detailRead = await readJourneyDetailForHospital(db, journeyId, HOSP_B.hcode);
      expect(detailRead?.serologyWithheld).toBe(true);
      expect(detailRead?.journey.pastMedicalHistory).toBeNull();
      expect(detailRead?.referrals.map((r) => r.reason).sort()).toEqual(['', 'written by B']);
    });

    it('allows multi-hop referral A -> B (ACCEPTED) -> C to unlock labs for C', async () => {
      const journeyId = await seedJourneyAtA();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO cached_referrals
           (id, journey_id, from_hospital_id, to_hospital_id, status, urgency_level, reason, initiated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ACCEPTED', 'ROUTINE', 'hop1', ?, ?, ?),
                (?, ?, ?, ?, 'INITIATED', 'ROUTINE', 'hop2', ?, ?, ?)`,
        [
          uuidv4(),
          journeyId,
          HOSP_A.id,
          HOSP_B.id,
          now,
          now,
          now,
          uuidv4(),
          journeyId,
          HOSP_B.id,
          HOSP_C.id,
          now,
          now,
          now,
        ],
      );

      const labsRead = await readJourneyLabsForHospital(db, journeyId, HOSP_C.hcode);
      expect(labsRead.status).toBe('ok');
      if (labsRead.status === 'ok') expect(labsRead.tier).toBe('full');
    });

    it('rejects regressing terminal REJECTED/ARRIVED referral in processReferralUpdate', async () => {
      await seedJourneyAtA();
      await processReferralCreate(
        db,
        HOSP_A.id,
        {
          type: 'referral',
          hospitalCode: HOSP_A.hcode,
          referralId: 'REF-TERM',
          hn: 'HN-A1',
          cid: VALID_CID,
          name: 'นาง สมหญิง รักษาดี',
          toHospitalCode: HOSP_B.hcode,
          reason: 'preeclampsia',
        },
        sse,
      );
      await processReferralUpdate(
        db,
        HOSP_B.id,
        {
          type: 'referral_update',
          hospitalCode: HOSP_B.hcode,
          referralId: 'REF-TERM',
          fromHospitalCode: HOSP_A.hcode,
          status: 'REJECTED',
          rejectionReason: 'full',
        },
        sse,
      );
      await expect(
        processReferralUpdate(
          db,
          HOSP_B.id,
          {
            type: 'referral_update',
            hospitalCode: HOSP_B.hcode,
            referralId: 'REF-TERM',
            fromHospitalCode: HOSP_A.hcode,
            status: 'ARRIVED',
          },
          sse,
        ),
      ).rejects.toThrow();
    });
  });

  describe('P0-4: Raw 13-digit CID scrubbed from LINE templates, logger & admin alerts API', () => {
    it('scrubs raw and formatted 13-digit CIDs inside buildAlertFlex caseRef', () => {
      const bubble = buildAlertFlex({
        severity: 'high',
        recipientScope: 'province_center',
        hospitalName: 'รพ.ขอนแก่น',
        caseRef: `ANC-${VALID_CID}-G1`,
        detailLevel: 'full',
      });
      const json = JSON.stringify(bubble);
      expect(json).not.toContain(VALID_CID);
    });

    it('scrubs raw and formatted 13-digit CIDs from arbitrary string fields in logger', () => {
      const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
      logger.info('moph_alert_enqueued', {
        caseRef: `ANC-${VALID_CID}-G1`,
        note: 'formatted 1-1005-00090-00-6 in log',
      });
      expect(spy).toHaveBeenCalledTimes(1);
      const emitted = String(spy.mock.calls[0][0]);
      expect(emitted).not.toContain(VALID_CID);
      expect(emitted).not.toContain('1-1005-00090-00-6');
    });

    it('masks embedded CID in case_id returned by GET /api/admin/moph-alerts', async () => {
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO moph_alert_log
           (id, case_id, hospital_id, origin_hcode, hospital_name, recipient_cid,
            recipient_scope, detail_level, alert_source, severity, rule_id, title,
            status, attempts, local_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'รพ.ทดสอบ', '3320500282121', 'province_center', 'full',
                 'anc_hr3', 'high', 'hr3', 'alert', 'sent', 1, '2026-12-08', ?, ?)`,
        [uuidv4(), `ANC-${VALID_CID}-G1`, HOSP_A.id, HOSP_A.hcode, now, now],
      );
      mockSessionUser = testSessionUser({
        role: UserRole.ADMIN,
        hospitalCode: '00000',
        accessMode: 'readwrite',
      });
      const res = await getAdminMophAlerts(
        new NextRequest('http://localhost/api/admin/moph-alerts'),
      );
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).not.toContain(VALID_CID);
    });
  });

  describe('P0-14: PDPA serology, free-text redaction, cp.* projection & AI chat PHI', () => {
    it('withholds restricted diagnosisCode AND blanks referral reason on GET /api/patients/[an] for unrelated hospital', async () => {
      const journeyId = await seedJourneyAtA();
      await processWebhookPayload(
        db,
        HOSP_A.id,
        {
          hospitalCode: HOSP_A.hcode,
          patients: [
            {
              an: 'AN-HIV1',
              hn: 'HN-A1',
              cid: VALID_CID,
              name: 'นาง สมหญิง รักษาดี',
              age: 30,
              admit_date: '2026-09-01T08:00:00Z',
              labor_status: 'ACTIVE',
            },
          ],
        } as never,
        sse,
      );
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO cached_referrals
           (id, journey_id, from_hospital_id, to_hospital_id, status, urgency_level, reason, diagnosis_code, initiated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ACCEPTED', 'ROUTINE', 'HIV positive viral load high', 'B20', ?, ?, ?)`,
        [uuidv4(), journeyId, HOSP_A.id, HOSP_B.id, now, now, now],
      );

      // Unrelated hospital C must NOT see B20 or free-text HIV reason
      mockSessionUser = testSessionUser({ hospitalCode: HOSP_C.hcode });
      const resUnrelated = await getPatientDetail(
        new NextRequest(`http://localhost/api/patients/${HOSP_A.hcode}-AN-HIV1`),
        { params: Promise.resolve({ an: `${HOSP_A.hcode}-AN-HIV1` }) },
      );
      expect(resUnrelated.status).toBe(200);
      const txtC = await resUnrelated.text();
      expect(txtC).not.toContain('B20');
      expect(txtC).not.toContain('viral load');

      // Registering hospital A DOES see B20 and reason
      mockSessionUser = testSessionUser({ hospitalCode: HOSP_A.hcode });
      const resOwner = await getPatientDetail(
        new NextRequest(`http://localhost/api/patients/${HOSP_A.hcode}-AN-HIV1`),
        { params: Promise.resolve({ an: `${HOSP_A.hcode}-AN-HIV1` }) },
      );
      const txtA = await resOwner.text();
      expect(txtA).toContain('B20');
      expect(txtA).toContain('viral load');
    });

    it('blanks pastMedicalHistory, referral reason & rejectionReason for restricted viewers (fail-closed)', async () => {
      const journeyId = await seedJourneyAtA();
      const refId = uuidv4();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO cached_referrals
           (id, journey_id, from_hospital_id, to_hospital_id, status, urgency_level, reason, rejection_reason, diagnosis_code, initiated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'REJECTED', 'ROUTINE', 'Maternal HIV + ARV', 'No isolation bed for HIV', 'B20', ?, ?, ?)`,
        [refId, journeyId, HOSP_A.id, HOSP_B.id, now, now, now],
      );

      const jDetail = await readJourneyDetailForHospital(db, journeyId, HOSP_C.hcode);
      expect(jDetail?.journey.pastMedicalHistory).toBeNull();
      expect(jDetail?.referrals[0]?.reason).toBe('');

      const refDetail = await readReferralDetailForHospital(db, refId, HOSP_C.hcode);
      expect(refDetail?.diagnosisCode).toBeNull();
      expect(refDetail?.reason).toBe('');
      expect(refDetail?.rejectionReason).toBeNull();

      const refList = await readReferralListForHospital(db, {}, HOSP_C.hcode);
      const row = refList.referrals.find((r) => r.id === refId);
      expect(row?.reason).toBe('');
      expect(row?.diagnosisCode).toBeNull();

      // Both hospitals on the referral keep its text, even once it is rejected.
      for (const party of [HOSP_A, HOSP_B]) {
        const ref = await readReferralDetailForHospital(db, refId, party.hcode);
        expect(ref?.reason).toBe('Maternal HIV + ARV');
        expect(ref?.rejectionReason).toBe('No isolation bed for HIV');
      }
      // Being on a rejected referral still does not open the rest of her record.
      const rejectedReceiver = await readJourneyDetailForHospital(db, journeyId, HOSP_B.hcode);
      expect(rejectedReceiver?.serologyWithheld).toBe(true);
      expect(rejectedReceiver?.journey.pastMedicalHistory).toBeNull();
    });

    it('shows a sender its own referral reason on GET /api/patients/[an]', async () => {
      const journeyId = await seedJourneyAtA();
      const now = new Date().toISOString();
      await processWebhookPayload(
        db,
        HOSP_A.id,
        {
          hospitalCode: HOSP_A.hcode,
          patients: [
            {
              an: 'AN-SND1',
              hn: 'HN-A1',
              cid: VALID_CID,
              name: 'นาง สมหญิง รักษาดี',
              age: 30,
              admit_date: '2026-09-01T08:00:00Z',
              labor_status: 'ACTIVE',
            },
          ],
        } as never,
        sse,
      );
      await db.execute(
        `INSERT INTO cached_referrals
           (id, journey_id, from_hospital_id, to_hospital_id, status, urgency_level, reason, initiated_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ARRIVED', 'ROUTINE', 'sent by B', ?, ?, ?),
                (?, ?, ?, ?, 'ARRIVED', 'ROUTINE', 'sent by A', ?, ?, ?)`,
        [
          uuidv4(),
          journeyId,
          HOSP_B.id,
          HOSP_C.id,
          now,
          now,
          now,
          uuidv4(),
          journeyId,
          HOSP_A.id,
          HOSP_C.id,
          now,
          now,
          now,
        ],
      );

      mockSessionUser = testSessionUser({ hospitalCode: HOSP_B.hcode });
      const res = await getPatientDetail(
        new NextRequest(`http://localhost/api/patients/${HOSP_A.hcode}-AN-SND1`),
        { params: Promise.resolve({ an: `${HOSP_A.hcode}-AN-SND1` }) },
      );
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain('sent by B');
      expect(text).not.toContain('sent by A');
    });

    it('omits cid and cid_hash from getHospitalPatientList (no SELECT cp.* leak)', async () => {
      const now = new Date().toISOString();
      const cidHash = createHash('sha256').update(VALID_CID).digest('hex');
      await db.execute(
        `INSERT INTO cached_patients
           (id, hospital_id, hn, an, name, cid, cid_hash, age, admit_date, labor_status, synced_at, created_at, updated_at)
         VALUES (?, ?, 'HN-P1', 'AN-P1', ?, ?, ?, 28, ?, 'ACTIVE', ?, ?, ?)`,
        [
          uuidv4(),
          HOSP_A.id,
          encrypt('นาง ทดสอบ', getEncryptionKey()),
          encrypt(VALID_CID, getEncryptionKey()),
          cidHash,
          now,
          now,
          now,
          now,
        ],
      );

      const result = await getHospitalPatientList(db, HOSP_A.hcode, { status: 'active' });
      expect(result.patients).toHaveLength(1);
      const serialized = JSON.stringify(result.patients[0]);
      expect(serialized).not.toContain(cidHash);
      expect('cid' in result.patients[0]).toBe(false);
      expect('cid_hash' in result.patients[0]).toBe(false);
    });

    it('maskCidsInText scrubs hyphenated and space-separated Thai CIDs', () => {
      expect(maskCidsInText('ผู้ป่วย 1-4099-00123-45-6 มาตรวจ')).toBe('ผู้ป่วย 1XXXXXXXX3456 มาตรวจ');
      expect(maskCidsInText('ผู้ป่วย 1 4099 00123 45 6 มาตรวจ')).toBe('ผู้ป่วย 1XXXXXXXX3456 มาตรวจ');
      expect(maskCidsInText('raw 3320500282121 ok')).toBe('raw 3XXXXXXXX2121 ok');
      // 10-digit phone number stays intact
      expect(maskCidsInText('โทร 081-234-5678')).toBe('โทร 081-234-5678');
    });

    it('buildChatContext excludes DISCHARGED/DELIVERED patients and executeToolCall omits partial cid', async () => {
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO cached_patients
           (id, hospital_id, hn, an, name, cid, cid_hash, age, admit_date, labor_status, synced_at, created_at, updated_at)
         VALUES (?, ?, 'HN-ACT', 'AN-ACT', ?, ?, 'h1', 27, ?, 'ACTIVE', ?, ?, ?),
                (?, ?, 'HN-OLD', 'AN-OLD', ?, ?, 'h2', 31, ?, 'DELIVERED', ?, ?, ?)`,
        [
          uuidv4(),
          HOSP_A.id,
          encrypt('นาง กำลังคลอด แซ่ตั้ง', getEncryptionKey()),
          encrypt(VALID_CID, getEncryptionKey()),
          now,
          now,
          now,
          now,
          uuidv4(),
          HOSP_A.id,
          encrypt('นาง จำหน่ายแล้ว แซ่ลี้', getEncryptionKey()),
          encrypt('3320500282121', getEncryptionKey()),
          now,
          now,
          now,
          now,
        ],
      );

      const ctx = await buildChatContext(db, HOSP_A.hcode);
      expect(ctx.patients.map((p) => p.an)).toEqual(['AN-ACT']);

      const toolRes = await executeToolCall(db, HOSP_A.hcode, getPatientContextTool.function.name, {
        hn: 'HN-ACT',
      });
      expect(toolRes.ok).toBe(true);
      expect(toolRes.patient?.cid).toBe('');
    });
  });
});
