// Counts per day or month as plain columns, each with its number on top. Few
// enough columns (6-7) that every one can be labelled, so there is no axis.
import { cn } from '@/lib/utils';

export interface CountBar {
  key: string;
  label: string;
  count: number;
  /** A second figure under the column, e.g. "LBW 3". */
  note?: string;
}

export function CountBars({
  label,
  unit,
  items,
  tall = false,
}: {
  label: string;
  unit: string;
  items: readonly CountBar[];
  tall?: boolean;
}) {
  const max = Math.max(1, ...items.map((i) => i.count));
  const readout = (i: CountBar) =>
    [`${i.label} ${i.count.toLocaleString('en-US')} ${unit}`, i.note].filter(Boolean).join(' ');
  const hasNotes = items.some((i) => i.note);
  return (
    <div
      role="img"
      aria-label={`${label}: ${items.map(readout).join(', ')}`}
      className="flex gap-2"
    >
      {items.map((i) => (
        <div key={i.key} title={readout(i)} className="flex min-w-0 flex-1 flex-col items-center">
          <div
            className={cn(
              'flex w-full flex-col items-center border-b border-border',
              tall ? 'h-56' : 'h-28',
            )}
          >
            {/* The space above grows by what is missing from the tallest column. */}
            <span data-gap className="basis-0" style={{ flexGrow: max - i.count }} />
            <span className="shrink-0 text-caption tabular-nums text-ink">
              {i.count > 0 ? i.count.toLocaleString('en-US') : ''}
            </span>
            <span
              data-bar
              className="w-full max-w-7 basis-0 rounded-t bg-brand"
              style={{ flexGrow: i.count }}
            />
          </div>
          <span className="mt-1 text-caption tabular-nums text-ink-muted">{i.label}</span>
          {hasNotes && (
            <span
              className={cn(
                'text-caption tabular-nums',
                i.note ? 'text-warn-text' : 'text-ink-muted',
              )}
            >
              {i.note ?? ''}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
