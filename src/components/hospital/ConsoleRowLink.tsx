// A roster row: a real link to the full page. Pointing at it or tabbing to it
// also fills the summary beside the list, where there is room for one.
'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export function ConsoleRowLink({
  href,
  selected,
  onSelect,
  className,
  children,
}: {
  href: string;
  selected: boolean;
  onSelect: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-selected={selected ? 'true' : undefined}
      onMouseEnter={onSelect}
      onFocus={onSelect}
      className={cn(
        'grid items-center gap-x-4 gap-y-1 px-5 py-3 outline-none transition-colors hover:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand',
        // Only wide pages show the summary this row would be filling.
        '@min-[1000px]:data-[selected=true]:bg-brand-soft @min-[1000px]:data-[selected=true]:shadow-[inset_4px_0_0_var(--brand)]',
        className,
      )}
    >
      {children}
    </Link>
  );
}
