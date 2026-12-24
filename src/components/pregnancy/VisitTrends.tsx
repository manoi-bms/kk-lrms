// Her readings over the visits of this pregnancy, on the same charts as the
// vital signs of an admission. Hb is charted with the lab results it comes from.
'use client';
import { TrendCharts, chartsWithData, type TrendChart } from '@/components/charts/TrendCharts';
import { SectionCard } from '@/components/shared/SectionCard';
import { formatThaiDate } from '@/lib/utils';
import { BP_DIA_HIGH, BP_SYS_HIGH, FHR_HIGH, FHR_LOW } from '@/services/anc-clinical';
import type { AncVisitEntry } from '@/types/api';

/** One reading is not a trend; it is in the table below. */
const MIN_READINGS = 2;

const CHARTS: TrendChart<AncVisitEntry>[] = [
  {
    title: 'ความดันโลหิต',
    unit: 'mmHg',
    series: [
      { key: 'sys', label: 'ตัวบน', read: (v) => v.bpSystolic },
      { key: 'dia', label: 'ตัวล่าง', read: (v) => v.bpDiastolic },
    ],
    marks: [BP_SYS_HIGH, BP_DIA_HIGH],
  },
  {
    title: 'น้ำหนัก',
    unit: 'กก.',
    series: [{ key: 'weight', label: 'น้ำหนัก', read: (v) => v.weightKg }],
    marks: [],
  },
  {
    title: 'หัวใจทารก',
    unit: 'ครั้ง/นาที',
    series: [{ key: 'fhr', label: 'ทารก', read: (v) => v.fetalHr }],
    marks: [FHR_LOW, FHR_HIGH],
  },
  {
    title: 'ยอดมดลูก',
    unit: 'ซม.',
    series: [{ key: 'fh', label: 'ยอดมดลูก', read: (v) => v.fundalHeightCm }],
    marks: [],
  },
];

/** Nothing at all until something was measured twice. */
export function VisitTrends({ visits }: { visits: readonly AncVisitEntry[] }) {
  const charts = chartsWithData(CHARTS, visits, MIN_READINGS);
  if (charts.length === 0) return null;
  return (
    <SectionCard title="แนวโน้มจากการฝากครรภ์">
      <TrendCharts
        charts={charts}
        nameOf={(v: AncVisitEntry) =>
          v.gaWeeks !== null ? `${v.gaWeeks} สัปดาห์` : formatThaiDate(v.visitDate)
        }
      />
    </SectionCard>
  );
}
