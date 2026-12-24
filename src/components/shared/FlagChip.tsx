// FlagChip — small clinical flag chip (LBW, เกินกำหนด, HR3, อายุ < 20 …):
// token text on a token tint (AA, foundation deviation 5).
import type { ReactNode } from 'react';
import { STATUS_TONE, type StatusTone } from '@/config/status-tone';
import { cn } from '@/lib/utils';

export type FlagTone = StatusTone;

// brand keeps the stronger text shade on the soft tint (AA) — the one place
// this chip deliberately differs from STATUS_TONE.chip.
const TONE: Record<FlagTone, string> = {
  danger: STATUS_TONE.danger.chip,
  warn: STATUS_TONE.warn.chip,
  ok: STATUS_TONE.ok.chip,
  brand: `${STATUS_TONE.brand.border} ${STATUS_TONE.brand.tint} text-brand-strong`,
  neutral: STATUS_TONE.neutral.chip,
};

export function FlagChip({
  tone = 'neutral',
  title,
  children,
}: {
  tone?: FlagTone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-block rounded-md border px-1.5 py-px text-caption font-semibold',
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}
