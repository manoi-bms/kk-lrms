// One of the hospital's two registers (labour ward, ANC): how many, how the
// risk splits, what needs work. The whole card chooses the list below it.
'use client';
import type { ReactNode } from 'react';
import { HintButton } from '@/components/shared/HintButton';
import { SplitBar, SplitLegend, type SplitPart } from '@/components/shared/SplitBar';
import { cn } from '@/lib/utils';

export function RegisterCard({
  title,
  total,
  totalTestId,
  hint,
  parts,
  selected,
  onSelect,
  children,
}: {
  title: string;
  /** Server aggregate; null = not known. */
  total: number | null;
  totalTestId: string;
  hint?: { title: string; body: ReactNode };
  parts: readonly SplitPart[];
  selected: boolean;
  onSelect: () => void;
  /** A flat KpiGrid. */
  children: ReactNode;
}) {
  const shown = total === null ? '—' : total.toLocaleString('en-US');
  return (
    <div
      data-selected={selected ? 'true' : undefined}
      className={cn(
        'relative flex flex-col overflow-hidden rounded-2xl border-2 border-transparent bg-surface-card p-5 shadow-soft transition-colors',
        selected ? 'border-brand' : 'hover:border-border',
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${title} ${shown} ราย`}
        onClick={onSelect}
        className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
      />
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 text-title whitespace-nowrap text-ink">
          {title}
          {hint && (
            <HintButton
              label={title}
              title={hint.title}
              body={hint.body}
              className="text-ink-muted"
            />
          )}
        </h2>
        <span
          aria-hidden="true"
          className={cn(
            'rounded-full px-3 py-1 text-label whitespace-nowrap',
            selected ? 'bg-brand text-white' : 'bg-brand-soft text-brand-strong',
          )}
        >
          {selected ? 'กำลังแสดงรายชื่อ' : 'ดูรายชื่อ'}
        </span>
      </div>
      <p data-testid={totalTestId} className="mb-3 text-body text-ink-muted">
        <span data-kpi-value className="text-kpi text-ink tabular-nums">
          {shown}
        </span>{' '}
        ราย
      </p>
      <SplitBar label={`ความเสี่ยง${title}`} unit="ราย" parts={parts} />
      <SplitLegend label={`ระดับความเสี่ยง${title}`} unit="ราย" parts={parts} className="mt-3 mb-5" />
      <div className="mt-auto">{children}</div>
    </div>
  );
}
