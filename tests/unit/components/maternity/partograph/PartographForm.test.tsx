/* @vitest-environment jsdom */
// Structural tests for the WHO-partograph SVG port of PartographRenderUnit.pas.
// Not pixel-perfect — they assert the strips are present, their labels match
// the Delphi render, and a handful of data-driven behaviours (FHR abnormal
// dot, cervix X mark, contraction strength color, BP arrow pair) render.
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PartographForm } from '@/components/maternity/partograph/PartographForm';
import type { PartographObservationDto } from '@/types/api';

const header = {
  an: 'AN1',
  hn: 'HN1',
  patientName: 'นางทดสอบ ระบบ',
  gpal: 'G2 P0 A0 L0',
  age: '30',
  admitAt: '2026-04-19T08:00:00',
};

function makeObs(overrides: Partial<PartographObservationDto> = {}): PartographObservationDto {
  return {
    id: '1',
    observeDatetime: '2026-04-19T08:00:00',
    hourNo: 1,
    fetalHeartRate: 140,
    amnioticFluid: 'Clear',
    amnioticTypeName: null,
    moulding: '0',
    cervicalDilationCm: 4,
    descentOfHead: '3/5',
    contractionPer10Min: 3,
    contractionDurationSec: 30,
    contractionStrength: 'Moderate',
    oxytocinUml: null,
    oxytocinDropsMin: null,
    drugsIvFluids: null,
    pulse: 80,
    bpSystolic: 120,
    bpDiastolic: 70,
    temperature: 37,
    urineVolumeMl: 200,
    urineProtein: 'negative',
    urineGlucose: 'negative',
    urineAcetone: 'negative',
    note: null,
    entryStaff: null,
    ...overrides,
  };
}

describe('PartographForm (SVG port of PartographRenderUnit)', () => {
  it('renders an SVG sized to the Delphi page (900 × 1300)', () => {
    render(<PartographForm header={header} observations={[]} alerts={[]} />);
    const svg = screen.getByTestId('partograph-form');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('viewBox')).toBe('0 0 900 1300');
  });

  it('renders the 20 vertical strips in Delphi order', () => {
    render(<PartographForm header={header} observations={[]} alerts={[]} />);
    // Header + CDSS banner + 18 data strips.
    for (const id of [
      'strip-header',
      'strip-cdss',
      'strip-fhr',
      'strip-liquor',
      'strip-moulding',
      'strip-cervix',
      'strip-descent',
      'strip-hours',
      'strip-time',
      'strip-contractions',
      'strip-oxy-u',
      'strip-oxy-d',
      'strip-drugs',
      'strip-pulse-bp',
      'strip-temp',
      'strip-urine-protein',
      'strip-urine-glucose',
      'strip-urine-ketone',
      'strip-urine-volume',
      'strip-staff',
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('header strip shows AN, HN, patient name, GPAL', () => {
    render(<PartographForm header={header} observations={[]} alerts={[]} />);
    const hdr = screen.getByTestId('strip-header');
    expect(hdr).toHaveTextContent('AN1');
    expect(hdr).toHaveTextContent('HN1');
    expect(hdr).toHaveTextContent('นางทดสอบ ระบบ');
    expect(hdr).toHaveTextContent('G2 P0 A0 L0');
  });

  it('cervix strip renders Alert and Action diagonal lines', () => {
    render(
      <PartographForm
        header={header}
        observations={[makeObs({ cervicalDilationCm: 4, hourNo: 1 })]}
        alerts={[]}
      />,
    );
    const cervix = screen.getByTestId('strip-cervix');
    expect(cervix.querySelector('[data-testid="cervix-alert-line"]')).not.toBeNull();
    expect(cervix.querySelector('[data-testid="cervix-action-line"]')).not.toBeNull();
  });

  describe('the alert line starts at hour 0 (owner, 2026-12-24)', () => {
    const strip = (id: string) => screen.getByTestId(id);
    const num = (el: Element | null, name: string) => Number(el?.getAttribute(name));
    const alertLine = () => strip('strip-cervix').querySelector('[data-testid="cervix-alert-line"]');
    /** Where the hours row prints a given hour. */
    const hourX = (hour: number) =>
      num(
        Array.from(strip('strip-hours').querySelectorAll('text')).find(
          (t) => t.textContent === String(hour) && t.getAttribute('text-anchor') === 'middle',
        ) ?? null,
        'x',
      );
    const show = (observations: PartographObservationDto[]) =>
      render(<PartographForm header={header} observations={observations} alerts={[]} />);

    it('counts the hours from 0', () => {
      show([]);
      expect(hourX(0)).toBeGreaterThan(0);
      expect(hourX(1) - hourX(0)).toBe(30);
      expect(hourX(24)).toBeNaN();
    });

    it('draws the axis of the cervix chart on hour 0, and starts the line there at 4 cm', () => {
      show([makeObs({ cervicalDilationCm: 4, hourNo: 1 })]);
      const plot = strip('strip-cervix').querySelector('[data-role="plot-area"]');
      expect(num(plot, 'x')).toBe(hourX(0));
      expect(num(alertLine(), 'x1')).toBe(hourX(0));
    });

    it('rises 1.2 cm an hour: 4 cm at hour 0, 10 cm at hour 5', () => {
      show([makeObs({ cervicalDilationCm: 4, hourNo: 1 })]);
      expect(num(alertLine(), 'x2')).toBeCloseTo(hourX(5));
      const action = strip('strip-cervix').querySelector('[data-testid="cervix-action-line"]');
      expect(num(action, 'x1')).toBeCloseTo(hourX(4));
      expect(num(action, 'x2')).toBeCloseTo(hourX(9));
    });

    it('shades the expected 1.2-1.5 cm an hour, and says so', () => {
      show([makeObs({ cervicalDilationCm: 4, hourNo: 1 })]);
      const band = strip('strip-cervix').querySelector('[data-testid="cervix-expected-band"]');
      const xs = (band?.getAttribute('points') ?? '').split(' ').map((p) => Number(p.split(',')[0]));
      expect(xs[0]).toBeCloseTo(hourX(0));
      expect(xs[1]).toBeCloseTo(hourX(4)); // 1.5 cm an hour
      expect(xs[2]).toBeCloseTo(hourX(5)); // 1.2 cm an hour
      expect(strip('strip-cervix')).toHaveTextContent('1.2–1.5 ซม./ชม.');
    });

    it('starts where active labour starts when she was first seen in the latent phase', () => {
      show([
        makeObs({ id: 'a', hourNo: 1, cervicalDilationCm: 2 }),
        makeObs({ id: 'b', hourNo: 4, cervicalDilationCm: 4 }),
      ]);
      expect(num(alertLine(), 'x1')).toBe(hourX(3));
      expect(strip('strip-cervix')).toHaveTextContent('LATENT PHASE');
    });

    it('draws no line while every reading is under 4 cm', () => {
      show([
        makeObs({ id: 'a', hourNo: 1, cervicalDilationCm: 2 }),
        makeObs({ id: 'b', hourNo: 5, cervicalDilationCm: 3 }),
      ]);
      expect(alertLine()).toBeNull();
      expect(strip('strip-cervix')).toHaveTextContent('LATENT PHASE');
      expect(strip('strip-cervix')).not.toHaveTextContent('ACTIVE PHASE');
      expect(strip('strip-cervix').querySelectorAll('[data-behind="true"]')).toHaveLength(0);
    });

    it('marks a reading behind the line, and never a full cervix', () => {
      show([
        makeObs({ id: 'a', hourNo: 1, cervicalDilationCm: 4 }),
        makeObs({ id: 'b', hourNo: 3, cervicalDilationCm: 6 }), // 6.4 expected
        makeObs({ id: 'c', hourNo: 9, cervicalDilationCm: 10 }),
      ]);
      const marks = Array.from(strip('strip-cervix').querySelectorAll('[data-role="cervix-x"]'));
      expect(marks.map((m) => m.getAttribute('data-behind'))).toEqual(['false', 'true', 'false']);
    });

    it('stops the line at the edge of the chart without bending it', () => {
      show([
        makeObs({ id: 'a', hourNo: 1, cervicalDilationCm: 2 }),
        makeObs({ id: 'b', hourNo: 22, cervicalDilationCm: 4 }),
      ]);
      const [x1, x2] = [num(alertLine(), 'x1'), num(alertLine(), 'x2')];
      const [y1, y2] = [num(alertLine(), 'y1'), num(alertLine(), 'y2')];
      const plot = strip('strip-cervix').querySelector('[data-role="plot-area"]');
      const cmPx = num(plot, 'height') / 9; // the scale runs from 1 to 10 cm
      expect(x2).toBeLessThanOrEqual(num(plot, 'x') + num(plot, 'width'));
      expect((y1 - y2) / cmPx).toBeCloseTo(((x2 - x1) / 30) * 1.2);
    });
  });

  it('cervix strip renders LATENT / ACTIVE phase labels', () => {
    render(<PartographForm header={header} observations={[]} alerts={[]} />);
    const cervix = screen.getByTestId('strip-cervix');
    // With no active-phase yet defined by data, only ACTIVE PHASE is guaranteed;
    // the LATENT label appears once a >=4cm observation arrives at hour>1.
    expect(cervix).toHaveTextContent('ACTIVE PHASE');
  });

  it('cervix renders an X mark per observation with dilation', () => {
    render(
      <PartographForm
        header={header}
        observations={[
          makeObs({ id: 'a', hourNo: 1, cervicalDilationCm: 4 }),
          makeObs({ id: 'b', hourNo: 2, cervicalDilationCm: 5 }),
        ]}
        alerts={[]}
      />,
    );
    const cervix = screen.getByTestId('strip-cervix');
    expect(cervix.querySelectorAll('[data-role="cervix-x"]').length).toBe(2);
  });

  it('contractions strip renders strength-colored cells', () => {
    render(
      <PartographForm
        header={header}
        observations={[
          makeObs({
            id: 'c1',
            hourNo: 1,
            contractionPer10Min: 3,
            contractionStrength: 'Strong',
          }),
        ]}
        alerts={[]}
      />,
    );
    const contr = screen.getByTestId('strip-contractions');
    const strongCells = contr.querySelectorAll('[data-strength="strong"]');
    expect(strongCells.length).toBe(3); // stacked 3 cells for 3 contractions/10min
  });

  it('pulse+BP strip plots pulse dots and BP arrows', () => {
    render(
      <PartographForm
        header={header}
        observations={[
          makeObs({ id: 'p1', hourNo: 1, pulse: 80, bpSystolic: 120, bpDiastolic: 70 }),
        ]}
        alerts={[]}
      />,
    );
    const strip = screen.getByTestId('strip-pulse-bp');
    expect(strip.querySelector('[data-role="pulse-dot"]')).not.toBeNull();
    expect(strip.querySelector('[data-role="bp-pair"]')).not.toBeNull();
  });

  it('FHR plots an abnormal-colored dot when the reading is outside 110–160', () => {
    render(
      <PartographForm
        header={header}
        observations={[makeObs({ id: 'f1', hourNo: 1, fetalHeartRate: 175 })]}
        alerts={[]}
      />,
    );
    const strip = screen.getByTestId('strip-fhr');
    const abnormal = strip.querySelector('[data-abnormal="true"]');
    expect(abnormal).not.toBeNull();
  });

  it('liquor cell shows "M" for meconium (Delphi AbbrevAmniotic)', () => {
    render(
      <PartographForm
        header={header}
        observations={[makeObs({ id: 'l1', hourNo: 1, amnioticFluid: 'Meconium' })]}
        alerts={[]}
      />,
    );
    const strip = screen.getByTestId('strip-liquor');
    expect(strip).toHaveTextContent('M');
  });

  it('CDSS banner never says normal when nothing has been recorded', () => {
    const { rerender } = render(<PartographForm header={header} observations={[]} alerts={[]} />);
    const banner = () => screen.getByTestId('strip-cdss');
    expect(banner()).toHaveTextContent('CDSS - ยังไม่มีข้อมูลให้ประเมิน');
    expect(banner()).not.toHaveTextContent('ปกติ');

    // A row with a time and a staff name but no reading is still nothing to judge.
    const blank = Object.fromEntries(Object.keys(makeObs()).map((k) => [k, null]));
    const empty = { ...makeObs(), ...blank, id: '1', observeDatetime: '2026-04-19T08:00:00', hourNo: 1, note: 'รับใหม่', entryStaff: 'n1' };
    rerender(<PartographForm header={header} observations={[empty]} alerts={[]} />);
    expect(banner()).toHaveTextContent('CDSS - ยังไม่มีข้อมูลให้ประเมิน');
  });

  it('CDSS banner says normal once there is a reading and no alert', () => {
    render(<PartographForm header={header} observations={[makeObs()]} alerts={[]} />);
    expect(screen.getByTestId('strip-cdss')).toHaveTextContent('CDSS - ผลตรวจอยู่ในเกณฑ์ปกติ');
  });

  it('CDSS banner shows the highest-severity headline when alerts fire', () => {
    render(
      <PartographForm
        header={header}
        observations={[]}
        alerts={[
          { severity: 'CRITICAL', section: 'FHR', obsIndex: 0, message: 'severe bradycardia' },
        ]}
      />,
    );
    const banner = screen.getByTestId('strip-cdss');
    expect(banner).toHaveTextContent(/ต้องประเมินด่วน/);
  });

  it('two temperatures in the same hour are both readable on separate baselines', () => {
    const { container } = render(
      <PartographForm
        header={header}
        alerts={[]}
        observations={[
          makeObs({ id: 't1', hourNo: 2, temperature: 36.8 }),
          makeObs({ id: 't2', hourNo: 2, temperature: 38.4, observeDatetime: '2026-04-19T09:30:00' }),
        ]}
      />,
    );
    const texts = Array.from(container.querySelectorAll('[data-testid="strip-temp"] text')).filter((t) =>
      /^3\d\.\d$/.test(t.textContent ?? ''),
    );
    expect(texts.map((t) => t.textContent).sort()).toEqual(['36.8', '38.4']);
    expect(new Set(texts.map((t) => t.getAttribute('y'))).size).toBe(2);
  });
});
