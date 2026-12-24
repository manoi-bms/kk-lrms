'use client';

import { useRouter } from 'next/navigation';
import type { DashboardHospital } from '@/types/api';
import { ConnectionStatus } from '@/components/shared/ConnectionStatus';

interface ActiveHospitalCardProps {
  hospital: DashboardHospital;
}

function getAccentGradient(counts: DashboardHospital['counts']): string {
  if (counts.high > 0) return 'bg-danger';
  if (counts.medium > 0) return 'bg-warn';
  if (counts.low > 0) return 'bg-ok';
  return 'bg-border';
}

interface RiskDot {
  key: string;
  count: number;
  label: string;
  dotClass: string;
}

function getRiskDots(counts: DashboardHospital['counts']): RiskDot[] {
  const dots: RiskDot[] = [];
  if (counts.high > 0) {
    dots.push({ key: 'high', count: counts.high, label: 'สูง', dotClass: 'bg-danger' });
  }
  if (counts.medium > 0) {
    dots.push({ key: 'medium', count: counts.medium, label: 'ปานกลาง', dotClass: 'bg-warn' });
  }
  if (counts.low > 0) {
    dots.push({ key: 'low', count: counts.low, label: 'ต่ำ', dotClass: 'bg-ok' });
  }
  return dots;
}

export function ActiveHospitalCard({ hospital }: ActiveHospitalCardProps) {
  const router = useRouter();
  const accentGradient = getAccentGradient(hospital.counts);
  const dots = getRiskDots(hospital.counts);

  return (
    <button
      type="button"
      onClick={() => router.push(`/hospitals/${hospital.hcode}`)}
      className="w-full cursor-pointer overflow-hidden rounded-2xl bg-white text-left shadow-[0_1px_3px_rgba(0,0,0,0.04),0_4px_12px_rgba(0,0,0,0.03)] transition-all hover:-translate-y-0.5 hover:shadow-[0_2px_8px_rgba(0,0,0,0.06),0_8px_24px_rgba(0,0,0,0.05)]"
    >
      {/* Top accent bar */}
      <div className={`h-0.5 ${accentGradient}`} />

      <div className="p-5">
        {/* Top row: name + level badge + patient count */}
        <div className="flex items-start justify-between">
          <div>
            <div className="font-semibold text-ink">{hospital.name}</div>
            <span className="mt-1 inline-block rounded bg-surface-muted px-2 py-0.5 tabular-nums text-body text-ink-muted">
              {hospital.level}
            </span>
          </div>
          <div className="tabular-nums text-page font-bold text-ink">{hospital.counts.total}</div>
        </div>

        {/* Risk dots row */}
        {dots.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {dots.map((dot) => (
              <span
                key={dot.key}
                className="inline-flex items-center gap-1.5 text-body text-ink-muted"
              >
                <span
                  className={`inline-block h-2 w-2 rounded-full ${dot.dotClass}`}
                  aria-hidden="true"
                />
                {dot.count} {dot.label}
              </span>
            ))}
          </div>
        )}

        {/* Bottom row: connection status + last sync */}
        <div className="mt-3 border-t border-border pt-2">
          <ConnectionStatus
            status={hospital.connectionStatus}
            lastSyncAt={hospital.lastSyncAt}
            className="text-body"
          />
        </div>
      </div>
    </button>
  );
}
