// Every vital sign over the admission, one small chart each. The reference
// levels are the normal limits used everywhere else on this page.
'use client';
import { TrendLines, type TrendSeries } from '@/components/charts/TrendLines';
import { MEOWS_BANDS, SHOCK_INDEX, type MeowsBand } from '@/config/maternal-watch';
import { shockIndex } from '@/services/maternal-watch';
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
/** Where a value stops being ordinary: the edges of the MEOWS bands. */
const edges = ({ redBelow, redAbove, yellow }: MeowsBand): number[] => {
  const low = yellow.filter(([from]) => from === redBelow).map(([, to]) => to);
  const high = yellow.filter(([, to]) => to === redAbove).map(([from]) => from);
  return [low[0] ?? redBelow, high[0] ?? redAbove].filter((n): n is number => n !== undefined);
};

const CHARTS: Chart[] = [
  {
    // First, because it moves before either of the two numbers it is made of.
    title: 'Shock index',
    unit: 'ชีพจร ÷ ความดันตัวบน',
    series: [{ key: 'si', label: 'ล่าสุด', read: (v) => shockIndex(v.maternalHr, v.sbp) }],
    marks: [SHOCK_INDEX.watch, SHOCK_INDEX.urgent],
  },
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
  {
    title: 'อัตราหายใจ',
    unit: 'ครั้ง/นาที',
    series: [{ key: 'rr', label: 'ล่าสุด', read: (v) => v.respiratoryRate ?? null }],
    marks: edges(MEOWS_BANDS.respiratoryRate),
  },
  {
    title: 'อุณหภูมิ',
    unit: '°C',
    series: [{ key: 'temp', label: 'ล่าสุด', read: (v) => v.temperature ?? null }],
    marks: edges(MEOWS_BANDS.temperature),
  },
  {
    title: 'SpO₂',
    unit: '%',
    series: [{ key: 'spo2', label: 'ล่าสุด', read: (v) => v.spo2 ?? null }],
    marks: edges(MEOWS_BANDS.spo2),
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
