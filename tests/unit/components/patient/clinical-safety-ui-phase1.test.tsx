/* @vitest-environment jsdom */
// Phase 1 Clinical Safety UI tests (P0-7):
// - VitalsCard strict upper bounds (SBP 140/160, DBP 90/110, PPH 500/1000)
// - CpdFactorsCard aligned with CPD_FACTOR_WEIGHTS
// - PatientHeader & StickyPatientHeader distinct Thai labels for TRANSFERRED / DISCHARGED
// - HospitalConsolePage CPD score (no '%' suffix, CPD↑ chip fires at isHighRisk >= 10)
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import { Suspense, useRef } from 'react';
import { SWRConfig } from 'swr';
import { VitalsCard } from '@/components/patient/detail/VitalsCard';
import { CpdFactorsCard } from '@/components/patient/detail/CpdFactorsCard';
import { PatientHeader } from '@/components/patient/PatientHeader';
import { StickyPatientHeader } from '@/components/patient/StickyPatientHeader';
import { makeLatest } from '../../../helpers/dashboard-fixtures';
import HospitalConsolePage from '@/app/(provincial)/hospitals/[hcode]/page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ hcode: '10670' }),
  usePathname: () => '/hospitals/10670',
}));

const NOW = new Date().toISOString();

describe('P0-7 UI: VitalsCard clinical boundary thresholds', () => {
  const tile = (label: string) =>
    screen.getByText(label).closest('[data-vital-tile]') as HTMLElement;

  it('classifies BP 140/90 as warning (เฝ้าระวัง), NEVER normal', () => {
    render(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[
          { measuredAt: NOW, maternalHr: 80, fetalHr: '140', sbp: 140, dbp: 90, pphAmountMl: 200 },
        ]}
      />,
    );
    expect(within(tile('ความดันโลหิต')).getByText('เฝ้าระวัง')).toBeInTheDocument();
  });

  it('classifies BP 160/95 and 130/110 as critical (ผิดปกติ)', () => {
    const { rerender } = render(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[
          { measuredAt: NOW, maternalHr: 80, fetalHr: '140', sbp: 160, dbp: 95, pphAmountMl: null },
        ]}
      />,
    );
    expect(within(tile('ความดันโลหิต')).getByText('ผิดปกติ')).toBeInTheDocument();
    expect(screen.getByText('ผิดปกติ 1 รายการ')).toBeInTheDocument();

    rerender(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[
          {
            measuredAt: NOW,
            maternalHr: 80,
            fetalHr: '140',
            sbp: 130,
            dbp: 110,
            pphAmountMl: null,
          },
        ]}
      />,
    );
    expect(within(tile('ความดันโลหิต')).getByText('ผิดปกติ')).toBeInTheDocument();
  });

  it('classifies PPH 500 ml as warning and PPH 1000 ml as critical (matches "< 500 ml" caption)', () => {
    const { rerender } = render(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[
          { measuredAt: NOW, maternalHr: 80, fetalHr: '140', sbp: 120, dbp: 80, pphAmountMl: 500 },
        ]}
      />,
    );
    expect(within(tile('เลือดออกหลังคลอด')).getByText('เฝ้าระวัง')).toBeInTheDocument();

    rerender(
      <VitalsCard
        laborStatus="ACTIVE"
        vitals={[
          { measuredAt: NOW, maternalHr: 80, fetalHr: '140', sbp: 120, dbp: 80, pphAmountMl: 1000 },
        ]}
      />,
    );
    expect(within(tile('เลือดออกหลังคลอด')).getByText('ผิดปกติ')).toBeInTheDocument();
    expect(screen.getByText('ผิดปกติ 1 รายการ')).toBeInTheDocument();
  });
});

describe('P0-7 UI: CpdFactorsCard thresholds aligned with CPD_FACTOR_WEIGHTS', () => {
  const tileFor = (label: string) =>
    screen.getByRole('rowheader', { name: label }).closest('tr') as HTMLElement;
  const base = {
    gravida: 2,
    gaWeeks: 39,
    gaDay: 0,
    ancCount: 8,
    weightKg: null,
    weightDiffKg: 12,
    prePregnancyWeightKg: null,
  };

  it('flags height 148 (<150), fundal 37 (>36), US weight 3600 (>3500), and Hct 29 (<30) as abnormal (ผิดปกติ)', () => {
    render(
      <CpdFactorsCard
        cpd={null}
        values={{ ...base, heightCm: 148, fundalHeightCm: 37, usWeightG: 3600, hematocritPct: 29 }}
      />,
    );
    expect(within(tileFor('ส่วนสูง (ซม.)')).getByText('ผิดปกติ')).toBeInTheDocument();
    expect(within(tileFor('ยอดมดลูก (ซม.)')).getByText('ผิดปกติ')).toBeInTheDocument();
    expect(within(tileFor('น้ำหนักเด็ก U/S (กรัม)')).getByText('ผิดปกติ')).toBeInTheDocument();
    expect(within(tileFor('Hematocrit (%)')).getByText('ผิดปกติ')).toBeInTheDocument();
  });

  it('flags height 152 (<155), fundal 35 (>34), US weight 3200 (>3000) as borderline (เฝ้าระวัง)', () => {
    render(
      <CpdFactorsCard
        cpd={null}
        values={{ ...base, heightCm: 152, fundalHeightCm: 35, usWeightG: 3200, hematocritPct: 36 }}
      />,
    );
    expect(within(tileFor('ส่วนสูง (ซม.)')).getByText('เฝ้าระวัง')).toBeInTheDocument();
    expect(within(tileFor('ยอดมดลูก (ซม.)')).getByText('เฝ้าระวัง')).toBeInTheDocument();
    expect(within(tileFor('น้ำหนักเด็ก U/S (กรัม)')).getByText('เฝ้าระวัง')).toBeInTheDocument();
  });
});

describe('P0-7 UI: PatientHeader & StickyPatientHeader distinct laborStatus labels', () => {
  const patient = {
    hn: '12345',
    an: 'AN-1',
    name: 'นาง ทดสอบ ใจดี',
    age: 28,
    gravida: null,
    para: null,
    abortion: null,
    livingChildren: null,
    syncedAt: NOW,
    hospital: { name: 'รพ.ขอนแก่น' },
  };

  it('renders ส่งต่อแล้ว for TRANSFERRED and จำหน่ายแล้ว for DISCHARGED (never คลอดแล้ว)', () => {
    const { rerender } = render(
      <PatientHeader patient={{ ...patient, laborStatus: 'TRANSFERRED' }} />,
    );
    expect(screen.getByText('ส่งต่อแล้ว')).toBeInTheDocument();
    expect(screen.queryByText('คลอดแล้ว')).toBeNull();

    rerender(<PatientHeader patient={{ ...patient, laborStatus: 'DISCHARGED' }} />);
    expect(screen.getByText('จำหน่ายแล้ว')).toBeInTheDocument();
    expect(screen.queryByText('คลอดแล้ว')).toBeNull();
  });

  it('renders จำหน่ายแล้ว in StickyPatientHeader for DISCHARGED', () => {
    let fire: (e: Array<{ isIntersecting: boolean }>) => void = () => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof fire) {
          fire = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    function Harness() {
      const ref = useRef<HTMLDivElement>(null);
      return (
        <>
          <div ref={ref} />
          <StickyPatientHeader
            name="x"
            hn="1"
            an="AN-1"
            laborStatus="DISCHARGED"
            hospitalName="รพ.ขอนแก่น"
            mainHeaderRef={ref}
          />
        </>
      );
    }
    try {
      render(<Harness />);
      act(() => fire([{ isIntersecting: false }]));
      expect(screen.getByText('จำหน่ายแล้ว')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('P0-7 UI: HospitalConsolePage CPD score format and CPD↑ chip', () => {
  it('renders CPD score without "%" suffix and shows CPD↑ concern chip for cpd_score >= 10', async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes('/patients?')) {
        return {
          hospital: {
            name: 'รพ.ขอนแก่น',
            level: 'A_S',
            connectionStatus: 'ONLINE',
            lastSyncAt: NOW,
          },
          patients: [
            {
              id: 'p1',
              hn: 'HN1',
              an: 'AN1',
              name: 'นาง สายฝน อุ่นเรือน',
              age: 28,
              gravida: 1,
              ga_weeks: 40,
              anc_count: 2,
              admit_date: NOW,
              labor_status: 'ACTIVE',
              cpd_score: 11.5,
              cpd_risk_level: 'HIGH',
              latest: makeLatest(
                { sbp: 120, dbp: 80, maternalHr: 88, fetalHr: '140', cervixCm: 5 },
                NOW,
              ),
              partograph_alert_count: 0,
            },
          ],
          pagination: { total: 1 },
          partographAudit: null,
        };
      }
      if (url.includes('/journeys?stage=PREGNANCY')) {
        return {
          journeys: [],
          pagination: { total: 0, page: 1, perPage: 1000, totalPages: 1 },
          counts: { low: 0, hr1: 0, hr2: 0, hr3: 0, total: 0 },
        };
      }
      if (url.includes('/incoming-pregnancies')) {
        return {
          hubHcode: '10670',
          minGaWeeks: 34,
          count: 0,
          byTrigger: { ga: 0, fw: 0, risk: 0 },
          items: [],
        };
      }
      return { journey: null };
    });

    await act(async () => {
      render(
        <SWRConfig
          value={{
            fetcher,
            provider: () => new Map(),
            dedupingInterval: 0,
            shouldRetryOnError: false,
          }}
        >
          <Suspense fallback={null}>
            <HospitalConsolePage params={Promise.resolve({ hcode: '10670' })} />
          </Suspense>
        </SWRConfig>,
      );
    });

    await screen.findByRole('heading', { level: 1, name: /^รพ.ขอนแก่น/ });
    expect(document.body.textContent).not.toContain('11.5%');
    expect(document.querySelectorAll('[data-risk="HIGH"]').length).toBeGreaterThan(0);
  });
});
