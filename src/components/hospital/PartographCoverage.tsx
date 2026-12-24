// How many recent admissions have a partograph, and (folded away) who has not,
// so the provincial team can follow up case by case.
'use client';
import { ChevronRight } from 'lucide-react';
import { SectionCard } from '@/components/shared/SectionCard';
import { SplitBar, SplitLegend, type SplitPart } from '@/components/shared/SplitBar';
import { classifyPartographCoverage, PARTOGRAPH_QUALITY } from '@/config/hospital-network';
import { LABOUR_STATUS_LABEL_TH } from '@/config/obstetric-display';
import { maskName } from '@/lib/pii-mask';
import { cn, formatThaiDate } from '@/lib/utils';
import type { PartographAudit } from '@/types/hospital-console';

const TONE = {
  ok: 'text-ok-text',
  warn: 'text-warn-text',
  critical: 'text-danger-text',
  none: 'text-ink-muted',
} as const;

export function PartographCoverage({ audit }: { audit: PartographAudit | null | undefined }) {
  if (!audit || audit.laborRecent === 0) return null;
  const { laborRecent, withPartograph, windowDays } = audit;
  const coverage = classifyPartographCoverage(laborRecent, withPartograph);
  const parts: SplitPart[] = [
    { key: 'charted', label: 'บันทึกแล้ว', count: withPartograph, swatch: 'bg-brand' },
    {
      key: 'uncharted',
      label: 'ยังไม่บันทึก',
      count: laborRecent - withPartograph,
      swatch: 'bg-ink-subtle',
    },
  ];
  const uncharted = audit.admissions.filter((a) => a.observationCount === 0);
  return (
    <SectionCard
      title={`การบันทึกพาร์โทกราฟ ${windowDays} วัน`}
      description="ผู้คลอดที่รับใหม่ในช่วงนี้ และมีบันทึกพาร์โทกราฟอย่างน้อย 1 จุด"
      actions={
        <span className={cn('text-title tabular-nums', TONE[coverage])}>
          {Math.round((withPartograph / laborRecent) * 100)}%
        </span>
      }
    >
      <SplitBar label="การบันทึกพาร์โทกราฟ" unit="ราย" parts={parts} />
      <SplitLegend label="สถานะการบันทึก" unit="ราย" parts={parts} className="mt-3" />
      {coverage !== 'ok' && (
        <p className="mt-2 text-label font-normal text-ink-muted">
          เกณฑ์ที่ต้องการคือ {PARTOGRAPH_QUALITY.warnBelowPct}% ขึ้นไป
        </p>
      )}
      {uncharted.length > 0 && (
        <details className="group mt-3">
          <summary className="inline-flex min-h-10 cursor-pointer items-center rounded-lg px-2 text-label text-brand outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand">
            <ChevronRight
              aria-hidden="true"
              className="mr-1 h-4 w-4 transition-transform group-open:rotate-90"
            />
            รายชื่อที่ยังไม่มีบันทึก
          </summary>
          <ul className="mt-1 divide-y divide-border border-t border-border">
            {uncharted.map((a) => (
              <li key={a.an} className="flex flex-wrap items-baseline gap-x-4 px-2 py-2 text-label">
                <span className="min-w-40 text-ink">{maskName(a.name)}</span>
                <span className="font-normal text-ink-muted tabular-nums">AN {a.an}</span>
                <span className="font-normal text-ink-muted">
                  รับเมื่อ {formatThaiDate(a.admitDate)}
                </span>
                <span className="font-normal text-ink-muted">
                  {LABOUR_STATUS_LABEL_TH[a.laborStatus] ?? a.laborStatus}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </SectionCard>
  );
}
