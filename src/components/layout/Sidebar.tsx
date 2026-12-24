'use client';
import Link from 'next/link';
import type { NavItem } from '@/config/nav';
import { BrandMark } from '@/components/shared/BrandMark';
import { BuildBadge } from '@/components/shared/BuildBadge';
import { cn } from '@/lib/utils';

export interface SidebarProps {
  items: NavItem[];
  isActive: (href: string) => boolean;
  homeHref: string;
  className?: string;
}

/** The menu on wide screens: a narrow rail where every icon carries its name.
 *  Phones and tablets use PhoneTabs instead. */
export function Sidebar({ items, isActive, homeHref, className }: SidebarProps) {
  const main = items.filter((i) => !i.adminOnly);
  const pinned = items.filter((i) => i.adminOnly);
  const renderItem = ({ href, label, icon: Icon }: NavItem) => {
    const active = isActive(href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex flex-col items-center gap-1 rounded-xl py-2.5 text-center text-caption font-medium transition-colors',
          active
            ? 'bg-white text-brand-strong'
            : 'text-brand-soft hover:bg-white/10 hover:text-white',
        )}
      >
        <Icon className="h-6 w-6 shrink-0" />
        <span>{label}</span>
      </Link>
    );
  };
  return (
    <aside
      className={cn(
        'flex h-full w-[100px] shrink-0 flex-col gap-1 overflow-y-auto bg-brand-strong px-2 py-4 text-white print:hidden',
        className,
      )}
    >
      <Link href={homeHref} className="mb-4 flex justify-center" aria-label="KK-LRMS หน้าแรก">
        <BrandMark tone="onBrand" />
      </Link>
      <nav aria-label="เมนูหลัก" className="flex flex-1 flex-col gap-1">
        {main.map(renderItem)}
        <div className="flex-1" />
        {pinned.map(renderItem)}
      </nav>
      <BuildBadge className="mt-2 text-center text-brand-soft" />
    </aside>
  );
}
