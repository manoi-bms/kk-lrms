// One small chart per measurement, for the vital signs of an admission or the
// visits of a pregnancy. A measurement nobody took has no chart.
'use client';
import { TrendLines, type TrendSeries } from '@/components/charts/TrendLines';

export interface TrendChart<T> {
  title: string;
  unit: string;
  series: Array<Omit<TrendSeries, 'values'> & { read: (row: T) => number | null }>;
  /** Reference levels, in the chart's own unit. */
  marks: readonly number[];
}

/** The charts with at least `min` readings, each with only the rows it uses. */
export function chartsWithData<T>(charts: readonly TrendChart<T>[], rows: readonly T[], min = 1) {
  return charts
    .map((c) => ({
      ...c,
      taken: rows.filter((r) => c.series.some((s) => s.read(r) !== null)),
    }))
    .filter((c) => c.taken.length >= min);
}

export function TrendCharts<T>({
  charts,
  nameOf,
}: {
  /** From chartsWithData. */
  charts: ReturnType<typeof chartsWithData<T>>;
  /** Names a row on the time axis, e.g. "14:20" or "30 สัปดาห์". */
  nameOf: (row: T) => string;
}) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 @min-[38rem]:grid-cols-2">
        {charts.map(({ title, unit, series, marks, taken }) => (
          <figure key={title} className="min-w-0">
            <figcaption className="mb-3 flex items-baseline justify-between gap-3">
              <span className="text-body font-semibold text-ink">{title}</span>
              <span className="text-caption text-ink-muted">{unit}</span>
            </figcaption>
            <TrendLines
              label={title}
              unit={unit}
              points={taken.map(nameOf)}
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
