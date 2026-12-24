// Shared /api/dashboard fixtures for the dashboard tests (UI sub-project 2).
import type { MaternalWatch, WatchLevelCounts } from '@/services/maternal-watch';
import type { ScreeningOverview } from '@/services/pregnancy-screening';
import type { WatchOverview } from '@/services/watch-overview';
import { ConnectionStatus, HospitalLevel } from '@/types/domain';
import type { LatestReadings } from '@/services/vital-readings';
import type {
  DashboardContinuum,
  DashboardHospital,
  DashboardStageKPIs,
  DashboardSummary,
  DashboardTrends,
  HighRiskPatient,
} from '@/types/api';

export function makeHospital(over: Partial<DashboardHospital> = {}): DashboardHospital {
  return {
    hcode: '10670',
    name: 'รพ.ขอนแก่น',
    level: HospitalLevel.A_S,
    connectionStatus: ConnectionStatus.ONLINE,
    lastSyncAt: new Date().toISOString(),
    counts: { low: 1, medium: 1, high: 1, total: 3 },
    ancCounts: { total: 10, hr3: 1 },
    partographQuality: { laborRecent: 0, withPartograph: 0 },
    syncStatus: 'OK',
    syncBlockedReason: null,
    ...over,
  };
}

export function makeSummary(over: Partial<DashboardSummary> = {}): DashboardSummary {
  return { totalActive: 12, totalHigh: 3, totalMedium: 4, totalLow: 5, ...over };
}

export function makeTrends(over: Partial<DashboardTrends> = {}): DashboardTrends {
  const shift = (label: string, admissions: number, delivered: number, referred: number) => ({
    label,
    windowStart: '2026-10-11T01:00:00.000Z',
    windowEnd: '2026-10-11T08:00:00.000Z',
    admissions,
    delivered,
    referred,
  });
  return {
    admissions24h: Array.from({ length: 24 }, (_, i) => i % 3),
    admissionsToday: 6,
    admissions7dAvg: 4.2,
    newByRisk24h: { high: 1, medium: 2, low: 0, total: 3 },
    currentShift: shift('เวรเช้า 08:00-16:00', 5, 2, 1),
    previousShift: shift('เวรดึก 00:00-08:00', 3, 1, 0),
    ...over,
  };
}

export function makeContinuum(over: Partial<DashboardContinuum> = {}): DashboardContinuum {
  return {
    anc: { total: 1169, hr3: 106, dueSoon: 172 },
    referrals: { today: 2, last7d: 31 },
    ...over,
  };
}

export function makeStageKPIs(): DashboardStageKPIs {
  return {
    pregnancy: { total: 1169, low: 900, hr1: 100, hr2: 63, hr3: 106 },
    labor: {
      total: 10,
      low: 5,
      medium: 3,
      high: 2,
      admitted: 12,
      awaitingDelivery: 8,
      deliveredAdmitted: 4,
    },
    delivered: { total: 40, normal: 35, lowApgar: 3, lbw: 4 },
  };
}

export function makeHighRiskPatient(over: Partial<HighRiskPatient> = {}): HighRiskPatient {
  return {
    an: 'AN001',
    hn: 'HN001',
    name: 'สมศรี ใจดี',
    age: 28,
    gaWeeks: 38,
    cpdScore: 12,
    riskLevel: 'HIGH',
    hospital: 'รพ.ขอนแก่น',
    hcode: '10670',
    admitDate: new Date().toISOString(),
    deliveredAt: null,
    lastVitalAt: new Date().toISOString(),
    partographSeverity: null,
    partographAlertCount: null,
    maternalScreenLocalTier: null,
    maternalScreenEmergencyAcuity: null,
    maternalScreenIsComplete: null,
    maternalScreenAssessedAt: null,
    ...over,
  };
}

const levels = (over: Partial<WatchLevelCounts> = {}): WatchLevelCounts => ({
  danger: 0,
  warn: 0,
  risk_high: 0,
  risk: 0,
  unknown: 0,
  clear: 0,
  ...over,
});

export function makeWatch(over: Partial<MaternalWatch> = {}): MaternalWatch {
  const none = { level: 'unknown', label: '', reasons: [], missing: [], at: null } as const;
  return {
    shock: { ...none, reasons: [], missing: [], value: null, stale: false },
    pih: { ...none, reasons: [], missing: [] },
    pph: { ...none, reasons: [], missing: [] },
    meows: { ...none, reasons: [], missing: [] },
    ...over,
  };
}

/** Her newest readings, all taken at `at`; what is left out was not recorded. */
export function makeLatest(
  v: {
    sbp?: number | null;
    dbp?: number | null;
    maternalHr?: number | null;
    fetalHr?: string | null;
    cervixCm?: number | null;
  },
  at: string,
): LatestReadings {
  const timed = <T>(value: T | null | undefined) => (value == null ? null : { value, at });
  return {
    bp: v.sbp != null && v.dbp != null ? { value: { sbp: v.sbp, dbp: v.dbp }, at } : null,
    maternalHr: timed(v.maternalHr),
    fetalHr: timed(v.fetalHr),
    cervixCm: timed(v.cervixCm),
  };
}

export function makeWatchOverview(): WatchOverview {
  return {
    labor: {
      total: 19,
      danger: 1,
      alerting: 2,
      shock: levels({ danger: 1, unknown: 11, clear: 7 }),
      pih: levels({ warn: 1, risk: 4, unknown: 9, clear: 5 }),
      pph: levels({ risk_high: 1, risk: 2, unknown: 2, clear: 14 }),
      meows: levels({ unknown: 12, clear: 7 }),
    },
    anc: {
      total: 1267,
      pih: levels({ danger: 2, warn: 35, risk: 126, unknown: 191, clear: 913 }),
      pph: levels({ risk_high: 4, risk: 96, unknown: 105, clear: 1062 }),
    },
  };
}

export function makeScreeningOverview(): ScreeningOverview {
  return {
    total: 1267,
    glucose: {
      diabetes: 118,
      needs_ogtt: 21,
      needs_review: 9,
      needs_test: 610,
      unknown: 20,
      not_due: 400,
      clear: 89,
    },
    down: {
      abnormal: 1,
      high_risk: 1,
      unclear: 1,
      pending: 2,
      no_result: 1150,
      not_due: 100,
      low_risk: 10,
      normal: 2,
    },
  };
}
