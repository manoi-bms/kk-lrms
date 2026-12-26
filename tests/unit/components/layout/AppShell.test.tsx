import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';

const crumbsMock = vi.hoisted(() => ({ value: [{ label: 'ห้องคลอด' }] as { label: string; href?: string }[] }));

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: { user: { id: 'u1', name: 'ชัยพร ส.', role: 'NURSE', hospitalName: 'รพ.น้ำพอง', hospitalCode: '11000' } },
  }),
  signOut: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/hospital-maternity-ward' }));
const servedBuild = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('@/hooks/usePresenceHeartbeat', () => ({ usePresenceHeartbeat: () => servedBuild.value }));
vi.mock('@/config/build', async (original) => ({
  ...(await original<typeof import('@/config/build')>()),
  BUILD_ID: 'aaa1111',
}));
vi.mock('@/components/layout/StatusStrip', () => ({ StatusStrip: () => <div data-testid="strip" /> }));
vi.mock('@/components/dashboard/OnlineUsersBadge', () => ({ OnlineUsersBadge: () => null }));
vi.mock('@/components/calls/CallDirectoryButton', () => ({ CallDirectoryButton: () => null }));
vi.mock('@/components/layout/BreadcrumbContext', () => ({
  useBreadcrumbs: () => ({ breadcrumbs: crumbsMock.value, setBreadcrumbs: vi.fn() }),
}));

import { AppShell } from '@/components/layout/AppShell';

describe('AppShell', () => {
  beforeEach(() => {
    crumbsMock.value = [{ label: 'ห้องคลอด' }];
  });
  afterEach(() => {
    window.localStorage.clear();
    servedBuild.value = null;
  });

  it('tells of a new version inside the sticky header, so a scrolled page and the kiosk are both right', () => {
    servedBuild.value = 'bbb2222';
    const { container } = render(<AppShell variant="hospital">page</AppShell>);
    const header = container.querySelector('header.sticky') as HTMLElement;
    expect(within(header).getByRole('button', { name: 'โหลดหน้าใหม่' })).toBeInTheDocument();
  });

  it('kiosk contract: sidebar is <aside>, top bar is header.sticky, strip lives inside the header', () => {
    const { container } = render(<AppShell variant="hospital">page</AppShell>);
    expect(container.querySelector('aside')).not.toBeNull();
    const header = container.querySelector('header.sticky') as HTMLElement;
    expect(header).not.toBeNull();
    expect(within(header).getByTestId('strip')).toBeInTheDocument();
  });

  it('hospital variant nav: ward (current page) + profile', () => {
    render(<AppShell variant="hospital">page</AppShell>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/hospital-maternity-ward', '/profile']);
    expect(within(nav).getByRole('link', { name: /ห้องคลอด/ })).toHaveAttribute('aria-current', 'page');
  });

  it('every rail item shows its name: no icon-only state to decode', () => {
    render(<AppShell variant="provincial">page</AppShell>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    for (const label of ['แดชบอร์ด', 'ฝากครรภ์', 'โรงพยาบาล', 'ส่งต่อ', 'ห้องคลอด']) {
      expect(within(nav).getByText(label)).not.toHaveClass('sr-only');
    }
    expect(screen.queryByRole('button', { name: 'ย่อเมนู' })).toBeNull();
  });

  it('phone tabs: four pages plus a sheet that holds the rest', async () => {
    render(<AppShell variant="provincial">page</AppShell>);
    const tabs = screen.getByRole('navigation', { name: 'เมนูด้านล่าง' });
    expect(within(tabs).getAllByRole('link')).toHaveLength(4);
    await userEvent.click(within(tabs).getByRole('button', { name: 'เพิ่มเติม' }));
    const sheet = screen.getByRole('dialog', { name: 'เมนูเพิ่มเติม' });
    expect(within(sheet).getByRole('link', { name: 'ห้องคลอด' })).toHaveAttribute(
      'href',
      '/hospital-maternity-ward',
    );
    expect(within(sheet).getByRole('button', { name: 'ออกจากระบบ' })).toBeInTheDocument();
  });

  it('header shows breadcrumb, user identity and a logout button', () => {
    render(<AppShell variant="hospital">page</AppShell>);
    expect(screen.getByRole('navigation', { name: 'breadcrumb' })).toHaveTextContent('ห้องคลอด');
    expect(screen.getByText('ชัยพร ส.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ออกจากระบบ' })).toBeInTheDocument();
  });

  it('kiosk contract: the phone tabs carry the attribute the kiosk stylesheet hides', () => {
    render(<AppShell variant="hospital">page</AppShell>);
    expect(screen.getByRole('navigation', { name: 'เมนูด้านล่าง' })).toHaveAttribute('data-phone-tabs');
    const css = readFileSync('src/app/globals.css', 'utf8');
    expect(css).toMatch(/html\.kiosk-mode \[data-phone-tabs\] \{\s*display: none !important;/);
  });

  it('falls back to the active nav label when no page sets breadcrumbs', () => {
    crumbsMock.value = [];
    render(<AppShell variant="hospital">page</AppShell>);
    expect(screen.getByRole('navigation', { name: 'breadcrumb' })).toHaveTextContent('ห้องคลอด');
  });

  it('keeps the notification-settings link reachable for the provincial variant', () => {
    render(<AppShell variant="provincial">page</AppShell>);
    expect(screen.getByRole('link', { name: 'การตั้งค่าการแจ้งเตือน' })).toHaveAttribute('href', '/profile');
  });

  it('sheet: focus moves in on open, Escape closes it and returns focus to the button', async () => {
    render(<AppShell variant="hospital">page</AppShell>);
    const opener = screen.getByRole('button', { name: 'เพิ่มเติม' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'เมนูเพิ่มเติม' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
