// tests/unit/pages/hospital-console.test.tsx
// Hospital console — characterization (written before the UI sub-project 4
// re-chrome) + redesign assertions. KPIs must come from server aggregates
// (pagination.total / counts / incoming count), rows must navigate, and a
// failing feed must show its banner without hiding the other registry.
import { ANC_LAB_SEROLOGY_WITHHELD_LABEL } from '@/config/anc-lab-display';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Suspense } from 'react';
import { SWRConfig } from 'swr';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { makeLatest } from '../../helpers/dashboard-fixtures';
import HospitalConsolePage from '@/app/(provincial)/hospitals/[hcode]/page';

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ hcode: '10670' }),
  usePathname: () => '/hospitals/10670',
}));

const H = 3600_000;
const D = 24 * H;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const ahead = (ms: number) => new Date(Date.now() + ms).toISOString();

function labor() {
  return {
    hospital: {
      name: 'รพ.ขอนแก่น',
      level: 'A_S',
      connectionStatus: 'ONLINE',
      lastSyncAt: ago(5 * 60_000),
    },
    patients: [
      {
        id: 'p1',
        hn: 'HN1',
        an: 'AN1',
        name: 'นาง สายฝน อุ่นเรือน',
        age: 28,
        gravida: 2,
        ga_weeks: 39,
        anc_count: 8,
        admit_date: ago(5 * H),
        labor_status: 'ACTIVE',
        cpd_score: 11,
        cpd_risk_level: 'HIGH',
        latest: makeLatest(
          { sbp: 165, dbp: 100, maternalHr: 90, fetalHr: '150', cervixCm: 9 },
          ago(20 * 60_000),
        ),
        partograph_alert_count: 1,
      },
      {
        id: 'p2',
        hn: 'HN2',
        an: 'AN2',
        name: 'นาง มะลิ ทองคำ',
        age: 31,
        gravida: 1,
        ga_weeks: 38,
        anc_count: 6,
        admit_date: ago(2 * H),
        labor_status: 'ACTIVE',
        cpd_score: 3,
        cpd_risk_level: 'LOW',
        latest: makeLatest({ cervixCm: 4 }, ago(20 * 60_000)),
        partograph_alert_count: 1,
      },
    ],
    pagination: { total: 42 },
    partographAudit: null,
  };
}

function anc() {
  const base = {
    careStage: 'PREGNANCY',
    lmp: null,
    registeredAt: ago(100 * D),
    hospitalName: 'รพ.ขอนแก่น',
    hcode: '10670',
  };
  return {
    journeys: [
      {
        ...base,
        id: 'j1',
        hn: 'HN11',
        name: 'นาง จันทร์ ดีใจ',
        age: 25,
        gravida: 1,
        para: 0,
        gaWeeks: 39,
        edc: ahead(3 * D),
        ancRiskLevel: 'HR3',
        ancVisitCount: 7,
        lastAncDate: ago(20 * D),
      },
      {
        ...base,
        id: 'j2',
        hn: 'HN12',
        name: 'นาง ดาว สว่าง',
        age: 30,
        gravida: 2,
        para: 1,
        gaWeeks: 20,
        edc: ahead(140 * D),
        ancRiskLevel: 'LOW',
        ancVisitCount: 3,
        lastAncDate: ago(2 * D),
      },
    ],
    pagination: { total: 435, page: 1, perPage: 1000, totalPages: 1 },
    counts: { low: 300, hr1: 60, hr2: 40, hr3: 35, total: 435 },
  };
}

function incoming() {
  return {
    hubHcode: '10670',
    minGaWeeks: 34,
    count: 7,
    byTrigger: { ga: 5, fw: 1, risk: 1 },
    items: [],
  };
}

async function renderConsole(
  opts: { laborFails?: boolean; journeyDetail?: unknown; labor?: unknown; anc?: unknown } = {},
) {
  const fetcher = vi.fn(async (url: string) => {
    if (url.includes('/patients?')) {
      if (opts.laborFails) throw new Error('labor feed down');
      return opts.labor ?? labor();
    }
    if (url.includes('/journeys?stage=PREGNANCY')) return opts.anc ?? anc();
    if (url.includes('/incoming-pregnancies')) return incoming();
    if (url.startsWith('/api/journeys/')) return opts.journeyDetail ?? { journey: null };
    throw new Error(`unexpected fetch ${url}`);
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
  return { fetcher };
}

describe('HospitalConsolePage — characterization', () => {
  it('titles the page with the hospital name', async () => {
    await renderConsole();
    expect(
      await screen.findByRole('heading', { level: 1, name: /^รพ.ขอนแก่น/ }),
    ).toBeInTheDocument();
  });

  it('ward census, registry size and refer-in come from server aggregates, not the 2 fetched rows', async () => {
    await renderConsole();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByText('42').length).toBeGreaterThan(0); // pagination.total, not 2
    expect(screen.getAllByText('435').length).toBeGreaterThan(0); // pagination.total, not 2
    expect(screen.getAllByText('35').length).toBeGreaterThan(0); // counts.hr3
    expect(screen.getAllByText('7').length).toBeGreaterThan(0); // incoming count
  });

  it('a labour row is a link to the patient page', async () => {
    await renderConsole();
    expect(await screen.findByRole('link', { name: /นาง มะลิ/ })).toHaveAttribute(
      'href',
      '/patients/10670-AN2',
    );
  });

  it('opens with how many are in labour and how many have an alarm', async () => {
    await renderConsole();
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent('รพ.ขอนแก่น ผู้คลอด 42 ราย มีสัญญาณเตือน 1 ราย');
    expect(h1.querySelector('[data-tone]')).toHaveAttribute('data-tone', 'urgent');
  });

  it('shows each reading with its age, and says when readings are missing', async () => {
    await renderConsole();
    const row = await screen.findByRole('link', { name: /สายฝน/ });
    fireEvent.mouseEnter(row);
    const fact = (label: string) =>
      screen
        .getAllByText(label)
        .map((e) => e.closest('[data-fact]'))
        .find(Boolean);
    expect(fact('ความดัน')).toHaveTextContent('165/100');
    expect(fact('ความดัน')).toHaveTextContent('สูงมาก 20 นาทีก่อน');
    expect(fact('ปากมดลูก')).toHaveTextContent('20 นาทีก่อน');
    // The fixture carries no maternal watch, as when it failed to load.
    expect(screen.getByText(/ไม่ได้แปลว่าปกติ/)).toBeInTheDocument();
  });

  it('hovering or focusing a row previews it without moving the page', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      await renderConsole();
      const row = await screen.findByRole('link', { name: /นาง มะลิ/ });
      const preview = screen.getByRole('region', { name: 'ข้อมูลสรุป' });
      expect(within(preview).getByText(/นาง สายฝน/)).toBeInTheDocument();
      fireEvent.focus(row);
      expect(within(preview).getByText(/นาง มะลิ/)).toBeInTheDocument();
      expect(row).toHaveAttribute('data-selected', 'true');
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('the ANC register lists pregnancies and a row is a link to the journey', async () => {
    await renderConsole();
    fireEvent.click(await screen.findByRole('button', { name: /^ทะเบียนฝากครรภ์/ }));
    expect(await screen.findByRole('link', { name: /นาง ดาว/ })).toHaveAttribute(
      'href',
      '/pregnancies/j2',
    );
  });

  it('a failing labour feed shows its banner and keeps the ANC registry', async () => {
    await renderConsole({ laborFails: true });
    expect(await screen.findByText(/โหลดข้อมูลห้องคลอดไม่สำเร็จ/)).toBeInTheDocument();
    expect(screen.getAllByText('435').length).toBeGreaterThan(0);
  });
});

describe('HospitalConsolePage — sub-project 4 chrome', () => {
  it('KPI tiles in Thai with server-aggregate values', async () => {
    await renderConsole();
    // The value node also carries the unit ("42ราย"); the figure is its leading digits.
    const v = async (id: string) =>
      (await screen.findByTestId(id))
        .querySelector('[data-kpi-value]')!
        .textContent!.match(/^[\d,]+/)![0];
    expect(await v('kpi-labor-total')).toBe('42');
    expect(await v('kpi-labor-alarms')).toBe('1'); // p1 BP 165/100
    expect(await v('kpi-labor-second-stage')).toBe('1'); // p1 cervix 9 cm, active
    expect(await v('kpi-anc-total')).toBe('435');
    expect(await v('risk-HR3')).toBe('35');
    expect(await v('kpi-anc-overdue')).toBe('1'); // j1 last ANC 20 days ago
    expect(await v('kpi-anc-due-week')).toBe('1'); // j1 EDC in 3 days
    expect(await v('kpi-refer-in')).toBe('7');
    expect(screen.getByTestId('kpi-anc-overdue')).toHaveTextContent(
      `ห่างนัด ANC ≥ ${HOSPITAL_CONSOLE.ancOverdueAfterDays} วัน`,
    );
    expect(screen.getByTestId('kpi-refer-in')).toHaveTextContent(
      `GA ≥ ${HOSPITAL_CONSOLE.referInMinGaWeeks} สัปดาห์`,
    );
  });

  it('Thai header, back link, tabs and group labels; no English chrome and no zoom', async () => {
    await renderConsole();
    await screen.findByRole('heading', { level: 1, name: /^รพ.ขอนแก่น/ });
    expect(screen.getByRole('link', { name: /รายชื่อโรงพยาบาล/ })).toHaveAttribute(
      'href',
      '/hospitals',
    );
    expect(screen.getByRole('button', { name: /^ห้องคลอด/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('region', { name: 'รายชื่อผู้คลอด' })).toHaveTextContent('สัญญาณเตือนขึ้นก่อน');
    for (const en of [
      'MISSION CONSOLE',
      'PROVINCIAL REGISTRY',
      'ON FLOOR',
      '2ND STAGE',
      'LABOR WARD',
      'ANC REGISTRY',
      'ALL PATIENTS',
      'SELECT A PATIENT',
      'REFER-IN',
      '3RD TRIMESTER',
    ]) {
      expect(screen.queryByText(new RegExp(en))).toBeNull();
    }
    expect(document.querySelector('[style*="zoom"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^ทะเบียนฝากครรภ์/ }));
    expect(await screen.findByText(/ไตรมาสที่ 3/)).toBeInTheDocument();
  });

  it('the refer-in pipeline is a section card', async () => {
    await renderConsole();
    expect(await screen.findByRole('region', { name: /ผู้คลอดที่จะส่งต่อมา/ })).toBeInTheDocument();
  });
});

describe('HospitalConsolePage — nurse-facing labels are Thai', () => {
  // Clinical abbreviations nurses use (BP, FHR, CPD, ANC, GA, AN, HN) stay; plain English words go.
  const BANNED = [
    'NO PARTO',
    'CERVIX',
    'PARTOGRAPH QUALITY',
    'STAGE / PROGRESS',
    'severe-PE',
    'borderline',
    'tachy',
    'brady',
    'ADMIT',
    'VISITS',
    'LAST ANC',
    'on track',
    'LAB SNAPSHOT',
    'RISK RULES',
    'TIMELINE',
    '\\d+h admit',
  ];

  async function openFirstLabourPreview() {
    await renderConsole();
    await screen.findByRole('heading', { level: 1, name: /^รพ.ขอนแก่น/ });
    fireEvent.mouseEnter(await screen.findByRole('link', { name: /นาง สายฝน/ }));
  }

  it('labour roster, concern chips and preview use Thai labels', async () => {
    await openFirstLabourPreview();
    const text = document.body.textContent ?? '';
    for (const en of BANNED) expect(text).not.toMatch(new RegExp(en));
    expect(text).toContain('ปากมดลูก');
    expect(text).toContain('ความดันสูงมาก 165/100'); // words and the reading, not "BP↑↑"
    expect(text).toContain('CPD'); // clinical abbreviation nurses use
    expect(text).not.toMatch(/\d+y|\d+w\b|\d+h\b|↑|↯/);
  });

  it('the ANC registry rows use Thai column labels', async () => {
    await renderConsole();
    fireEvent.click(await screen.findByRole('button', { name: /^ทะเบียนฝากครรภ์/ }));
    await screen.findByRole('link', { name: /นาง ดาว/ });
    const text = document.body.textContent ?? '';
    for (const en of BANNED) expect(text).not.toMatch(new RegExp(en));
  });
});

describe('HospitalConsolePage: ANC preview lab cells', () => {
  async function previewLabs(
    journey: Record<string, unknown>,
    detail: Record<string, unknown> = {},
  ) {
    const j = anc().journeys[1];
    await renderConsole({
      journeyDetail: {
        journey: { ...j, ...journey },
        ancVisits: [],
        ancRisks: [],
        referrals: [],
        newborns: [],
        ...detail,
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /^ทะเบียนฝากครรภ์/ }));
    fireEvent.mouseEnter(await screen.findByRole('link', { name: /นาง ดาว/ }));
    await screen.findByText('ผลตรวจล่าสุด');
  }
  const cell = (label: string) => screen.getByText(label).closest('[data-fact]') as HTMLElement;
  const isRed = (label: string) => cell(label).dataset.tone === 'danger';

  it.each([['VDRL'], ['HIV']])('marks a withheld %s cell restricted, not blank', async (label) => {
    await previewLabs({ vdrlResult: null, hivResult: null }, { serologyWithheld: true });
    expect(cell(label)).toHaveTextContent(ANC_LAB_SEROLOGY_WITHHELD_LABEL);
    expect(isRed(label)).toBe(false);
  });

  it.each([
    ['HBsAg', { hbsagResult: 'POS' }],
    ['VDRL', { vdrlResult: 'POS' }],
    ['HIV', { hivResult: 'POS' }],
    ['DCIP', { dcipResult: 'POS' }],
  ])('marks a positive %s red, as the journey page does', async (label, journey) => {
    await previewLabs(journey);
    expect(isRed(label)).toBe(true);
  });

  it.each([
    ['VDRL', { vdrlResult: 'Positive' }, true],
    ['VDRL', { vdrlResult: 'Reactive' }, true],
    ['VDRL', { vdrlResult: 'neg' }, false],
    ['VDRL', { vdrlResult: 'Non-reactive' }, false],
    ['VDRL', { vdrlResult: '-' }, false],
    ['VDRL', { vdrlResult: '1:8' }, false],
    ['HIV', { hivResult: 'Positive' }, true],
    ['HIV', { hivResult: 'Reactive' }, true],
    ['HIV', { hivResult: 'neg' }, false],
    ['HIV', { hivResult: 'Non-reactive' }, false],
    ['HIV', { hivResult: '-' }, false],
  ])('reads free text on the %s cell: %j red=%s', async (label, journey, red) => {
    await previewLabs(journey);
    expect(isRed(label)).toBe(red);
  });

  it('marks Rh negative red', async () => {
    await previewLabs({ bloodGroup: 'O', rhFactor: 'NEG' });
    expect(cell('หมู่เลือด')).toHaveTextContent('O Rh-');
    expect(isRed('หมู่เลือด')).toBe(true);
  });

  it('leaves a negative result uncoloured', async () => {
    await previewLabs({ hbsagResult: 'NEG', bloodGroup: 'O', rhFactor: 'POS' });
    expect(isRed('HBsAg')).toBe(false);
    expect(isRed('หมู่เลือด')).toBe(false);
  });
});

describe('HospitalConsolePage: partograph charting', () => {
  const audit = {
    windowDays: 30,
    laborRecent: 5,
    withPartograph: 2,
    admissions: [
      {
        an: 'AN7',
        name: 'นาง ก ข',
        admitDate: ago(3 * D),
        laborStatus: 'ACTIVE',
        observationCount: 0,
        lastObservedAt: null,
      },
    ],
  };

  it('says how many are charted once, and keeps the names of the rest folded away', async () => {
    await renderConsole({ labor: { ...labor(), partographAudit: audit } });
    const panel = await screen.findByRole('region', { name: 'การบันทึกพาร์โทกราฟ 30 วัน' });
    expect(within(panel).getByRole('img')).toHaveAccessibleName(/บันทึกแล้ว 2 ราย.*ยังไม่บันทึก 3 ราย/);
    const names = within(panel).getByText('รายชื่อที่ยังไม่มีบันทึก').closest('details')!;
    expect(names).not.toHaveAttribute('open');
    expect(within(names).getByText(/AN7/)).toBeInTheDocument();
  });

  it('is not shown when nobody was admitted in the window', async () => {
    await renderConsole();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', { name: /การบันทึกพาร์โทกราฟ/ })).toBeNull();
  });
});

describe('HospitalConsolePage: a long register', () => {
  it('shows the first rows and says how many there are', async () => {
    const many = anc();
    many.journeys = Array.from({ length: 60 }, (_, i) => ({
      ...many.journeys[1],
      id: `m${i}`,
      hn: `M${i}`,
    }));
    await renderConsole({ anc: many });
    fireEvent.click(await screen.findByRole('button', { name: /^ทะเบียนฝากครรภ์/ }));
    const list = await screen.findByRole('region', { name: 'รายชื่อหญิงตั้งครรภ์' });
    expect(within(list).getAllByRole('link')).toHaveLength(40);
    expect(
      within(list)
        .getByText(/ไตรมาสที่ 2/)
        .closest('div'),
    ).toHaveTextContent('60 ราย');
    fireEvent.click(within(list).getByRole('button', { name: 'แสดงอีก 20 ราย' }));
    expect(within(list).getAllByRole('link')).toHaveLength(60);
  });
});
