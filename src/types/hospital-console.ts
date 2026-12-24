// Response shapes of the three feeds behind /hospitals/[hcode].
import type { MaternalWatch } from '@/services/maternal-watch';

export interface ConsoleLaborPatient {
  id: string;
  hn: string;
  an: string;
  name: string;
  age: number;
  gravida: number | null;
  ga_weeks: number | null;
  anc_count: number | null;
  admit_date: string;
  labor_status: string;
  cpd_score: number | null;
  cpd_risk_level: string | null;
  latest_vitals?: {
    maternal_hr: number | null;
    fetal_hr: string | null;
    sbp: number | null;
    dbp: number | null;
  } | null;
  latest_cervix_cm?: number | null;
  /** NULL until the first partograph observation syncs (then 0+). */
  partograph_alert_count?: number | null;
  watch?: MaternalWatch;
}

export interface PartographAudit {
  windowDays: number;
  laborRecent: number;
  withPartograph: number;
  admissions: Array<{
    an: string;
    name: string;
    admitDate: string;
    laborStatus: string;
    observationCount: number;
    lastObservedAt: string | null;
  }>;
}

/** /api/hospitals/[hcode]/patients */
export interface ConsoleLaborResponse {
  hospital?: {
    name: string;
    level: string;
    connectionStatus: string;
    lastSyncAt: string | null;
  };
  patients: ConsoleLaborPatient[];
  /** True COUNT(*) over the ward census; the rows are a paged subset. */
  pagination?: { total: number };
  partographAudit?: PartographAudit | null;
}

export type IncomingTrigger = 'GA' | 'FW' | 'RISK';

export interface IncomingPregnancy {
  id: string;
  hn: string;
  name: string;
  age: number;
  gravida: number;
  para: number;
  gaWeeks: number | null;
  efwG: number | null;
  edc: string | null;
  ancRiskLevel: string;
  ancVisitCount: number;
  fromHcode: string;
  fromHospitalName: string;
  daysToEdc: number | null;
  triggers: IncomingTrigger[];
}

/** /api/hospitals/[hcode]/incoming-pregnancies */
export interface IncomingPregnanciesResponse {
  hubHcode: string;
  minGaWeeks: number;
  count: number;
  byTrigger: { ga: number; fw: number; risk: number };
  items: IncomingPregnancy[];
}
