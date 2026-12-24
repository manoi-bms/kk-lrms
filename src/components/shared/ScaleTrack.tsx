// A thin fixed scale (0-10 cm, 0-40 weeks) with the fill at the value and gaps
// at the thresholds. Decoration only: the number is always written next to it.
import { cn } from '@/lib/utils';

export function ScaleTrack({
  value,
  max,
  marks,
  fillClass,
  className,
}: {
  value: number | null;
  max: number;
  /** Threshold positions, in the scale's own unit. */
  marks: readonly number[];
  fillClass: string;
  className?: string;
}) {
  const share = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  return (
    <div aria-hidden="true" className={cn('relative h-2 rounded-full bg-surface-muted', className)}>
      {value !== null && (
        <div
          data-fill
          className={cn('h-full rounded-full', fillClass)}
          style={{ width: share(value) }}
        />
      )}
      {marks.map((at) => (
        <span
          key={at}
          data-mark
          className="absolute inset-y-0 w-0.5 bg-surface-card"
          style={{ left: share(at) }}
        />
      ))}
    </div>
  );
}
