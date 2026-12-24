// Readings over visits: up to two lines on one scale, each named at its end.
// Dots are HTML and lines keep their width, so nothing stretches with the box.
// A date without a reading leaves a gap; the line is never drawn across it.
'use client';
import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface TrendSeries {
  key: string;
  label: string;
  /** One entry per point; null = not measured that day. */
  values: ReadonlyArray<number | null>;
}

const INK = [
  { stroke: 'stroke-brand', dot: 'bg-brand' },
  { stroke: 'stroke-ink-muted', dot: 'bg-ink-muted' },
] as const;

/** With more points than this, dots would touch: only the last one, and the one
 *  being pointed at, are drawn. */
const MAX_DOTTED_POINTS = 14;

/** End labels closer than this share of the height would overlap. */
const LABEL_GAP = 16;

/** Runs of consecutive readings, as [index, value] pairs. */
function runs(values: TrendSeries['values']): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [[]];
  values.forEach((v, i) => {
    if (v === null) out.push([]);
    else out[out.length - 1].push([i, v]);
  });
  return out.filter((r) => r.length > 0);
}

export function TrendLines({
  label,
  unit,
  points,
  series,
  marks = [],
  className,
}: {
  label: string;
  unit: string;
  /** Names of the points in time, oldest first. */
  points: readonly string[];
  series: readonly TrendSeries[];
  /** Reference levels, e.g. 140 mmHg. */
  marks?: ReadonlyArray<{ value: number; label: string }>;
  className?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const known = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (known.length === 0) return null;

  const levels = [...known, ...marks.map((m) => m.value)];
  // In proportion, so that 0.6 to 1.4 fills the height as well as 60 to 140.
  const pad = (Math.max(...levels) - Math.min(...levels)) * 0.12 || 1;
  const top = Math.max(...levels) + pad;
  const bottom = Math.min(...levels) - pad;
  const x = (i: number) => (points.length === 1 ? 50 : (i / (points.length - 1)) * 100);
  const y = (v: number) => ((top - v) / (top - bottom)) * 100;

  const dotted = (values: TrendSeries['values'], i: number) =>
    points.length <= MAX_DOTTED_POINTS ||
    i === active ||
    values.slice(i + 1).every((v) => v === null);

  const readout = series
    .map(
      (s) =>
        `${s.label} ${s.values
          .flatMap((v, i) => (v === null ? [] : [`${points[i]} ${v}`]))
          .join(', ')}`,
    )
    .join('; ');

  const ends = series
    .flatMap((s) => {
      const last = s.values.reduce<number | null>((keep, v) => v ?? keep, null);
      return last === null ? [] : [{ key: s.key, text: `${s.label} ${last}`, at: y(last) }];
    })
    .sort((a, b) => a.at - b.at);
  for (let i = 1; i < ends.length; i++) {
    ends[i].at = Math.max(ends[i].at, ends[i - 1].at + LABEL_GAP);
  }

  return (
    <div className={cn('text-caption text-ink-muted', className)}>
      <div
        role="img"
        aria-label={`${label} (${unit}): ${readout}`}
        className="relative mr-24 ml-9 h-36"
        onMouseLeave={() => setActive(null)}
      >
        {marks.map((m) => (
          <div
            key={m.value}
            className="absolute inset-x-0 border-t border-border"
            style={{ top: `${y(m.value)}%` }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 tabular-nums">
              {m.label}
            </span>
          </div>
        ))}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
        >
          {series.map((s, si) =>
            runs(s.values)
              .filter((r) => r.length > 1)
              .map((r) => (
                <polyline
                  key={`${s.key}-${r[0][0]}`}
                  data-line={s.key}
                  points={r.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')}
                  className={cn('fill-none', INK[si % INK.length].stroke)}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )),
          )}
        </svg>
        {active !== null && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 w-px bg-border"
            style={{ left: `${x(active)}%` }}
          />
        )}
        {series.map((s, si) =>
          s.values.map((v, i) =>
            v === null || !dotted(s.values, i) ? null : (
              <span
                key={`${s.key}-${i}`}
                data-dot={s.key}
                aria-hidden="true"
                className={cn(
                  'absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface-card',
                  INK[si % INK.length].dot,
                )}
                style={{ left: `${x(i)}%`, top: `${y(v)}%` }}
              />
            ),
          ),
        )}
        {ends.map((e) => (
          <span
            key={e.key}
            className="absolute left-full -translate-y-1/2 pl-3 font-semibold whitespace-nowrap text-ink tabular-nums"
            style={{ top: `${e.at}%` }}
          >
            {e.text}
          </span>
        ))}
        {points.map((p, i) => (
          <div
            key={`${p}-${i}`}
            data-hit
            className="absolute inset-y-0 -translate-x-1/2"
            style={{ left: `${x(i)}%`, width: `${100 / Math.max(points.length - 1, 1)}%` }}
            onMouseEnter={() => setActive(i)}
          />
        ))}
        {active !== null && (
          <div
            data-testid="trend-tooltip"
            className={cn(
              'pointer-events-none absolute -top-2 z-10 rounded-lg border border-border bg-surface-card px-3 py-2 whitespace-nowrap shadow-soft',
              x(active) > 60 ? '-translate-x-[calc(100%+0.75rem)]' : 'translate-x-3',
            )}
            style={{ left: `${x(active)}%` }}
          >
            <div className="font-semibold text-ink">{points[active]}</div>
            {series.map((s) => (
              <div key={s.key} className="flex justify-between gap-4 tabular-nums">
                <span>{s.label}</span>
                <span className="text-ink">{s.values[active] ?? '—'}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 mr-24 ml-9 flex justify-between">
        {(points.length === 1 ? [points[0]] : [points[0], points[points.length - 1]]).map(
          (p, i) => (
            <span key={i}>{p}</span>
          ),
        )}
      </div>
    </div>
  );
}
