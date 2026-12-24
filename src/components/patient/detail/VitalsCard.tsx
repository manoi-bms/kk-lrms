// The latest of each vital sign, one per row: what it is, the reading, which way
// it has been going. Only a reading that is off is coloured.
'use client';
import { SectionCard } from '@/components/shared/SectionCard';
import { formatRelativeTime, cn } from '@/lib/utils';
import { vitalReadings, type VitalReading, type VitalStatus } from '@/services/patient-findings';
import type { VitalSignEntry } from '@/types/api';

const STATUS: Record<VitalStatus, { label: string; text: string; word: string; dot: string }> = {
  normal: { label: 'ปกติ', text: 'text-ink', word: 'text-ink-muted', dot: 'fill-brand' },
  warning: {
    label: 'เฝ้าระวัง',
    text: 'text-warn-text',
    word: 'text-warn-text',
    dot: 'fill-warn',
  },
  critical: {
    label: 'ผิดปกติ',
    text: 'text-danger-text',
    word: 'text-danger-text',
    dot: 'fill-danger',
  },
};

const W = 112;
const H = 32;
const PAD = 5;

/** Direction of travel against the normal band; the numbers are in the name. */
function Sparkline({ reading: r }: { reading: VitalReading }) {
  const { history: v, limits } = r;
  if (v.length < 2) return null;
  const low = Math.min(...v, limits.normalMin);
  const high = Math.max(...v, limits.normalMax);
  const y = (n: number) => H - PAD - ((n - low) / (high - low || 1)) * (H - PAD * 2);
  const x = (i: number) => PAD + (i / (v.length - 1)) * (W - PAD * 2);
  return (
    <svg
      role="img"
      aria-label={`แนวโน้ม${r.label} ${v.join(', ')}`}
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className="shrink-0"
    >
      <rect
        x={0}
        width={W}
        y={y(limits.normalMax)}
        height={y(limits.normalMin) - y(limits.normalMax)}
        className="fill-surface-muted"
      />
      <polyline
        points={v.map((n, i) => `${x(i)},${y(n)}`).join(' ')}
        className="fill-none stroke-brand"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={x(v.length - 1)}
        cy={y(v[v.length - 1])}
        r={4}
        strokeWidth={2}
        className={cn('stroke-surface-card', STATUS[r.status ?? 'normal'].dot)}
      />
    </svg>
  );
}

function VitalRow({ reading: r, showTime }: { reading: VitalReading; showTime: boolean }) {
  const status = STATUS[r.status ?? 'normal'];
  return (
    <li
      data-vital-tile
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 py-3 @min-[30rem]:grid-cols-[minmax(0,1fr)_10rem_auto]"
    >
      <div className="min-w-0">
        <div className="text-body font-medium text-ink">{r.label}</div>
        <div className="text-caption text-ink-muted">{r.range}</div>
        {showTime && (
          <div className="text-caption text-ink-muted">
            วัดเมื่อ {formatRelativeTime(r.measuredAt)}
          </div>
        )}
      </div>
      <div className="text-right @min-[30rem]:text-left">
        <div className="whitespace-nowrap">
          <span className={cn('text-title font-semibold tabular-nums', status.text)}>
            {r.value}
          </span>{' '}
          <span className="text-caption text-ink-muted">{r.unit}</span>
        </div>
        <div className={cn('text-caption', status.word)}>{status.label}</div>
      </div>
      <div className="hidden w-28 @min-[30rem]:block">
        <Sparkline reading={r} />
      </div>
    </li>
  );
}

export function VitalsCard({
  vitals,
  laborStatus,
}: {
  vitals: readonly VitalSignEntry[];
  laborStatus: string;
}) {
  const readings = vitalReadings(vitals);
  const taken = readings.filter((r) => r.value !== null);
  // Blood loss after the birth is not a gap while the birth is still to come.
  const missing = readings.filter(
    (r) => r.value === null && !(r.key === 'pph' && laborStatus === 'ACTIVE'),
  );
  const critical = taken.filter((r) => r.status === 'critical').length;
  const together = new Set(taken.map((r) => r.measuredAt)).size === 1;

  return (
    <SectionCard
      title="สัญญาณชีพล่าสุด"
      description={together ? `วัดเมื่อ ${formatRelativeTime(taken[0].measuredAt)}` : undefined}
      actions={
        critical > 0 && (
          <span className="text-label font-semibold text-danger-text">ผิดปกติ {critical} รายการ</span>
        )
      }
    >
      {taken.length === 0 ? (
        <p className="text-body text-ink-muted">ยังไม่มีบันทึกสัญญาณชีพ</p>
      ) : (
        <div className="@container">
          <ul className="divide-y divide-border">
            {taken.map((r) => (
              <VitalRow key={r.key} reading={r} showTime={!together} />
            ))}
          </ul>
          {missing.length > 0 && (
            <p
              data-vital-tile
              className="flex flex-wrap gap-x-4 border-t border-border pt-3 text-label text-ink-muted"
            >
              <span>ไม่มีข้อมูล</span>
              {missing.map((r) => (
                <span key={r.key}>{r.label}</span>
              ))}
            </p>
          )}
        </div>
      )}
    </SectionCard>
  );
}
