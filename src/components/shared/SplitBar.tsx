// One bar for a whole, split into its parts, and the legend that carries the
// names and numbers. The legend can double as the page's filter. Counts are
// server aggregates; null means "not known yet" and shows a dash.
'use client';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SplitPart<K extends string = string> {
  key: K;
  label: string;
  count: number | null;
  /** Fill classes, shared by the segment and its legend swatch. */
  swatch: string;
  testId?: string;
}

const fmt = (count: number | null) => (count === null ? '—' : count.toLocaleString('en-US'));

export function SplitBar({
  label,
  unit,
  parts,
  ariaLabel,
  className,
}: {
  label: string;
  unit: string;
  parts: readonly SplitPart[];
  /** Overrides the read-out built from the parts. */
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={
        ariaLabel ??
        `${label}: ${parts.map((p) => `${p.label} ${fmt(p.count)} ${unit}`).join(', ')}`
      }
      className={cn(
        'flex h-3 w-full gap-1 overflow-hidden rounded-full bg-surface-muted',
        className,
      )}
    >
      {parts
        .filter((p) => (p.count ?? 0) > 0)
        .map((p) => (
          <div
            key={p.key}
            data-segment={p.key}
            title={`${p.label} ${fmt(p.count)} ${unit}`}
            // A small group next to a large one must still be visible.
            className={cn('h-full min-w-1.5 basis-0 rounded-full', p.swatch)}
            style={{ flexGrow: p.count ?? 0 }}
          />
        ))}
    </div>
  );
}

/** Swatch, name, number and unit: one part of the whole. */
export function SplitLegendItem({
  part,
  unit,
  note,
}: {
  part: Pick<SplitPart, 'label' | 'count' | 'swatch'>;
  unit: string;
  note?: ReactNode;
}) {
  return (
    <>
      <span
        aria-hidden="true"
        className={cn('h-3 w-3 shrink-0 self-center rounded-sm', part.swatch)}
      />
      <span>{part.label}</span>{' '}
      <span data-kpi-value className="text-title tabular-nums text-ink">
        {fmt(part.count)}
      </span>{' '}
      <span>{unit}</span>
      {note && <span className="text-caption">({note})</span>}
    </>
  );
}

const ITEM = 'flex items-baseline gap-2 text-label font-normal text-ink-muted';

export function SplitLegend<K extends string>({
  label,
  unit,
  parts,
  value,
  onSelect,
  className,
}: {
  label: string;
  unit: string;
  parts: readonly SplitPart<K>[];
  value?: string;
  /** Makes every part a toggle. */
  onSelect?: (key: K) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex flex-wrap gap-x-6 gap-y-2', onSelect && '-mx-2 gap-x-2', className)}
    >
      {parts.map((p) =>
        onSelect ? (
          <button
            key={p.key}
            type="button"
            data-testid={p.testId}
            aria-pressed={value === p.key}
            onClick={() => onSelect(p.key)}
            className={cn(
              ITEM,
              'min-h-10 items-center rounded-lg px-2 text-left transition-colors hover:bg-brand-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
              value === p.key && 'bg-brand-soft shadow-[inset_0_-3px_0_var(--brand)]',
            )}
          >
            <SplitLegendItem part={p} unit={unit} />
          </button>
        ) : (
          <div key={p.key} data-testid={p.testId} className={ITEM}>
            <SplitLegendItem part={p} unit={unit} />
          </div>
        ),
      )}
    </div>
  );
}
