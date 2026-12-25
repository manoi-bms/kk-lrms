// Her vital signs over every visit the hospitals hold, then what only antenatal
// visits measure. Until the history has loaded, or if it cannot, pressure and
// weight are drawn from the antenatal visits alone.
'use client';
import { TrendCharts, chartsWithData, type TrendChart } from '@/components/charts/TrendCharts';
import { SectionCard } from '@/components/shared/SectionCard';
import { formatThaiDate } from '@/lib/utils';
import { BP_DIA_HIGH, BP_SYS_HIGH, FHR_HIGH, FHR_LOW } from '@/services/anc-clinical';
import type { HealthHistory } from '@/services/health-history';
import type { AncVisitEntry } from '@/types/api';

/** One reading is not a trend; it is in the table. */
const MIN_READINGS = 2;

interface Point {
  name: string;
  sbp: number | null;
  dbp: number | null;
  pulse: number | null;
  weightKg: number | null;
  fetalHr: number | null;
  fundalHeightCm: number | null;
}

const NO_VITALS = { sbp: null, dbp: null, pulse: null, weightKg: null };
const NO_BABY = { fetalHr: null, fundalHeightCm: null };
const nameOf = (gaWeeks: number | null, at: string) =>
  gaWeeks !== null ? `${gaWeeks} สัปดาห์` : formatThaiDate(at);

function toPoints(history: HealthHistory | null, visits: readonly AncVisitEntry[]): Point[] {
  const fromHistory = [...(history?.entries ?? [])].reverse().map((e) => ({
    ...NO_BABY,
    name: nameOf(e.gaWeeks, e.at),
    sbp: e.sbp,
    dbp: e.dbp,
    pulse: e.pulse,
    weightKg: e.weightKg,
  }));
  const fromVisits = visits.map((v) => ({
    name: nameOf(v.gaWeeks, v.visitDate),
    ...(history
      ? NO_VITALS
      : { sbp: v.bpSystolic, dbp: v.bpDiastolic, pulse: null, weightKg: v.weightKg }),
    fetalHr: v.fetalHr,
    fundalHeightCm: v.fundalHeightCm,
  }));
  return [...fromHistory, ...fromVisits];
}

const CHARTS: TrendChart<Point>[] = [
  {
    title: 'ความดันโลหิต',
    unit: 'mmHg',
    series: [
      { key: 'sys', label: 'ตัวบน', read: (p) => p.sbp },
      { key: 'dia', label: 'ตัวล่าง', read: (p) => p.dbp },
    ],
    marks: [BP_SYS_HIGH, BP_DIA_HIGH],
  },
  {
    title: 'ชีพจร',
    unit: 'ครั้ง/นาที',
    series: [{ key: 'pulse', label: 'ชีพจร', read: (p) => p.pulse }],
    marks: [],
  },
  {
    title: 'น้ำหนัก',
    unit: 'กก.',
    series: [{ key: 'weight', label: 'น้ำหนัก', read: (p) => p.weightKg }],
    marks: [],
  },
  {
    title: 'หัวใจทารก',
    unit: 'ครั้ง/นาที',
    series: [{ key: 'fhr', label: 'ทารก', read: (p) => p.fetalHr }],
    marks: [FHR_LOW, FHR_HIGH],
  },
  {
    title: 'ยอดมดลูก',
    unit: 'ซม.',
    series: [{ key: 'fh', label: 'ยอดมดลูก', read: (p) => p.fundalHeightCm }],
    marks: [],
  },
];

/** Nothing at all until something was measured twice. */
export function HistoryTrends({
  title,
  history,
  visits,
}: {
  title: string;
  history: HealthHistory | null;
  visits: readonly AncVisitEntry[];
}) {
  const charts = chartsWithData(CHARTS, toPoints(history, visits), MIN_READINGS);
  if (charts.length === 0) return null;
  return (
    <SectionCard title={title} description="จุดเรียงตามครั้งที่มา ระยะห่างไม่ใช่เวลาจริง">
      <TrendCharts charts={charts} nameOf={(p: Point) => p.name} />
    </SectionCard>
  );
}
