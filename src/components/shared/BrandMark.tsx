// src/components/shared/BrandMark.tsx
// The "K" mark: menu, login and about all draw it. Decorative — the
// surrounding link or heading carries the accessible name.
import { cn } from '@/lib/utils';

const TONE = { onLight: 'bg-brand text-white', onBrand: 'bg-white text-brand' } as const;
const SIZE = { sm: 'h-8 w-8', md: 'h-11 w-11 text-title' } as const;

export function BrandMark({
  tone = 'onLight',
  size = 'md',
  className,
}: {
  tone?: keyof typeof TONE;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 place-items-center rounded-lg font-heading font-bold', SIZE[size], TONE[tone], className)}>
      K
    </span>
  );
}
