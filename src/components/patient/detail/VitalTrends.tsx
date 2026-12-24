// Every vital sign over the admission, one small chart each. The reference
// levels are the normal limits used everywhere else on this page.
'use client';
import { TrendLines, type TrendSeries } from '@/components/charts/TrendLines';
import { VITAL_LIMITS } from '@/services/patient-findings';
import type { VitalSignEntry } from '@/types/api';

const BANGKOK = { timeZone: 'Asia/Bangkok' } as const;
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('th-TH', { ...BANGKOK, hour: '2-digit', minute: '2-digit' });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('th-TH', { ...BANGKOK, day: 'numeric', month: 'short' });

const bpm = (raw: string | null) => {
  const n = raw === null ? NaN : parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
};

interface Chart {
  title: string;
  unit: string;
  series: Array<Omit<TrendSeries, 'values'> & { read: (v: VitalSignEntry) => number | null }>;
  marks: number[];
}

const { maternalHr, fetalHr, sbp, dbp, pph } = VITAL_LIMITS;

const CHARTS: Chart[] = [
  {
    title: 'ความดันโลหิต',
    unit: 'mmHg',
    series: [
      { key: 'sbp', label: 'ตัวบน', read: (v) => v.sbp },
      { key: 'dbp', label: 'ตัวล่าง', read: (v) => v.dbp },
    ],
    marks: [sbp.normalMax, dbp.normalMax],
  },
  {
    title: 'ชีพจรทารก',
    unit: 'bpm',
    series: [{ key: 'fhr', label: 'ล่าสุด', read: (v) => bpm(v.fetalHr) }],
    marks: [fetalHr.normalMin, fetalHr.normalMax],
  },
  {
    title: 'ชีพจรมารดา',
    unit: 'bpm',
    series: [{ key: 'mhr', label: 'ล่าสุด', read: (v) => v.maternalHr }],
    marks: [maternalHr.normalMin, maternalHr.normalMax],
  },
  {
    title: 'เลือดออกหลังคลอด',
    unit: 'ml',
    series: [{ key: 'pph', label: 'ล่าสุด', read: (v) => v.pphAmountMl }],
    marks: [pph.normalMax],
  },
];

export function VitalTrends({ vitals }: { vitals: readonly VitalSignEntry[] }) {
  const days = new Set(vitals.map((v) => day(v.measuredAt)));
  const name = (iso: string) => (days.size > 1 ? `${day(iso)} ${clock(iso)}` : clock(iso));
  const charts = CHARTS.map((c) => {
    const taken = vitals.filter((v) => c.series.some((s) => s.read(v) !== null));
    return { ...c, taken };
  }).filter((c) => c.taken.length > 0);
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 @min-[46rem]:grid-cols-2">
        {charts.map(({ title, unit, series, marks, taken }) => (
          <figure key={title} className="min-w-0">
            <figcaption className="mb-3 flex items-baseline justify-between gap-3">
              <span className="text-body font-semibold text-ink">{title}</span>
              <span className="text-caption text-ink-muted">{unit}</span>
            </figcaption>
            <TrendLines
              label={title}
              unit={unit}
              points={taken.map((v) => name(v.measuredAt))}
              series={series.map(({ key, label, read }) => ({
                key,
                label,
                values: taken.map(read),
              }))}
              marks={marks.map((value) => ({ value, label: String(value) }))}
            />
          </figure>
        ))}
      </div>
    </div>
  );
}
