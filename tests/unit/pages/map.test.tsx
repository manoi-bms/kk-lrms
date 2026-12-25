// The province map page: where pregnant women live, and the labour wards.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MapPage from '@/app/(provincial)/map/page';
import type { PregnancyMapResponse } from '@/types/api';
import { makeHospital } from '../../helpers/dashboard-fixtures';

const h = vi.hoisted(() => ({ can3d: true, push: vi.fn(), search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  useSearchParams: () => new URLSearchParams(h.search),
  usePathname: () => '/map',
}));
vi.mock('@/hooks/useScene3d', () => ({ useScene3d: () => h.can3d }));
vi.mock('@/components/dashboard/province3d/ProvinceScene', () => ({
  ProvinceScene: ({ layer, selected, onSelect }: { layer: string; selected: string | null; onSelect: (t: object) => void }) => (
    <button type="button" data-testid="scene" data-layer={layer} data-selected={selected ?? ''}
      onClick={() => onSelect(layer === 'homes' ? { kind: 'area', id: '400102' } : { kind: 'hospital', id: '10670' })}
    />
  ),
}));
vi.mock('@/components/dashboard/ProvinceMap', () => ({ ProvinceMap: () => <div data-testid="street-hospitals" /> }));
vi.mock('@/components/map/AreaStreetMap', () => ({ AreaStreetMap: () => <div data-testid="street-homes" /> }));

const area = (code: string, name: string, total: number, over = {}) => ({
  code, name, districtName: 'เมืองขอนแก่น', total, hr3: 0, foreign: 0, ...over,
});
const map: PregnancyMapResponse = {
  provinceCode: '40',
  total: 100,
  areas: [area('400101', 'ในเมือง', 61), area('400102', 'สำราญ', 12, { hr3: 3, foreign: 2 })],
  outside: [{ code: '36', name: 'ชัยภูมิ', total: 24 }],
  unknown: 3,
  nationalities: [
    { code: '099', name: 'ไทย', total: 90 },
    { code: '056', name: 'ลาว', total: 4 },
    { code: null, name: 'ไม่มีข้อมูลสัญชาติ', total: 6 },
  ],
  updatedAt: '2026-12-25T00:00:00.000Z',
};

type Fetched = PregnancyMapResponse | Promise<never>;
function show(data: Fetched = map, dashboard?: Promise<never>) {
  const fetcher = vi.fn(async (url: string) =>
    url.startsWith('/api/journeys/map')
      ? data
      : (dashboard ?? { hospitals: [makeHospital({ hcode: '77777', name: 'รพ.ไม่ทราบที่' }), makeHospital()], referralRoutes: [], provinceCode: '40', updatedAt: map.updatedAt }),
  );
  render(
    <SWRConfig value={{ fetcher, provider: () => new Map(), dedupingInterval: 0 }}>
      <MapPage />
    </SWRConfig>,
  );
}

beforeEach(() => {
  Object.assign(h, { can3d: true, search: '' });
  h.push.mockClear();
});

describe('map page: where pregnant women live', () => {
  it('opens on that map and says how many women are on it', async () => {
    show();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'หญิงตั้งครรภ์ 73 ราย อยู่ใน 2 ตำบลของจังหวัด อีก 24 รายอยู่นอกจังหวัด และ 3 รายไม่มีที่อยู่',
    );
    expect(screen.getByTestId('scene')).toHaveAttribute('data-layer', 'homes');
    expect(screen.getByText(/อาจไม่ใช่ที่พักปัจจุบัน/)).toBeInTheDocument();
    expect(screen.getByText(/OpenGISData-Thailand/)).toBeInTheDocument();
  });

  it('a chosen sub-district shows its figures and opens its list', async () => {
    show();
    fireEvent.click(await screen.findByTestId('scene'));
    const card = screen.getByRole('region', { name: 'ต.สำราญ อ.เมืองขอนแก่น' });
    expect(card).toHaveTextContent(/HR3\s*3 ราย/);
    expect(card).toHaveTextContent(/ต่างชาติ\s*2 ราย/);
    expect(within(card).getByRole('link', { name: 'ดูรายชื่อ 12 ราย' })).toHaveAttribute('href', '/pregnancies?area=400102');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-selected', '400102');
  });

  it('the same figures can be read and chosen without the picture', async () => {
    show();
    const list = await screen.findByRole('list', { name: 'ตำบลที่มีหญิงตั้งครรภ์' });
    fireEvent.click(within(list).getByRole('button', { name: /ต\.ในเมือง.*61 ราย/ }));
    expect(screen.getByRole('region', { name: 'ต.ในเมือง อ.เมืองขอนแก่น' })).toBeInTheDocument();
  });

  it('links the women from other provinces and each nationality to their lists', async () => {
    show();
    expect(await screen.findByRole('link', { name: /จ\.ชัยภูมิ.*24 ราย/ })).toHaveAttribute('href', '/pregnancies?area=36');
    expect(screen.getByRole('link', { name: /^ลาว 4 ราย/ })).toHaveAttribute('href', '/pregnancies?nationality=056');
    expect(screen.getByRole('link', { name: /^ไม่มีข้อมูลสัญชาติ 6 ราย/ })).toHaveAttribute('href', '/pregnancies?nationality=unknown');
  });

  it('says that nationality is still to come when no hospital has sent it', async () => {
    show({ ...map, nationalities: [{ code: null, name: 'ไม่มีข้อมูลสัญชาติ', total: 100 }] });
    expect(await screen.findByText(/ยังไม่มีโรงพยาบาลส่งข้อมูลสัญชาติ/)).toBeInTheDocument();
  });
});

describe('map page: labour wards and street map', () => {
  it('waits for the labour wards instead of saying there are none', async () => {
    h.search = 'layer=labor';
    show(map, new Promise(() => {}));
    expect(await screen.findByText(/กำลังโหลดห้องคลอด/)).toBeInTheDocument();
    expect(screen.queryByText(/ยังไม่มีโรงพยาบาลในระบบ/)).toBeNull();
  });

  it('says so and offers a retry when the labour wards cannot be read', async () => {
    h.search = 'layer=labor';
    const failed = Promise.reject(new Error('offline'));
    failed.catch(() => {});
    show(map, failed);
    expect(await screen.findByText('ไม่สามารถโหลดข้อมูลห้องคลอดได้')).toBeInTheDocument();
    expect(screen.queryByText(/ยังไม่มีโรงพยาบาลในระบบ/)).toBeNull();
    expect(screen.getByRole('button', { name: /ลองใหม่/ })).toBeInTheDocument();
  });

  it('switches to the labour wards, where a hospital opens its page', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ห้องคลอด' }));
    const scene = screen.getByTestId('scene');
    expect(scene).toHaveAttribute('data-layer', 'labor');
    fireEvent.click(scene);
    expect(h.push).toHaveBeenCalledWith('/hospitals/10670');
    expect(screen.getByText(/ไม่มีพิกัดบนแผนที่.*รพ\.ไม่ทราบที่/)).toBeInTheDocument();
  });

  it('has a street map of both', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'แผนที่ถนน' }));
    expect(screen.getByTestId('street-homes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ห้องคลอด' }));
    expect(screen.getByTestId('street-hospitals')).toBeInTheDocument();
  });

  it('uses the street map, without offering 3D, where 3D cannot be drawn', async () => {
    h.can3d = false;
    show();
    expect(await screen.findByTestId('street-homes')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '3 มิติ' })).toBeNull();
  });
});
