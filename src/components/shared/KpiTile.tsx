// `count` must be a server aggregate (pagination.total / counts / summary),
// never rows.length of a row-limited fetch — the count-provenance rule.
//
// With `href` the tile carries a stretched link (an absolute overlay) instead
// of wrapping its content, so the optional hint button is a sibling of the
// link — never an interactive element nested inside one.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { HintButton } from '@/components/shared/HintButton';
import { cn } from '@/lib/utils';

export type KpiTone = 'default' | 'high' | 'warn' | 'ok';

// Only the number carries the tone. A wall of coloured tiles made a calm ward
// look like an emergency.
const VALUE_TONE: Record<KpiTone, string> = {
  default: 'text-ink',
  high: 'text-danger-text',
  warn: 'text-warn-text',
  ok: 'text-ok-text',
};

const HIT_AREA =
  'absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand';

type TileAction =
  | { href: string; onSelect?: undefined; selected?: undefined }
  | { onSelect: () => void; selected: boolean; href?: undefined }
  | { href?: undefined; onSelect?: undefined; selected?: undefined };

export type KpiTileProps = {
  label: string;
  /** Server aggregate; null/undefined renders "—" (not yet loaded). */
  count: number | null | undefined;
  unit?: string;
  tone?: KpiTone;
  hint?: { title: string; body: ReactNode };
  /** Secondary line under the number, e.g. "รับใหม่ 3 รายใน 24 ชม.". */
  sub?: ReactNode;
  testId?: string;
  className?: string;
} & TileAction;

export function KpiTile({ label, count, unit, tone = 'default', href, onSelect, selected, hint, sub, testId, className }: KpiTileProps) {
  const shown = typeof count === 'number' && Number.isFinite(count) ? count.toLocaleString('en-US') : '—';
  const valueTone = count ? VALUE_TONE[tone] : 'text-ink-muted';
  return (
    <div
      data-testid={testId}
      data-selected={selected ? 'true' : undefined}
      className={cn(
        // Negative margins push the last column and row lines past the grid's
        // edge, where it clips them (2px: column widths can be fractional).
        'relative -mr-0.5 -mb-0.5 flex min-w-0 flex-col gap-0.5 border-r border-b border-border px-5 py-4',
        (href || onSelect) && 'transition-colors hover:bg-brand-soft/60',
        selected && 'bg-brand-soft shadow-[inset_0_-3px_0_var(--brand)]',
        className,
      )}
    >
      {href && (
        <Link
          href={href}
          aria-label={`${label} ${shown}`}
          className={HIT_AREA}
        />
      )}
      {onSelect && (
        <button
          type="button"
          aria-pressed={selected}
          aria-label={`${label} ${shown}`}
          onClick={onSelect}
          className={HIT_AREA}
        />
      )}
      <div className="flex items-start justify-between gap-2">
        <div data-kpi-label className="min-w-0 text-label text-ink-muted">
          {label}
        </div>
        {hint && <HintButton label={label} title={hint.title} body={hint.body} className="text-ink-muted" />}
      </div>
      <div data-kpi-value className={cn('whitespace-nowrap text-kpi tabular-nums', valueTone)}>
        {shown}
        {unit && shown !== '—' && <span className="ml-1 text-body">{unit}</span>}
      </div>
      {sub && <div className="text-caption text-ink-muted">{sub}</div>}
    </div>
  );
}
