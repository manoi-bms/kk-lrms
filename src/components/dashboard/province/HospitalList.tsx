// Hospitals beside the province map: the ones with women at risk first, each
// row a link to that hospital's page.
'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import type { DashboardHospital } from '@/types/api';
import { RiskLevel } from '@/types/domain';
import { compareByLaborSeverity } from '@/config/hospital-network';
import { classifyHospitalLink, hospitalLinkText } from '@/config/hospital-status';
import { RiskChip } from '@/components/shared/RiskChip';
import { describeSyncAge, hasRecentData } from '@/lib/sync-age';
import { cn } from '@/lib/utils';

export interface HospitalListProps {
  hospitals: DashboardHospital[];
  /** The hospital picked on the map. */
  selected?: string | null;
  /** Show only the first rows, with a link to the full list. */
  limit?: number;
}

function HospitalRow({ hospital, selected }: { hospital: DashboardHospital; selected: boolean }) {
  const link = classifyHospitalLink(hospital.connectionStatus, hospital.syncStatus);
  const sync = describeSyncAge(hospital.lastSyncAt, hospital.syncStatus);
  // Only a hospital that is cut off needs its connection named; the rest just
  // say how old their data is.
  const cutOff = link === 'offline' || link === 'blocked';
  const { counts } = hospital;
  return (
    <li className="border-b border-border last:border-b-0">
      <Link
        href={`/hospitals/${hospital.hcode}`}
        data-testid="hospital-row"
        className={cn(
          'flex items-center justify-between gap-3 px-5 py-2.5 outline-none transition-colors hover:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand',
          selected && 'bg-brand-soft',
        )}
      >
        <span className="min-w-0">
          <span className="block text-body text-ink">{hospital.name}</span>
          <span
            title={cutOff ? hospitalLinkText(link, hospital.syncBlockedReason).detail : undefined}
            className={cn('block text-caption', cutOff ? 'text-danger-text' : 'text-ink-muted')}
          >
            {cutOff && `${hospitalLinkText(link).label} `}
            {sync.clock ? `ข้อมูลเมื่อ ${sync.relative}` : sync.relative}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-label tabular-nums">
          {counts.high > 0 && (
            <RiskChip level={RiskLevel.HIGH} size="sm">
              เสี่ยงสูง {counts.high}
            </RiskChip>
          )}
          <span className={counts.total > 0 ? 'text-ink' : 'font-normal text-ink-muted'}>
            {counts.total > 0
              ? `${counts.total} ราย`
              : hasRecentData(hospital.lastSyncAt)
                ? 'ไม่มีผู้คลอด'
                : 'ไม่ทราบจำนวน'}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function HospitalList({ hospitals, selected = null, limit }: HospitalListProps) {
  const sorted = useMemo(
    () => [...hospitals].sort((a, b) => compareByLaborSeverity(b, a)),
    [hospitals],
  );
  const rows = limit ? sorted.slice(0, limit) : sorted;
  if (sorted.length === 0) {
    return <p className="px-5 py-6 text-center text-label text-ink-muted">ยังไม่มีโรงพยาบาลในระบบ</p>;
  }
  return (
    <>
      <ul>
        {rows.map((h) => (
          <HospitalRow key={h.hcode} hospital={h} selected={h.hcode === selected} />
        ))}
      </ul>
      {rows.length < sorted.length && (
        <Link
          href="/hospitals"
          className="block border-t border-border px-5 py-3 text-label text-brand hover:bg-brand-soft"
        >
          ดูโรงพยาบาลทั้งหมด {sorted.length} แห่ง
        </Link>
      )}
    </>
  );
}
