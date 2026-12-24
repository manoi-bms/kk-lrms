// src/components/maternity/ward/WardKpis.tsx
// The ward's beds in one card: the bar, its counts, and (only when someone is
// over the prolonged-latent rule) a way straight to her bed. Every number comes
// from summarizeBeds (the complete HOSxP ward roster, spec D8), never from an
// inline count; copy and the rule line come from src/config/ward-display.ts.
'use client';

import { AlertTriangle, ArrowDown } from 'lucide-react';
import { HintButton } from '@/components/shared/HintButton';
import {
  CAPACITY_SEGMENTS,
  PROLONGED_LATENT_HINT,
  PROLONGED_LATENT_RULE_TH,
  capacityAriaLabel,
  capacityBeds,
  capacityFooterNotes,
  type CapacitySegment,
} from '@/config/ward-display';
import { revealFirstBedTile } from '@/lib/reveal-bed-tile';
import { cn } from '@/lib/utils';
import type { BedSummary } from '@/services/ward-board';

const LEGEND_TEST_ID: Record<CapacitySegment, string> = {
  occupied: 'ward-kpi-occupied',
  free: 'ward-kpi-free',
  locked: 'ward-kpi-locked',
};

/** One legend entry: swatch, label, the number and its unit. */
function LegendItem({
  testId,
  swatch,
  label,
  count,
  unit,
  note,
}: {
  testId: string;
  swatch: string;
  label: string;
  count: number;
  unit: string;
  note?: string;
}) {
  return (
    <div data-testid={testId} className="flex items-baseline gap-2 text-label text-ink-muted">
      <span aria-hidden="true" className={cn('h-3 w-3 shrink-0 self-center rounded-sm', swatch)} />
      <span>{label}</span>
      <span data-kpi-value className="text-title tabular-nums text-ink">
        {count}
      </span>
      <span>{unit}</span>
      {note && <span className="text-caption">({note})</span>}
    </div>
  );
}

function UrgentRow({ count }: { count: number }) {
  return (
    <div
      data-testid="ward-kpi-prolonged-latent"
      className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-4"
    >
      <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0 text-danger-text" />
      <p className="flex items-baseline gap-2 text-body text-ink">
        <span>{PROLONGED_LATENT_HINT.title}</span>
        <span data-kpi-value className="text-title tabular-nums text-danger-text">
          {count}
        </span>
        <span>ราย</span>
      </p>
      <p className="text-label font-normal text-ink-muted">{PROLONGED_LATENT_RULE_TH}</p>
      <HintButton
        label={PROLONGED_LATENT_HINT.title}
        title={PROLONGED_LATENT_HINT.title}
        body={PROLONGED_LATENT_HINT.body}
        className="text-ink-muted"
      />
      <button
        type="button"
        onClick={() => revealFirstBedTile('prolongedLatent')}
        className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-surface-card px-4 text-label text-brand hover:bg-brand-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 @2xl:ml-auto"
      >
        ดูเตียง
        <ArrowDown aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}

export function WardKpis({ summary }: { summary: BedSummary }) {
  const beds = capacityBeds(summary);
  const notes = capacityFooterNotes(summary);
  return (
    <section aria-label="สรุปเตียงในห้องคลอด" className="@container rounded-2xl bg-surface-card p-5 shadow-soft">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        {CAPACITY_SEGMENTS.map((seg) => (
          <LegendItem
            key={seg.key}
            testId={LEGEND_TEST_ID[seg.key]}
            swatch={seg.className}
            label={seg.labelTh}
            // "มีผู้คลอด" is patients (I2: unplaced and shared-bed patients
            // included); the bar segment is beds, so name the bed count when
            // the two differ.
            count={seg.key === 'occupied' ? summary.patients : beds[seg.key]}
            unit={seg.key === 'occupied' ? 'ราย' : 'เตียง'}
            note={
              seg.key === 'occupied' && summary.patients !== summary.occupied
                ? `ใช้ ${summary.occupied} เตียง`
                : undefined
            }
          />
        ))}
        <p className="flex flex-wrap items-baseline gap-x-3 text-label text-ink-muted @2xl:ml-auto">
          <span data-testid="ward-kpi-total">
            <span>เตียงทั้งหมด</span>{' '}
            <b data-kpi-value className="tabular-nums text-ink">
              {summary.totalBeds}
            </b>
          </span>
          {summary.occupancyPct !== null && <span className="tabular-nums">ใช้ {summary.occupancyPct}%</span>}
        </p>
      </div>

      <div
        role="img"
        aria-label={capacityAriaLabel(summary)}
        className="mt-3 flex h-3 w-full gap-1 overflow-hidden rounded-full bg-surface-muted"
      >
        {CAPACITY_SEGMENTS.filter((seg) => beds[seg.key] > 0).map((seg) => (
          <div
            key={seg.key}
            data-segment={seg.key}
            className={cn('h-full basis-0 rounded-full', seg.className)}
            style={{ flexGrow: beds[seg.key] }}
          />
        ))}
      </div>

      {notes.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-x-4 text-label font-semibold text-warn-text">
          {notes.map((n) => (
            <span key={n}>{n}</span>
          ))}
        </p>
      )}

      {summary.prolongedLatent > 0 && <UrgentRow count={summary.prolongedLatent} />}
    </section>
  );
}
