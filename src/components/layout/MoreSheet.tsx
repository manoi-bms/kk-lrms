'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Bell, LogOut, X } from 'lucide-react';
import { signOut } from 'next-auth/react';
import type { NavItem } from '@/config/nav';
import { BuildBadge } from '@/components/shared/BuildBadge';
import { cn } from '@/lib/utils';

export interface MoreSheetProps {
  items: NavItem[];
  isActive: (href: string) => boolean;
  userName: string;
  userDetail: string;
  onClose: () => void;
}

const ROW = 'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-body font-medium';

/** Everything the bottom tabs have no room for: other pages and the account.
 *  Escape or a tap outside closes it; focus goes in and comes back. */
export function MoreSheet({ items, isActive, userName, userDetail, onClose }: MoreSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.querySelector<HTMLElement>('a[href], button')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-end lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="เมนูเพิ่มเติม"
    >
      <div aria-hidden="true" className="absolute inset-0 bg-ink/40" onClick={onClose} />
      <div
        ref={panelRef}
        className="relative max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl bg-surface-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between gap-3 px-3 pb-2">
          <div className="min-w-0">
            <p className="truncate text-body-lg text-ink">{userName}</p>
            <p className="truncate text-label text-ink-muted">{userDetail}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดเมนู"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-brand-soft"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {items.map(({ href, label, icon: Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={onClose}
              aria-current={active ? 'page' : undefined}
              className={cn(
                ROW,
                active ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-surface-muted',
              )}
            >
              <Icon className="h-5 w-5 text-brand" />
              {label}
            </Link>
          );
        })}
        <div className="mt-2 border-t border-border pt-2">
          <Link
            href="/profile"
            onClick={onClose}
            className={cn(ROW, 'text-ink hover:bg-surface-muted')}
          >
            <Bell className="h-5 w-5 text-brand" />
            ตั้งค่าการแจ้งเตือน
          </Link>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/login' })}
            className={cn(ROW, 'text-ink hover:bg-surface-muted')}
          >
            <LogOut className="h-5 w-5 text-brand" />
            ออกจากระบบ
          </button>
        </div>
        <BuildBadge className="px-3 pt-2 text-ink-subtle" />
      </div>
    </div>
  );
}
