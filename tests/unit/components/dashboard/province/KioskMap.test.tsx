import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KioskMap } from '@/components/dashboard/province/KioskMap';

const h = vi.hoisted(() => ({ can3d: true }));
vi.mock('@/hooks/useScene3d', () => ({ useScene3d: () => h.can3d }));
vi.mock('@/components/dashboard/province3d/ProvinceScene', () => ({
  ProvinceScene: ({ mode, drifting }: { mode: string; drifting: boolean }) => (
    <div data-testid="scene" data-mode={mode} data-drifting={String(drifting)} />
  ),
}));
vi.mock('@/components/dashboard/ProvinceMap', () => ({
  ProvinceMap: ({ mode }: { mode: string }) => <div data-testid="province-map" data-mode={mode} />,
}));

const props = { hospitals: [], routes: [], provinceCode: '40', selected: null, onSelect: vi.fn() };

describe('KioskMap', () => {
  beforeEach(() => {
    h.can3d = true;
  });

  it('is the dark 3D province, moving slowly', () => {
    render(<KioskMap {...props} />);
    expect(screen.getByTestId('scene')).toHaveAttribute('data-mode', 'kiosk');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-drifting', 'true');
  });

  it('is the flat map on a display that cannot draw 3D', () => {
    h.can3d = false;
    render(<KioskMap {...props} />);
    expect(screen.getByTestId('province-map')).toHaveAttribute('data-mode', 'kiosk');
  });
});
