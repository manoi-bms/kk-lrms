// Phase 1 Clinical Safety & CDSS Hardening — TDD regression suite (P0-5 through P0-9)
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../../helpers/testDb';
import type { DatabaseAdapter } from '@/db/adapter';
import { _internals as partogramInternals } from '@/services/partogram';
import { obs, tAt } from './partogram-cdss-fixtures';
import { evaluateMaternalScreen } from '@/services/maternal-screening';
import type { MaternalScreenInput } from '@/types/maternal-screening';
import { calculateCpdScore, handleMissingFactors } from '@/services/cpd-score';
import { upsertCachedPatients } from '@/services/sync/patient';
import { classifyAncLab } from '@/services/anc-lab-classifier';
import { presentLabResult } from '@/services/anc-lab-presentation';
import type { JourneyLabResult } from '@/services/anc-lab-results';
import { overdueInvestigations } from '@/services/anc-clinical';
import { syncNewbornsFromPregnancyRows } from '@/services/sync/newborn';
import { getStageKPIs } from '@/services/dashboard';

const { analyzeCervix, analyzeLiquorMoulding, analyzeUrine } = partogramInternals;

// ---------------------------------------------------------------------------
// P0-5: Partograph CDSS (Action Line >= 6cm, Rule 14 arrest, dipstick, liquor/moulding)
// ---------------------------------------------------------------------------

describe('P0-5: Partograph CDSS safety fixes', () => {
  describe('Action Line at >= 6 cm dilation', () => {
    it('fires CRITICAL for 4 cm -> 6.5 cm after 14 hours (previously clamped to ALERT)', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 4 }, tAt(0)),
        obs({ cervicalDilationCm: 6.5 }, tAt(14 * 60)),
      ]);
      const action = alerts.find(
        (a) =>
          a.section === 'CERVIX' && a.severity === 'CRITICAL' && a.message.includes('Action line'),
      );
      expect(action).toBeDefined();
      expect(action?.obsIndex).toBe(1);
    });

    it('fires CRITICAL for 6 cm -> 7 cm after 6 hours (Action Line is at 8.4 cm)', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 6 }, tAt(0)),
        obs({ cervicalDilationCm: 7 }, tAt(6 * 60)),
      ]);
      const action = alerts.find(
        (a) =>
          a.section === 'CERVIX' && a.severity === 'CRITICAL' && a.message.includes('Action line'),
      );
      expect(action).toBeDefined();
    });

    it('fires CRITICAL for 4 cm -> 9 cm after 11 hours (2h past Action Line hitting 10 cm at 9h)', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 4 }, tAt(0)),
        obs({ cervicalDilationCm: 9 }, tAt(11 * 60)),
      ]);
      const action = alerts.find(
        (a) =>
          a.section === 'CERVIX' && a.severity === 'CRITICAL' && a.message.includes('Action line'),
      );
      expect(action).toBeDefined();
    });

    it('keeps ALERT (not CRITICAL) when ahead of Action Line but behind Alert Line (4 cm -> 9 cm at 8h)', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 4 }, tAt(0)),
        obs({ cervicalDilationCm: 9 }, tAt(8 * 60)),
      ]);
      const cervix = alerts.filter((a) => a.section === 'CERVIX');
      expect(cervix).toHaveLength(1);
      expect(cervix[0].severity).toBe('ALERT');
    });

    it('never flags Action/Alert line at full dilation (10 cm)', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 4 }, tAt(0)),
        obs({ cervicalDilationCm: 10 }, tAt(14 * 60)),
      ]);
      expect(alerts.filter((a) => a.section === 'CERVIX')).toEqual([]);
    });
  });

  describe('Rule 14 active-phase arrest across non-PV rows and frequent PVs', () => {
    it('fires CRITICAL Labour arrest even when FHR/vital rows (cervicalDilationCm: null) interleave PVs', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 6 }, tAt(0)),
        obs({ cervicalDilationCm: null, fetalHeartRate: 140 }, tAt(60)),
        obs({ cervicalDilationCm: null, fetalHeartRate: 142 }, tAt(120)),
        obs({ cervicalDilationCm: 6 }, tAt(150)), // 2.5h later, zero progress
        obs({ cervicalDilationCm: null, fetalHeartRate: 138 }, tAt(180)), // latest row is non-PV
      ]);
      const arrest = alerts.find((a) => a.message.startsWith('Labour arrest'));
      expect(arrest).toBeDefined();
      expect(arrest?.severity).toBe('CRITICAL');
      expect(arrest?.obsIndex).toBe(3);
    });

    it('fires CRITICAL Labour arrest across consecutive 1.5h PVs with zero progress spanning 3h total', () => {
      const alerts = analyzeCervix([
        obs({ cervicalDilationCm: 6 }, tAt(0)),
        obs({ cervicalDilationCm: 6 }, tAt(90)),
        obs({ cervicalDilationCm: 6 }, tAt(180)),
      ]);
      const arrest = alerts.find((a) => a.message.startsWith('Labour arrest'));
      expect(arrest).toBeDefined();
      expect(arrest?.severity).toBe('CRITICAL');
      expect(arrest?.obsIndex).toBe(2);
    });
  });

  describe('Urine dipstick numeric-plus notation (2+, 3+, 4+, +2, +3, +4)', () => {
    it.each(['2+', '3+', '4+', '+2', '+3', '+4', '2 +', 'Positive (2+)'])(
      'flags urineProtein %s as ALERT',
      (grade) => {
        const alerts = analyzeUrine([obs({ urineProtein: grade }, tAt(0))]);
        expect(alerts).toHaveLength(1);
        expect(alerts[0]).toMatchObject({ severity: 'ALERT', section: 'URINE' });
      },
    );

    it.each(['2+', '+3'])('flags urineAcetone and urineGlucose %s as ALERT', (grade) => {
      const alerts = analyzeUrine([obs({ urineAcetone: grade, urineGlucose: grade }, tAt(0))]);
      expect(alerts).toHaveLength(2);
    });

    it.each(['1+', '+1', '+', 'Trace', 'NEG', '0'])(
      'does not flag low/negative grade %s',
      (grade) => {
        expect(analyzeUrine([obs({ urineProtein: grade }, tAt(0))])).toEqual([]);
      },
    );
  });

  describe('Liquor (Thai + WHO M1-M3/MSAF + amnioticTypeName) and Moulding (2+/3+)', () => {
    it('flags Thai thick meconium and M3 as CRITICAL, including via amnioticTypeName', () => {
      expect(
        analyzeLiquorMoulding([
          obs({ amnioticFluid: null, amnioticTypeName: 'น้ำคร่ำขี้เทาข้น' }, tAt(0)),
        ]),
      ).toContainEqual(expect.objectContaining({ severity: 'CRITICAL', section: 'LIQUOR' }));
      expect(analyzeLiquorMoulding([obs({ amnioticFluid: 'M3' }, tAt(0))])).toContainEqual(
        expect.objectContaining({ severity: 'CRITICAL', section: 'LIQUOR' }),
      );
    });

    it('flags Thai meconium, MSAF, M1/M2, and Thai blood-stained as ALERT, without false-positive on ไม่มีขี้เทา', () => {
      for (const sample of ['ขี้เทา', 'MSAF', 'M1', 'M2', 'ปนเลือด']) {
        const alerts = analyzeLiquorMoulding([obs({ amnioticTypeName: sample }, tAt(0))]);
        expect(alerts.filter((a) => a.section === 'LIQUOR')).toHaveLength(1);
        expect(alerts[0].severity).toBe('ALERT');
      }
      expect(
        analyzeLiquorMoulding([obs({ amnioticTypeName: 'ใส ไม่มีขี้เทา' }, tAt(0))]).filter(
          (a) => a.section === 'LIQUOR',
        ),
      ).toEqual([]);
    });

    it('flags moulding 3+/+3 as CRITICAL and 2+/+2 as ALERT, while 1+ stays silent', () => {
      expect(analyzeLiquorMoulding([obs({ moulding: '3+' }, tAt(0))])[0]?.severity).toBe(
        'CRITICAL',
      );
      expect(analyzeLiquorMoulding([obs({ moulding: '+3' }, tAt(0))])[0]?.severity).toBe(
        'CRITICAL',
      );
      expect(analyzeLiquorMoulding([obs({ moulding: '2+' }, tAt(0))])[0]?.severity).toBe('ALERT');
      expect(analyzeLiquorMoulding([obs({ moulding: '+2' }, tAt(0))])[0]?.severity).toBe('ALERT');
      expect(analyzeLiquorMoulding([obs({ moulding: '1+' }, tAt(0))])).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------
// P0-6: Maternal Triage Acuity — prevent false STABLE on life-threatening vitals
// ---------------------------------------------------------------------------

describe('P0-6: Maternal screening emergencyAcuity safety rules', () => {
  const EVALUATED_AT = '2026-12-08T00:00:00.000Z';
  const stableBaseline: MaternalScreenInput = {
    gaWeeks: 34,
    gaDays: 0,
    piHDiagnosed: false,
    systolicBp: 118,
    diastolicBp: 74,
    proteinuriaGrade: 'NEGATIVE',
    creatinineMgDl: null,
    creatinineBaselineMgDl: null,
    plateletPerUl: null,
    astIuL: null,
    altIuL: null,
    urineOutputMlPerHour: null,
    headache: 'NONE',
    blurredVision: false,
    epigastricPain: false,
    pulmonaryEdema: false,
    rightUpperQuadrantPain: false,
    vaginalBleeding: false,
    estimatedBleedingMl: null,
    bleedingRate: 'SPOTTING',
    concealedBleedingSuspected: false,
    abdominalOrBackPain: false,
    uterineTenderness: false,
    frequentContractions: false,
    contractionDurationExceedsInterval: false,
    suprapubicTenderness: false,
    bandlsRing: false,
    membranesRuptured: false,
    abnormalPresentation: false,
    fetalHeartRateBpm: 140,
    fetalTracingPattern: 'REASSURING',
    maternalPulseBpm: 80,
    respiratoryRatePerMin: 18,
    oxygenSaturationPct: 98,
    consciousness: 'ALERT',
    shockSignsPresent: false,
    placentaPreviaExcluded: null,
    placentaLocationSource: 'UNKNOWN',
  };

  it('baseline normal patient remains STABLE', () => {
    expect(evaluateMaternalScreen(stableBaseline, EVALUATED_AT).emergencyAcuity).toBe('STABLE');
  });

  it.each([
    ['cardiac arrest (pulse 0)', { maternalPulseBpm: 0 }, 'EMERGENCY'],
    ['severe maternal bradycardia (pulse 42)', { maternalPulseBpm: 42 }, 'EMERGENCY'],
    ['profound hypotension (SBP 65)', { systolicBp: 65, diastolicBp: 40 }, 'EMERGENCY'],
    ['hypotension (SBP 85)', { systolicBp: 85, diastolicBp: 55 }, 'URGENT'],
    ['severe hypertension SBP >= 160', { systolicBp: 175, diastolicBp: 95 }, 'URGENT'],
    ['severe hypertension DBP >= 110', { systolicBp: 148, diastolicBp: 114 }, 'URGENT'],
    ['acute pulmonary edema', { pulmonaryEdema: true }, 'EMERGENCY'],
    ['severe Doppler fetal bradycardia (<100)', { fetalHeartRateBpm: 80 }, 'EMERGENCY'],
    ['severe Doppler fetal tachycardia (>180)', { fetalHeartRateBpm: 195 }, 'EMERGENCY'],
    ['Doppler fetal bradycardia (105)', { fetalHeartRateBpm: 105 }, 'URGENT'],
    ['Doppler fetal tachycardia (168)', { fetalHeartRateBpm: 168 }, 'URGENT'],
    ['severe tachypnea (RR 34)', { respiratoryRatePerMin: 34 }, 'EMERGENCY'],
    ['respiratory depression (RR 8)', { respiratoryRatePerMin: 8 }, 'EMERGENCY'],
    ['major hemorrhage >= 1000 mL', { estimatedBleedingMl: 1200 }, 'EMERGENCY'],
    ['obtunded AVPU VOICE', { consciousness: 'VOICE' as const }, 'URGENT'],
    ['active MODERATE bleeding', { bleedingRate: 'MODERATE' as const }, 'URGENT'],
  ] as const)('never labels %s as STABLE -> expects %s', (_label, override, expectedAcuity) => {
    const res = evaluateMaternalScreen({ ...stableBaseline, ...override }, EVALUATED_AT);
    expect(res.emergencyAcuity).toBe(expectedAcuity);
  });
});

// ---------------------------------------------------------------------------
// P0-7 (Service layer): CPD plausibility / NaN / zero-sentinel guards
// ---------------------------------------------------------------------------

describe('P0-7: CPD score & patient sync plausibility guards', () => {
  it('treats NaN, zero sentinels, and unit mismatches (meters / kg / fraction Hct) as missing', () => {
    const dirty = {
      gravida: 0, // invalid sentinel
      ancCount: Number.NaN, // NaN
      gaWeeks: 0, // invalid sentinel
      heightCm: 1.58, // meters instead of cm (previously scored +2!)
      weightDiffKg: Number.POSITIVE_INFINITY,
      fundalHeightCm: 0, // zero sentinel
      usWeightG: 3.6, // kg instead of grams (previously silently scored 0!)
      hematocritPct: 0, // zero sentinel (previously scored +1.5!)
    };
    const missing = handleMissingFactors(dirty);
    expect(missing).toHaveLength(8);

    const result = calculateCpdScore(dirty);
    expect(result.score).toBe(0);
    expect(result.missingFactors).toHaveLength(8);
    expect(Object.keys(result.factorScores)).toHaveLength(0);
  });

  it('still accepts ancCount === 0 as valid (0 ANC visits = +1.5 points)', () => {
    const result = calculateCpdScore({ ancCount: 0 });
    expect(result.factorScores.ancCount).toBe(1.5);
    expect(result.missingFactors).not.toContain('ancCount');
  });

  it('does not compute bogus weight_diff_kg when prePregnancyWeightKg is 0 in upsertCachedPatients', async () => {
    const db = await createTestDb();
    try {
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
         VALUES ('h-cpd', '10670', 'รพ.ขอนแก่น', 'A_S', TRUE, 'ONLINE', ?, ?)`,
        [now, now],
      );
      await upsertCachedPatients(db, 'h-cpd', [
        {
          hn: 'HN01',
          an: 'AN01',
          name: 'enc_name',
          cid: 'enc_cid',
          cidHash: null,
          age: 28,
          gravida: 1,
          gaWeeks: 39,
          ancCount: 6,
          admitDate: now,
          weightKg: 68,
          prePregnancyWeightKg: 0,
          laborStatus: 'ACTIVE',
          syncedAt: now,
        },
      ]);
      const rows = await db.query<{ weight_diff_kg: number | null }>(
        `SELECT weight_diff_kg FROM cached_patients WHERE an = 'AN01'`,
      );
      expect(rows[0].weight_diff_kg).toBeNull();
    } finally {
      await db.close();
    }
  });
});

// ---------------------------------------------------------------------------
// P0-8: ANC Lab classifier, Rh-negative presentation, Khon Kaen thalassemia
// ---------------------------------------------------------------------------

describe('P0-8: ANC Lab parsing, Rh-negative presentation, and Khon Kaen thalassemia', () => {
  it.each([
    ['VDRL', 'Reactive 1:8', 'positive'],
    ['VDRL', 'Reactive (1:16)', 'positive'],
    ['HIV-Ab', 'Reactive (S/CO 12.5)', 'positive'],
    ['HBs Ag', 'Positive (S/CO 45.2)', 'positive'],
    ['VDRL', 'Positive 1:4', 'positive'],
    ['VDRL', '+2', 'positive'],
    ['VDRL', '+3', 'positive'],
    ['VDRL', 'Weakly Reactive', 'abnormal'],
    ['VDRL', 'WR', 'abnormal'],
    ['HIV-Ab', 'Negative (0.12)', 'negative'],
  ] as const)('classifies %s result %j as %s', (testName, result, expected) => {
    const c = classifyAncLab({
      source: 'lab_order',
      ancLabName: null,
      labItemsName: testName,
      result,
    });
    expect(c.interpretation).toBe(expected);
  });

  it.each([
    ['Rh-', 'negative'],
    ['Rh(-)', 'negative'],
    ['Rh(D) Negative', 'negative'],
    ['Rh(D)-', 'negative'],
    ['D negative', 'negative'],
    ['ลบ', 'negative'],
    ['Rh ลบ', 'negative'],
    ['Rh+', 'positive'],
    ['Rh(+)', 'positive'],
    ['Rh(D) Positive', 'positive'],
    ['Rh(D)+', 'positive'],
    ['บวก', 'positive'],
    ['Rh บวก', 'positive'],
  ] as const)('classifies lab_order Rh %j as %s', (result, expected) => {
    const c = classifyAncLab({
      source: 'lab_order',
      ancLabName: null,
      labItemsName: 'Rh Typing',
      result,
    });
    expect(c.canonicalTest).toBe('RH');
    expect(c.interpretation).toBe(expected);
  });

  it.each([
    ['A Rh Negative', 'A-'],
    ['O Rh(D) Positive', 'O+'],
    ['B Rh(-)', 'B-'],
    ['AB Rh ลบ', 'AB-'],
  ] as const)('normalizes BLOOD_GROUP %j to %s', (raw, expected) => {
    const c = classifyAncLab({
      source: 'lab_order',
      ancLabName: null,
      labItemsName: 'ABO Grouping',
      result: raw,
    });
    expect(c.canonicalTest).toBe('BLOOD_GROUP');
    expect(c.normalizedValue).toBe(expected);
  });

  it('flags Rh-negative BLOOD_GROUP (O-, A-) as abnormal in presentLabResult while keeping O+ neutral', () => {
    const base: JourneyLabResult = {
      id: 'bg1',
      hospitalId: 'h1',
      hospitalName: 'รพ.หนึ่ง',
      hcode: '11001',
      source: 'lab_order',
      resultDate: '2026-03-01',
      gaWeeks: 12,
      canonicalTest: 'BLOOD_GROUP',
      classificationNote: null,
      ancLabName: 'ABO',
      labItemsName: 'ABO Grouping',
      labItemsCode: '1',
      rawResult: 'O Rh-',
      rawResultUnreadable: false,
      numericValue: null,
      normalizedValue: 'O-',
      interpretation: null,
      unit: null,
      normalReference: null,
      abnormalFlag: null,
      ancResultNormalRaw: null,
      concealed: false,
      contextUnreadable: false,
      syncedAt: '2026-03-02T00:00:00.000Z',
    };
    expect(presentLabResult(base).tone).toBe('abnormal');
    expect(presentLabResult({ ...base, rawResult: 'O+', normalizedValue: 'O+' }).tone).toBe(
      'neutral',
    );
  });

  it('requires BOTH MCV and DCIP/HbE (non-PENDING) before suppressing Khon Kaen thalassemia overdue check', () => {
    const base = {
      gaWeeks: 20,
      anatomyScanDate: null,
      ogttResult: null,
      gbsResult: null,
      tdapGiven: false,
      mcvFl: null as number | null,
      dcipResult: null as string | null,
      hbEResult: null as string | null,
      thalassemiaTestsDone: [],
      lastGlucoseTestWeek: null,
    };
    // MCV alone without DCIP/HbE must still flag thalassemia overdue (misses HbE carriers!)
    expect(overdueInvestigations({ ...base, mcvFl: 82 }).map((r) => r.key)).toContain(
      'thalassemia',
    );
    // MCV + PENDING DCIP must still flag
    expect(
      overdueInvestigations({ ...base, mcvFl: 82, dcipResult: 'PENDING' }).map((r) => r.key),
    ).toContain('thalassemia');
    // DCIP alone without MCV must still flag
    expect(overdueInvestigations({ ...base, dcipResult: 'NEG' }).map((r) => r.key)).toContain(
      'thalassemia',
    );
    // Both MCV and DCIP (or HbE) present -> complete!
    expect(
      overdueInvestigations({ ...base, mcvFl: 82, dcipResult: 'NEG' }).map((r) => r.key),
    ).not.toContain('thalassemia');
    expect(
      overdueInvestigations({ ...base, mcvFl: 82, hbEResult: 'NORMAL' }).map((r) => r.key),
    ).not.toContain('thalassemia');
  });
});

// ---------------------------------------------------------------------------
// P0-9: Stillbirth-only deliveries must NOT inflate delivered.normal KPI
// ---------------------------------------------------------------------------

describe('P0-9: Stillbirth deliveries excluded from delivered.normal KPI', () => {
  let db: DatabaseAdapter;
  const origEncKey = process.env.ENCRYPTION_KEY;

  beforeEach(async () => {
    process.env.ENCRYPTION_KEY = 'a'.repeat(64);
    db = await createTestDb();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO hospitals (id, hcode, name, level, is_active, connection_status, created_at, updated_at)
       VALUES ('h-sb', '10670', 'รพ.ขอนแก่น', 'A_S', TRUE, 'ONLINE', ?, ?)`,
      [now, now],
    );
    await db.execute(
      `INSERT INTO maternal_journeys (id, hospital_id, current_hospital_id, hn, name, cid, cid_hash, age, gravida, para, care_stage, anc_risk_level, anc_visit_count, registered_at, stage_changed_at, synced_at, created_at, updated_at)
       VALUES ('j-sb', 'h-sb', 'h-sb', 'HN-SB', 'enc', 'enc_cid', 'hash-sb', 29, 1, 0, 'LABOR', 'LOW', 4, ?, ?, ?, ?, ?)`,
      [now, now, now, now, now],
    );
    await db.execute(
      `INSERT INTO cached_patients (id, hospital_id, hn, an, name, cid, cid_hash, age, gravida, ga_weeks, anc_count, admit_date, labor_status, journey_id, synced_at, created_at, updated_at)
       VALUES ('p-sb', 'h-sb', 'HN-SB', 'AN-SB', 'enc', 'enc_cid', 'hash-sb', 29, 1, 38, 4, ?, 'ACTIVE', 'j-sb', ?, ?, ?)`,
      [now, now, now, now],
    );
  });

  afterEach(async () => {
    if (origEncKey === undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY = origEncKey;
    await db.close();
  });

  it('stamps closed_reason on stillbirth-only delivery and counts total: 1, normal: 0 in getStageKPIs', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const syncRes = await syncNewbornsFromPregnancyRows(db, 'h-sb', [
      {
        an: 'AN-SB',
        mother_hn: 'HN-SB',
        preg_number: 1,
        ga: 38,
        labor_date: today,
        child_count: 0,
        dead_child_count: 1,
      },
    ]);
    expect(syncRes.upserted).toBe(0);
    expect(syncRes.journeys).toBe(1);

    const kpis = await getStageKPIs(db);
    expect(kpis.delivered.total).toBe(1);
    expect(kpis.delivered.normal).toBe(0);
  });
});
