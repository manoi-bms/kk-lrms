import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProvinceScene, type ProvinceSceneProps } from '@/components/dashboard/province3d/ProvinceScene';
import type { SceneData, SceneOptions, SceneTarget } from '@/lib/province3d/scene';
import { makeHospital } from '../../../../helpers/dashboard-fixtures';

const h = vi.hoisted(() => ({
  shown: [] as unknown[],
  options: null as unknown,
  under: null as unknown,
  context: {} as object | null,
  disposed: 0,
  failed: 0,
}));

vi.mock('@/lib/province3d/scene', () => ({
  openContext: () => h.context,
  ProvinceScene: class {
    constructor(_canvas: unknown, _context: unknown, options: unknown) {
      h.options = options;
    }
    show(data: unknown) {
      h.shown.push(data);
    }
    resize() {}
    setActive() {}
    resetView() {}
    zoomBy() {}
    pick() {
      return h.under;
    }
    screenPoint({ id }: { id: string }) {
      return { x: 200 + (Number(id) % 7) * 100, y: 150 };
    }
    dispose() {
      h.disposed += 1;
    }
  },
}));
vi.mock('@/lib/province3d/support', () => ({
  markScene3dFailed: () => (h.failed += 1),
}));

const square = (code: string, name: string, x: number) => ({
  type: 'Feature',
  properties: { code, name, district: 'เมืองขอนแก่น' },
  geometry: {
    type: 'Polygon',
    coordinates: [[[x, 16], [x + 0.1, 16], [x + 0.1, 16.1], [x, 16.1], [x, 16]]],
  },
});
const shapes = {
  source: 'test',
  tambons: { type: 'FeatureCollection', features: [square('400101', 'ในเมือง', 102.8), square('400102', 'สำราญ', 102.9)] },
  amphoe: { type: 'FeatureCollection', features: [square('4001', 'เมืองขอนแก่น', 102.8)] },
};

const props: ProvinceSceneProps = {
  provinceCode: '40',
  layer: 'labor',
  hospitals: [
    makeHospital({ hcode: '10670', name: 'รพ.ขอนแก่น', counts: { low: 1, medium: 1, high: 1, total: 3 } }),
    makeHospital({ hcode: '10998', name: 'รพ.ชุมแพ', counts: { low: 0, medium: 0, high: 0, total: 0 } }),
  ],
  routes: [{ from: '10998', to: '10670', count: 2 }],
  areas: [{ code: '400101', name: 'ในเมือง', districtName: 'เมืองขอนแก่น', total: 61, hr3: 4, foreign: 2 }],
  onSelect: vi.fn(),
};

async function show(over: Partial<ProvinceSceneProps> = {}) {
  const view = render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ProvinceScene {...props} {...over} />
    </SWRConfig>,
  );
  await waitFor(() => expect(h.shown.length).toBeGreaterThan(0));
  act(() => (h.options as SceneOptions).onFrame());
  return view;
}
const lastShown = () => h.shown.at(-1) as SceneData;

beforeEach(() => {
  Object.assign(h, { shown: [], options: null, under: null, context: {}, disposed: 0, failed: 0 });
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(shapes))));
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  // jsdom does no layout: give the picture and its labels a size.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(24);
});

describe('ProvinceScene: women in labour', () => {
  it('gives each hospital its count, its risk colour and its routes', async () => {
    await show();
    const data = lastShown();
    expect(data.layer).toBe('labor');
    expect(data.hospitals.map(({ hcode, count, isHigh }) => ({ hcode, count, isHigh }))).toEqual([
      { hcode: '10670', count: 3, isHigh: true },
      { hcode: '10998', count: 0, isHigh: false },
    ]);
    expect(data.routes).toEqual(props.routes);
  });

  it('names the hospitals with women in labour, and each name opens that hospital', async () => {
    await show();
    const button = screen.getByRole('button', { name: /รพ\.ขอนแก่น.*3 ราย/ });
    expect(screen.queryByRole('button', { name: /รพ\.ชุมแพ/ })).toBeNull();
    fireEvent.click(button);
    expect(props.onSelect).toHaveBeenCalledWith({ kind: 'hospital', id: '10670' });
  });

  it('shows what is under the pointer, and opens it on a click but not after a drag', async () => {
    const { container } = await show();
    const canvas = container.querySelector('canvas')!;
    h.under = { kind: 'hospital', id: '10998' } satisfies SceneTarget;
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 50, pointerType: 'mouse' });
    expect(await screen.findByRole('tooltip')).toHaveTextContent('รพ.ชุมแพ');

    fireEvent.pointerDown(canvas, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { clientX: 120, clientY: 50 });
    expect(props.onSelect).not.toHaveBeenCalled();
    fireEvent.pointerDown(canvas, { clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { clientX: 51, clientY: 50 });
    expect(props.onSelect).toHaveBeenCalledWith({ kind: 'hospital', id: '10998' });
  });
});

describe('ProvinceScene: where pregnant women live', () => {
  it('raises the sub-districts and names the busiest', async () => {
    await show({ layer: 'homes' });
    expect(lastShown().homes.get('400101')).toBe(61);
    expect(screen.getByRole('button', { name: /ต\.ในเมือง.*61 ราย/ })).toBeInTheDocument();
  });

  it('a sub-district nobody was counted in says so', async () => {
    const { container } = await show({ layer: 'homes' });
    h.under = { kind: 'area', id: '400102' } satisfies SceneTarget;
    fireEvent.pointerMove(container.querySelector('canvas')!, { clientX: 50, clientY: 50, pointerType: 'mouse' });
    const tooltip = await screen.findByRole('tooltip');
    expect(within(tooltip).getByText('ต.สำราญ')).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('ไม่มีหญิงตั้งครรภ์ในทะเบียน');
  });

  it('does not say that nobody lives there while the figures are missing', async () => {
    const { container } = await show({ layer: 'homes', areas: null });
    h.under = { kind: 'area', id: '400102' } satisfies SceneTarget;
    fireEvent.pointerMove(container.querySelector('canvas')!, { clientX: 50, clientY: 50, pointerType: 'mouse' });
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip).toHaveTextContent('ยังไม่ได้ข้อมูล');
    expect(tooltip).not.toHaveTextContent('ไม่มีหญิงตั้งครรภ์');
  });
});

describe('ProvinceScene when it cannot draw', () => {
  it('reports it, so the page can show something else', async () => {
    h.context = null;
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <ProvinceScene {...props} />
      </SWRConfig>,
    );
    await waitFor(() => expect(h.failed).toBe(1));
  });

  it('reports it when the shapes do not load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    render(
      <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
        <ProvinceScene {...props} />
      </SWRConfig>,
    );
    await waitFor(() => expect(h.failed).toBe(1));
  });

  it('frees the graphics memory when it leaves the page', async () => {
    const { unmount } = await show();
    unmount();
    expect(h.disposed).toBe(1);
  });
});
