'use client';
import Link from 'next/link';
import { Bell, LogOut } from 'lucide-react';
import { signOut } from 'next-auth/react';
import { useRef, type ReactNode } from 'react';
import { useBreadcrumbs, type Breadcrumb } from '@/components/layout/BreadcrumbContext';
import { OnlineUsersBadge } from '@/components/dashboard/OnlineUsersBadge';
import { CallDirectoryButton } from '@/components/calls/CallDirectoryButton';
import { useCssHeightVar } from '@/hooks/useCssHeightVar';

export interface AppHeaderProps {
  userName: string;
  roleLabel: string;
  hospitalName: string;
  /** Rendered inside the sticky header so kiosk mode hides it too. */
  strip: ReactNode;
  /** A line across the foot of the header, when there is something to say. */
  notice?: ReactNode;
  /** Shown as the last crumb when the page has set no breadcrumbs. */
  fallbackLabel?: string;
}

const ICON_BUTTON =
  'grid h-9 w-9 place-items-center rounded-lg text-ink-muted hover:bg-brand-soft hover:text-brand';

export function AppHeader({
  userName,
  roleLabel,
  hospitalName,
  strip,
  notice,
  fallbackLabel,
}: AppHeaderProps) {
  const { breadcrumbs } = useBreadcrumbs();
  const headerRef = useRef<HTMLElement>(null);
  // Sticky page content (the dashboard overview panel) offsets by this.
  useCssHeightVar(headerRef, '--app-header-h');
  const crumbs: Breadcrumb[] =
    breadcrumbs.length > 0 ? breadcrumbs : fallbackLabel ? [{ label: fallbackLabel }] : [];
  const initials = userName.trim().slice(0, 2);
  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-border bg-surface-card print:hidden"
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2 md:px-8">
        <nav
          aria-label="breadcrumb"
          className="min-w-0 max-w-[60%] truncate text-body text-ink-muted xl:max-w-[32%]"
        >
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <span key={`${c.label}-${i}`}>
                {i > 0 && <span className="mx-1.5">›</span>}
                {last ? (
                  <b className="text-ink">{c.label}</b>
                ) : c.href ? (
                  <Link href={c.href} className="hover:text-brand hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  c.label
                )}
              </span>
            );
          })}
        </nav>
        <div className="order-last w-full min-w-0 xl:order-none xl:w-auto xl:flex-1">{strip}</div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <span className="mr-1 hidden md:inline-flex">
            <OnlineUsersBadge />
          </span>
          <CallDirectoryButton />
          <Link
            href="/profile"
            aria-label="การตั้งค่าการแจ้งเตือน"
            title="การตั้งค่าการแจ้งเตือน"
            className={ICON_BUTTON}
          >
            <Bell className="h-5 w-5" />
          </Link>
          <span className="ml-1 hidden max-w-56 flex-col items-end leading-tight md:flex">
            <span className="max-w-full truncate text-label text-ink">{userName}</span>
            <span className="max-w-full truncate text-caption text-ink-muted">
              {[roleLabel, hospitalName].filter(Boolean).join(' ')}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="hidden h-9 w-9 place-items-center rounded-lg bg-brand-soft text-caption font-bold text-brand sm:grid"
          >
            {initials}
          </span>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/login' })}
            aria-label="ออกจากระบบ"
            title="ออกจากระบบ"
            className={`${ICON_BUTTON} hidden lg:grid`}
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>
      {notice}
    </header>
  );
}
