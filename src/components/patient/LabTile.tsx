// One lab result: its name with a dot for how it was read, the value, then
// where it came from. Only an abnormal value is coloured; a grey dot means the
// system did not judge the result, which is not the same as normal.
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type LabTileStatus =
  'normal' | 'abnormal' | 'missing' | 'neutral' | 'concealed' | 'unreadable';

const LOOK: Record<LabTileStatus, { dot: string; value: string }> = {
  abnormal: { dot: 'bg-danger', value: 'text-danger-text' },
  normal: { dot: 'bg-ok', value: 'text-ink' },
  neutral: { dot: 'bg-ink-muted/40', value: 'text-ink' },
  unreadable: { dot: 'bg-warn', value: 'text-warn-text' },
  concealed: { dot: 'bg-ink-muted/40', value: 'text-ink-muted' },
  missing: { dot: 'bg-ink-muted/40', value: 'text-ink-muted' },
};

export function LabTile({
  label,
  value,
  unit,
  status,
  statusLabel,
  testId,
  children,
}: {
  label: string;
  value: string | null;
  unit?: string | null;
  status: LabTileStatus;
  /** Words for the state; shown as the value when there is no value to show. */
  statusLabel?: string | null;
  testId?: string;
  children?: ReactNode;
}) {
  const look = LOOK[status];
  return (
    <div
      data-testid={testId}
      data-status={status}
      className="flex min-w-0 flex-col gap-0.5 border-t border-border pt-3 print:break-inside-avoid"
    >
      <div className="flex items-center gap-2 text-label text-ink-muted">
        {status === 'abnormal' ? (
          <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-danger" />
        ) : (
          <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', look.dot)} />
        )}
        {label}
      </div>
      <div className={cn('text-body-lg font-semibold wrap-anywhere tabular-nums', look.value)}>
        {value ?? statusLabel ?? '—'}
        {value !== null && unit && <span className="text-label font-normal"> {unit}</span>}
      </div>
      {value !== null && statusLabel && (
        <div className={cn('text-label font-semibold', look.value)}>{statusLabel}</div>
      )}
      {children}
    </div>
  );
}
