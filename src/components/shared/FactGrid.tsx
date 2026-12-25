// Labelled facts in open columns: no boxes, just alignment. A missing value is
// a dash; the note under a value says in words why it is coloured.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type FactTone = 'danger' | 'warn' | 'ok';

export interface Fact {
  label: string;
  /** null = no record. Zero is a value. */
  value: ReactNode;
  unit?: string;
  tone?: FactTone;
  note?: ReactNode;
  /** For a note about something else than the value; otherwise it follows `tone`. */
  noteTone?: FactTone;
}

const TONE: Record<FactTone, string> = {
  danger: 'text-danger-text',
  warn: 'text-warn-text',
  ok: 'text-ok-text',
};

export function FactGrid({
  facts,
  columns = 'auto',
  size = 'md',
  className,
}: {
  facts: readonly Fact[];
  /** 'auto' fits as many as the width allows; 2 keeps four facts square. */
  columns?: 'auto' | 2;
  /** 'lg' for the handful of figures a page opens with. */
  size?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <dl
      className={cn(
        'grid gap-x-5 gap-y-4',
        columns === 2 ? 'grid-cols-2' : 'grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]',
        className,
      )}
    >
      {facts.map(({ label, value, unit, tone, note, noteTone }) => {
        const missing = value === null || value === undefined || value === '';
        const shown = missing ? undefined : tone;
        const noted = noteTone ?? shown;
        return (
          <div key={label} data-fact data-tone={shown ?? 'none'} className="min-w-0">
            <dt className="text-caption text-ink-muted">{label}</dt>
            <dd
              data-value
              className={cn(
                'font-semibold tabular-nums',
                size === 'lg' ? 'text-title' : 'text-body-lg',
                shown ? TONE[shown] : missing ? 'font-normal text-ink-muted' : 'text-ink',
              )}
            >
              {missing ? '—' : value}
              {!missing && unit && (
                <span className="text-label font-normal text-ink-muted"> {unit}</span>
              )}
            </dd>
            {note && (
              <dd className={cn('text-caption', noted ? TONE[noted] : 'text-ink-muted')}>{note}</dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}
