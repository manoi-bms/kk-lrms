'use client';
import Link from 'next/link';
import { Ellipsis } from 'lucide-react';
import type { NavItem } from '@/config/nav';
import { cn } from '@/lib/utils';

export interface PhoneTabsProps {
  tabs: NavItem[];
  isActive: (href: string) => boolean;
  /** The current page is one of those behind "เพิ่มเติม". */
  moreActive: boolean;
  moreOpen: boolean;
  onMore: () => void;
}

const TAB = 'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-caption';

/** Bottom menu below 1024px, within reach of a thumb. Kiosk mode hides it
 *  through `data-phone-tabs` (globals.css). */
export function PhoneTabs({ tabs, isActive, moreActive, moreOpen, onMore }: PhoneTabsProps) {
  const tone = (active: boolean) =>
    active ? 'bg-brand-soft font-semibold text-brand' : 'font-medium text-ink-muted';
  return (
    <nav
      aria-label="เมนูด้านล่าง"
      data-phone-tabs=""
      className="fixed inset-x-0 bottom-0 z-30 flex gap-1 border-t border-border bg-surface-card px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] lg:hidden print:hidden"
    >
      {tabs.map(({ href, label, icon: Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(TAB, tone(active))}
          >
            <Icon className="h-6 w-6" />
            <span className="max-w-full truncate">{label}</span>
          </Link>
        );
      })}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        onClick={onMore}
        className={cn(TAB, tone(moreActive))}
      >
        <Ellipsis aria-hidden="true" className="h-6 w-6" />
        เพิ่มเติม
      </button>
    </nav>
  );
}
