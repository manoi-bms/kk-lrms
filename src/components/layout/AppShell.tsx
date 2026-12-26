'use client';
import { useCallback, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { navItemsFor, phoneTabs, ROLE_LABELS, type ShellVariant } from '@/config/nav';
import { usePresenceHeartbeat } from '@/hooks/usePresenceHeartbeat';
import { Sidebar } from '@/components/layout/Sidebar';
import { AppHeader } from '@/components/layout/AppHeader';
import { PhoneTabs } from '@/components/layout/PhoneTabs';
import { MoreSheet } from '@/components/layout/MoreSheet';
import { StatusStrip } from '@/components/layout/StatusStrip';
import { UpdateNotice } from '@/components/layout/UpdateNotice';

export function AppShell({ variant, children }: { variant: ShellVariant; children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const { data: session } = useSession();
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const role = session?.user?.role;
  const items = navItemsFor(variant, role);
  const { tabs, rest } = phoneTabs(items);
  const homeHref = variant === 'hospital' ? '/hospital-maternity-ward' : '/';
  const userName = session?.user?.name ?? '';
  const roleLabel = role ? (ROLE_LABELS[role] ?? role) : '';
  const hospitalName = session?.user?.hospitalName ?? '';
  const servedBuild = usePresenceHeartbeat(pathname, session?.user?.id);

  const isActive = useCallback(
    (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href)),
    [pathname],
  );
  const fallbackLabel = items.find((i) => isActive(i.href))?.label;

  return (
    <div className="flex min-h-screen bg-surface-page">
      <Sidebar
        items={items}
        isActive={isActive}
        homeHref={homeHref}
        className="sticky top-0 hidden h-screen lg:flex"
      />
      <div data-app-content className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <AppHeader
          userName={userName}
          roleLabel={roleLabel}
          hospitalName={hospitalName}
          strip={<StatusStrip variant={variant} />}
          fallbackLabel={fallbackLabel}
          notice={<UpdateNotice servedBuild={servedBuild} />}
        />
        {children}
      </div>
      <PhoneTabs
        tabs={tabs}
        isActive={isActive}
        moreActive={rest.some((i) => isActive(i.href))}
        moreOpen={sheetOpen}
        onMore={() => setSheetOpen(true)}
      />
      {sheetOpen && (
        <MoreSheet
          items={rest}
          isActive={isActive}
          userName={userName}
          userDetail={[roleLabel, hospitalName].filter(Boolean).join(' ')}
          onClose={closeSheet}
        />
      )}
    </div>
  );
}
