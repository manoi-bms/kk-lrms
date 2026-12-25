'use client';

import { cn } from '@/lib/utils';

/** Two or three views of the same thing, one shown at a time. */
export function SegmentedToggle<T extends string>({
  label,
  options,
  value,
  onChange,
  onBrand = false,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  /** Drawn on a brand-coloured header. */
  onBrand?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex rounded-lg p-0.5', onBrand ? 'bg-white/10' : 'bg-surface-muted')}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'rounded-md px-3 py-1 text-label transition-colors',
              active
                ? onBrand
                  ? 'bg-white text-brand-strong'
                  : 'bg-surface-card text-brand shadow-soft'
                : onBrand
                  ? 'text-white hover:bg-white/20'
                  : 'text-ink-muted hover:text-brand',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
