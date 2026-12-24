// สรุปเวร: this shift against the last one, and admissions hour by hour.
// Every number is a /api/dashboard trends aggregate.
'use client';

import type { DashboardTrends } from '@/types/api';
import { SectionCard } from '@/components/shared/SectionCard';
import { KpiGrid } from '@/components/shared/KpiGrid';
import { KpiTile } from '@/components/shared/KpiTile';
import { HintButton } from '@/components/shared/HintButton';
import { BarStrip } from '@/components/dashboard/shared';
import { laborAdmissionsHint } from './province/metric-hints';

const fmt = (n: number) => n.toLocaleString('en-US');

export function ShiftSummary({ trends }: { trends: DashboardTrends }) {
  const { currentShift, previousShift } = trends;
  const hint = laborAdmissionsHint(trends.admissionsToday, trends.admissions7dAvg);
  const rows = [
    { key: 'admissions', label: 'รับเข้า', now: currentShift.admissions, prev: previousShift.admissions },
    { key: 'delivered', label: 'คลอด', now: currentShift.delivered, prev: previousShift.delivered },
    { key: 'referred', label: 'ส่งต่อ', now: currentShift.referred, prev: previousShift.referred },
  ] as const;

  return (
    <SectionCard
      title="สรุปเวร"
      description={previousShift.label ? `เปรียบเทียบกับ ${previousShift.label}` : undefined}
      actions={
        <span
          className="text-label text-ink-muted"
          title={`เวรปัจจุบันเริ่ม ${new Date(currentShift.windowStart).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}`}
        >
          {currentShift.label || '—'}
        </span>
      }
    >
      <KpiGrid flat className="mb-0 grid-cols-3 border-b">
        {rows.map((r) => (
          <KpiTile
            key={r.key}
            testId={`shift-${r.key}`}
            label={r.label}
            count={r.now}
            sub={`เวรก่อน ${fmt(r.prev)}`}
          />
        ))}
      </KpiGrid>
      <div data-testid="admissions-24h" className="pt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-label text-ink">รับเข้ารายชั่วโมง 24 ชม.ล่าสุด</h3>
          <HintButton label="รับเข้ารายชั่วโมง" title={hint.title} body={hint.body} className="text-ink-muted" />
        </div>
        <BarStrip
          values={trends.admissions24h}
          width={480}
          height={44}
          color="var(--brand)"
          fluid
          label="จำนวนรับเข้ารายชั่วโมง 24 ชั่วโมงล่าสุด"
        />
        <p className="mt-2 text-label font-normal text-ink-muted">
          {`วันนี้ ${fmt(trends.admissionsToday)} ราย เฉลี่ย 7 วัน ${trends.admissions7dAvg.toFixed(1)} ราย/วัน`}
        </p>
      </div>
    </SectionCard>
  );
}
