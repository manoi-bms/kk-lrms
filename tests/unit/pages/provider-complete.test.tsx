// ProviderID landing page: pick a hospital, then a read-only session starts.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));
const auth = vi.hoisted(() => ({ signIn: vi.fn() }));
vi.mock('next-auth/react', () => ({ signIn: auth.signIn }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => nav.params,
}));
vi.mock('@/utils/bms-session-storage', () => ({
  removeSessionCookie: vi.fn(),
  removeMarketplaceToken: vi.fn(),
}));

import ProviderCompletePage from '@/app/provider/complete/page';

const org = (index: number, hnameTh: string) => ({
  index,
  hcode: `1100${index}`,
  hnameTh,
  hnameEng: '',
  position: 'พยาบาลวิชาชีพ',
  affiliation: '',
  province: 'ขอนแก่น',
  district: 'พล',
  isDirector: false,
  isHrAdmin: false,
});
const pending = (organizations: ReturnType<typeof org>[]) => ({
  user: { nameTh: 'ทดสอบ ระบบ', titleTh: 'นางสาว', providerId: 'P0001' },
  organizations,
});

function stubFetch(ok: boolean, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () => ({ ok, status: ok ? 200 : 404, json: async () => body }) as unknown as Response,
    ),
  );
}

beforeEach(() => {
  nav.params = new URLSearchParams({ token: 't1' });
  nav.replace.mockReset();
  auth.signIn.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => vi.unstubAllGlobals());

describe('ProviderID landing page', () => {
  it('an expired link says in Thai what happened and what to do, never the raw English', async () => {
    stubFetch(false, { error: 'session not found or expired' });
    render(<ProviderCompletePage />);
    expect(await screen.findByText(/หมดอายุ/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/session|expired/i);
    await userEvent.click(screen.getByRole('button', { name: 'กลับหน้าเข้าสู่ระบบ' }));
    expect(nav.replace).toHaveBeenCalledWith('/login');
  });

  it('several hospitals: the chosen one is signed in', async () => {
    stubFetch(true, pending([org(4, 'รพ.น้ำพอง'), org(5, 'รพ.ชนบท')]));
    render(<ProviderCompletePage />);
    await userEvent.click(await screen.findByRole('button', { name: /รพ\.ชนบท/ }));
    expect(auth.signIn).toHaveBeenCalledWith(
      'provider-id',
      expect.objectContaining({ token: 't1', organizationIndex: '5' }),
    );
    expect(nav.replace).toHaveBeenCalled();
  });

  it('one hospital: signs in without asking', async () => {
    stubFetch(true, pending([org(4, 'รพ.น้ำพอง')]));
    render(<ProviderCompletePage />);
    await vi.waitFor(() => expect(auth.signIn).toHaveBeenCalledTimes(1));
  });
});
