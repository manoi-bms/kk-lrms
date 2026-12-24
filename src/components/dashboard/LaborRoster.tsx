// The labour roster: one row per woman, highest CPD score first. Used on `/`
// and in the hospital dialog. The kiosk keeps its own table
// (KioskLaborTable).
//
// It shows only what hospitals actually record. A partograph or screening
// signal appears when there is one; a missing partograph is never drawn as OK.
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { HighRiskPatient } from '@/types/api';
import { RiskLevel } from '@/types/domain';
import { RISK_LEVELS } from '@/config/risk-levels';
import { EmptyState } from '@/components/shared/EmptyState';
import { FlagChip } from '@/components/shared/FlagChip';
import { RiskChip } from '@/components/shared/RiskChip';
import { MaternalScreenCell } from '@/components/dashboard/MaternalScreenCell';
import { formatDurationTh } from '@/lib/relative-time';
import { maskName } from '@/lib/pii-mask';
import { buildPatientId, cn } from '@/lib/utils';

export interface LaborRosterCounts {
  total: number;
  high: number;
  medium: number;
  low: number;
}

export interface LaborRosterProps {
  patients: HighRiskPatient[];
  /** Server aggregates; the patients array can be capped, so it is never counted. */
  counts: LaborRosterCounts;
  isLoading?: boolean;
  /** Rows shown before "ดูทั้งหมด". */
  initialRows?: number;
}

type Filter = 'ALL' | RiskLevel;

const FILTERS: ReadonlyArray<{ key: Filter; label: string; count: keyof LaborRosterCounts }> = [
  { key: 'ALL', label: 'ทั้งหมด', count: 'total' },
  { key: RiskLevel.HIGH, label: RISK_LEVELS[RiskLevel.HIGH].labelTh, count: 'high' },
  { key: RiskLevel.MEDIUM, label: RISK_LEVELS[RiskLevel.MEDIUM].labelTh, count: 'medium' },
  { key: RiskLevel.LOW, label: RISK_LEVELS[RiskLevel.LOW].labelTh, count: 'low' },
];

const fmt = (n: number) => n.toLocaleString('en-US');

const SQUARE = 'h-16 w-16 shrink-0 flex-col gap-0 rounded-xl p-0 text-center';

function ScoreSquare({ patient }: { patient: HighRiskPatient }) {
  const level = Object.hasOwn(RISK_LEVELS, patient.riskLevel) ? (patient.riskLevel as RiskLevel) : null;
  if (!level) {
    return (
      <span className={cn('flex items-center justify-center bg-surface-muted text-caption text-ink-muted', SQUARE)}>
        ยังไม่มีคะแนน
      </span>
    );
  }
  return (
    <RiskChip level={level} score={patient.cpdScore} data-risk={level} className={SQUARE}>
      <span className="text-title leading-tight">{patient.cpdScore}</span>
      <span className="text-caption font-medium">{RISK_LEVELS[level].shortLabelTh}</span>
    </RiskChip>
  );
}

function Signals({ patient }: { patient: HighRiskPatient }) {
  const severity = patient.partographSeverity;
  const partograph = severity === 'WARN' || severity === 'ALERT' || severity === 'CRITICAL';
  const screened = Boolean(patient.maternalScreenLocalTier || patient.maternalScreenEmergencyAcuity);
  if (!partograph && !screened) return null;
  const alerts = patient.partographAlertCount ?? 0;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      {partograph && (
        <FlagChip tone={severity === 'WARN' ? 'warn' : 'danger'}>
          พาร์โทกราฟเตือน{alerts > 0 ? ` ${alerts} ข้อ` : ''}
        </FlagChip>
      )}
      {screened && (
        <MaternalScreenCell
          tier={patient.maternalScreenLocalTier ?? null}
          acuity={patient.maternalScreenEmergencyAcuity ?? null}
          isComplete={patient.maternalScreenIsComplete ?? null}
          assessedAt={patient.maternalScreenAssessedAt ?? null}
        />
      )}
    </div>
  );
}

function RosterRow({ patient }: { patient: HighRiskPatient }) {
  const stay = formatDurationTh(patient.admitDate);
  return (
    <li data-testid="patient-row" className="border-b border-border last:border-b-0">
      <Link
        href={`/patients/${buildPatientId(patient.hcode, patient.an)}`}
        className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 px-5 py-3 outline-none transition-colors hover:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand @min-[680px]:grid-cols-[auto_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.1fr)]"
      >
        <ScoreSquare patient={patient} />
        <div className="min-w-0">
          <div className="truncate text-body-lg font-semibold text-ink">
            {patient.name ? maskName(patient.name) : 'ไม่ระบุชื่อ'}
          </div>
          <div className="flex flex-wrap gap-x-3 text-label font-normal text-ink-muted">
            {patient.age != null && <span>อายุ {patient.age} ปี</span>}
            {patient.gaWeeks != null && <span>ครรภ์ {patient.gaWeeks} สัปดาห์</span>}
            <span className="tabular-nums">AN {patient.an}</span>
          </div>
          <Signals patient={patient} />
        </div>
        <div className="col-start-2 flex flex-wrap gap-x-3 text-label @min-[680px]:col-start-auto @min-[680px]:block">
          {/* Neutral on purpose: "delivered" is not "safe", so it never borrows a risk colour. */}
          <div className="text-ink">{patient.deliveredAt ? 'คลอดแล้ว' : 'รอคลอด'}</div>
          {stay && <div className="font-normal text-ink-muted">รับไว้ {stay}</div>}
        </div>
        <div className="col-start-2 min-w-0 text-label font-normal text-ink-muted @min-[680px]:col-start-auto">
          {patient.hospital}
        </div>
      </Link>
    </li>
  );
}

function SkeletonRows() {
  return (
    <ul aria-hidden="true" className="-mx-5 border-t border-border">
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={i} className="flex items-center gap-4 border-b border-border px-5 py-3 last:border-b-0">
          <span className="h-16 w-16 shrink-0 animate-pulse rounded-xl bg-surface-muted" />
          <span className="h-5 w-2/5 animate-pulse rounded bg-surface-muted" />
        </li>
      ))}
    </ul>
  );
}

function RosterEmpty({ filter, count }: { filter: Filter; count: number }) {
  // The count says there are women here but the list has none of them: say
  // that, never "nobody".
  if (count > 0) {
    return (
      <EmptyState
        title={`มี ${fmt(count)} ราย แต่ยังแสดงรายชื่อไม่ได้`}
        description="รอสักครู่แล้วโหลดหน้านี้ใหม่ หรือเปิดหน้าโรงพยาบาลเพื่อดูรายชื่อ"
      />
    );
  }
  const title =
    filter === 'ALL'
      ? 'ไม่มีผู้คลอดในห้องคลอดขณะนี้'
      : `ไม่มีผู้คลอดกลุ่ม${RISK_LEVELS[filter].labelTh}ขณะนี้`;
  return <EmptyState illustration="calm" title={title} />;
}

export function LaborRoster({ patients, counts, isLoading = false, initialRows = 10 }: LaborRosterProps) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [expanded, setExpanded] = useState(false);

  const listed = useMemo(() => {
    const sorted = [...patients].sort((a, b) => b.cpdScore - a.cpdScore);
    return filter === 'ALL' ? sorted : sorted.filter((p) => p.riskLevel === filter);
  }, [patients, filter]);

  if (isLoading) return <SkeletonRows />;

  const filterCount = counts[FILTERS.find((f) => f.key === filter)!.count];
  const rows = expanded ? listed : listed.slice(0, initialRows);

  return (
    <div className="@container -mx-5">
      {counts.total > 0 && (
        <div role="group" aria-label="กรองตามความเสี่ยง" className="flex flex-wrap gap-2 px-5 pb-3">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-label transition-colors',
                filter === f.key ? 'bg-brand text-white' : 'bg-surface-muted text-ink-muted hover:text-ink',
              )}
            >
              {f.label} <span className="tabular-nums">{fmt(counts[f.count])}</span>
            </button>
          ))}
        </div>
      )}
      {listed.length === 0 ? (
        <RosterEmpty filter={filter} count={filterCount} />
      ) : (
        <>
          <ul className="border-t border-border">
            {rows.map((p) => (
              <RosterRow key={buildPatientId(p.hcode, p.an)} patient={p} />
            ))}
          </ul>
          {rows.length < listed.length ? (
            <div className="border-t border-border px-5 pt-3">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="rounded-lg px-3 py-1.5 text-label text-brand hover:bg-brand-soft"
              >
                ดูทั้งหมด {fmt(listed.length)} ราย
              </button>
            </div>
          ) : (
            listed.length < filterCount && (
              <p className="border-t border-border px-5 pt-3 text-label font-normal text-ink-muted">
                แสดง {fmt(listed.length)} จาก {fmt(filterCount)} ราย
              </p>
            )
          )}
        </>
      )}
    </div>
  );
}
