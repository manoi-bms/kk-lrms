// Pregnancy detail page: what it says, and what it must never say. The rules
// behind it have their own tests (journey-findings, anc-clinical, key-labs).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { ANC_LAB_SEROLOGY_WITHHELD_NOTE } from '@/config/anc-lab-display';
import { cleanup, fireEvent, render, screen, within, act } from '@testing-library/react';
import { Suspense } from 'react';
import { SWRConfig } from 'swr';
import JourneyDetailPage from '@/app/(provincial)/pregnancies/[journeyId]/page';
import { ANC_RISK_RULES } from '@/config/anc-risk-rules';
import { healthHistory, historyEntry } from '../../helpers/health-history-fixtures';
import type { HistoryEntry } from '@/services/health-history';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock('@/hooks/useSSE', () => ({ useSSE: vi.fn() }));

const { mockUseHealthHistory } = vi.hoisted(() => ({ mockUseHealthHistory: vi.fn() }));
vi.mock('@/hooks/useHealthHistory', () => ({ useHealthHistory: mockUseHealthHistory }));
const historyOf = (over: object = {}) => ({
  history: null,
  error: undefined,
  isLoading: false,
  mutate: vi.fn(),
  ...over,
});
beforeEach(() => {
  mockUseHealthHistory.mockReturnValue(historyOf());
});

const HOURS = 3600_000;

const fixture = {
  journey: {
    id: 'j-detail-1',
    hn: 'HN001',
    name: 'นาง ใจดี ทดสอบ',
    age: 32,
    gravida: 2,
    para: 1,
    gaWeeks: 39,
    lmp: null,
    edc: new Date(Date.now() + 7 * 24 * HOURS).toISOString(),
    careStage: 'LABOR',
    ancRiskLevel: 'HR2',
    ancVisitCount: 6,
    lastAncDate: new Date(Date.now() - 10 * 24 * HOURS).toISOString(),
    hospitalName: 'รพ.พล',
    hcode: '10995',
    registeredAt: new Date(Date.now() - 200 * 24 * HOURS).toISOString(),
    currentHospitalName: 'รพ.ขอนแก่น',
    currentHcode: '10670',
    heightCm: 158,
    bloodGroup: 'O',
    rhFactor: 'POS',
    hbsagResult: 'NEG',
    vdrlResult: 'NEG',
    hivResult: 'NEG',
    ogttResult: null,
    termBirths: 1,
    pretermBirths: 0,
    abortions: 0,
    livingChildren: 1,
    pastMedicalHistory: null,
    mcvFl: null,
    dcipResult: null,
    hbEResult: null,
    thalassemiaType: null,
    cervicalScreenType: null,
    cervicalScreenResult: null,
    cervicalScreenDate: null,
    aneuploidyMethod: null,
    aneuploidyResult: null,
    gbsResult: null,
    gbsCollectedDate: null,
    anatomyScanDate: null,
    anatomyScanResult: null,
    efwG: null,
    datingMethod: null,
    proteinuria24hMg: 350,
    creatinineMgDl: null,
    priorPeDvt: true,
    severeLungDisease: null,
    alloimmunizationCde: null,
    bariatricSurgeryHx: null,
    teratogenExposure: null,
    congenitalInfection: null,
    gdmRiskFactors: ['obesity'],
    syncedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
  },
  ancVisits: [],
  latestRisk: {
    riskLevel: 'HR2',
    triggeredRules: ['hr1_previous_lbw'],
    screenedAt: new Date(Date.now() - 30 * 24 * HOURS).toISOString(),
    recommendedFacility: null,
  },
  referrals: [],
  newborns: [],
  laborAdmission: {
    an: '69000123',
    hcode: '10670',
    laborStatus: 'ACTIVE',
    admitDate: new Date(Date.now() - 6 * HOURS).toISOString(),
  },
  watch: null as object | null,
  screening: {
    glucose: {
      status: 'needs_test',
      reasons: ['เลยช่วงตรวจ 24-28 สัปดาห์ แล้ว'],
      gct: null as object | null,
      ogtt: null,
      riskFactors: [] as string[],
    },
    down: { status: 'no_result', tests: [] } as object | null,
  },
};

/** The same woman before she was admitted. */
const pregnant = {
  ...fixture,
  journey: { ...fixture.journey, careStage: 'PREGNANCY' },
  laborAdmission: null,
};
const visitTable = () => screen.findByRole('table', { name: 'ประวัติการฝากครรภ์' });

async function renderPage() {
  await act(async () => {
    render(
      <SWRConfig
        value={{
          fetcher: async (_url: string) => fixture,
          provider: () => new Map(),
          dedupingInterval: 0,
        }}
      >
        <Suspense fallback={null}>
          <JourneyDetailPage params={Promise.resolve({ journeyId: 'j-detail-1' })} />
        </Suspense>
      </SWRConfig>,
    );
  });
}

// WHO containment T1 — unknown-state observation severities. Missing
// clinical data must be a distinct "unknown" state: never the green OK
// badge, and a known abnormal finding (BP sys 200) must still flag red
// even when its sibling (diastolic) is missing.
const baseVisit = {
  hospitalName: 'รพ.พล',
  hcode: '10995',
  fundalHeightCm: null,
  weightKg: null,
  presentation: null,
  engagement: null,
  passQuality: null,
  urineProtein: null,
  urineGlucose: null,
  hctPct: null,
  ttDoseNo: null,
  ironFolicGiven: null,
  calciumGiven: null,
  dangerSigns: null,
};

const visitAllNull = {
  ...baseVisit,
  visitDate: new Date(Date.now() - 30 * 24 * HOURS).toISOString(),
  visitNumber: 1,
  gaWeeks: 12,
  bpSystolic: null,
  bpDiastolic: null,
  fetalHr: null,
  hbGDl: null,
  fetalMovementOk: null,
};

const visitBpAbnormalPartial = {
  ...baseVisit,
  visitDate: new Date(Date.now() - 10 * 24 * HOURS).toISOString(),
  visitNumber: 2,
  gaWeeks: 20,
  bpSystolic: 200,
  bpDiastolic: null,
  fetalHr: 140,
  hbGDl: 12,
  fetalMovementOk: true,
};

const fixtureWithVisits = {
  ...fixture,
  ancVisits: [visitAllNull, visitBpAbnormalPartial],
};

async function renderJourneyWith(ancVisits: object[]) {
  const data = { ...fixture, ancVisits };
  await act(async () => {
    render(
      <SWRConfig
        value={{
          fetcher: async (_url: string) => data,
          provider: () => new Map(),
          dedupingInterval: 0,
        }}
      >
        <Suspense fallback={null}>
          <JourneyDetailPage params={Promise.resolve({ journeyId: 'j-detail-1' })} />
        </Suspense>
      </SWRConfig>,
    );
  });
}

const renderPageWithVisits = () => renderJourneyWith(fixtureWithVisits.ancVisits);

describe('JourneyDetailPage — redesign', () => {
  it('says how fresh the HOSxP data is', async () => {
    await renderPage();
    expect(await screen.findByText(/ข้อมูลจาก HOSxP/)).toHaveTextContent(/10 นาที/);
  });

  it('cross-links to the labor admission when one exists', async () => {
    await renderPage();
    const link = await screen.findByTestId('labor-admission-link');
    expect(link.getAttribute('href')).toBe('/patients/10670-69000123');
  });

  it('renders triggered risk rules as Thai labels, not raw rule IDs', async () => {
    await renderPage();
    const rule = ANC_RISK_RULES.find((r) => r.id === 'hr1_previous_lbw')!;
    expect((await screen.findAllByText(rule.labelTh)).length).toBeGreaterThan(0);
    expect(screen.queryByText('hr1_previous_lbw')).toBeNull();
  });

  it('surfaces the high-risk history panel (PE/DVT, proteinuria)', async () => {
    await renderPage();
    const panel = await screen.findByTestId('high-risk-history');
    expect(within(panel).getByText(/PE\/DVT/)).toBeInTheDocument();
    expect(within(panel).getByText(/350/)).toBeInTheDocument();
  });
});

describe('JourneyDetailPage — never says more than the record does', () => {
  it('never claims the labs are fine just because no risk rule fired', async () => {
    await renderJourneyWith([]);
    expect(await screen.findByRole('region', { name: 'ผลตรวจสำคัญ' })).toBeInTheDocument();
    expect(screen.queryByText('ไม่พบค่าผิดปกติ')).toBeNull();
  });

  const visit = (over: object, n: number) => ({ ...visitAllNull, visitNumber: n, ...over });

  it('never calls a breech, transverse or footling baby head-down', async () => {
    await renderJourneyWith([
      visit({ presentation: 'BREECH', engagement: 'HF' }, 1),
      visit({ presentation: 'TRANSVERSE', engagement: 'HPE' }, 2),
      visit({ presentation: 'FOOT', engagement: 'Breech' }, 3),
      visit({ presentation: 'LOA', engagement: 'HE' }, 4),
    ]);
    const table = within(await visitTable());
    for (const position of ['ท่าก้น', 'ท่าขวาง', 'ท่าเท้า', 'LOA']) {
      expect(table.getByText(position)).toBeInTheDocument();
    }
    expect(screen.queryByText(/CEPHALIC/)).toBeNull();
  });

  it('shows the engagement note as the hospital recorded it', async () => {
    await renderJourneyWith([visit({ engagement: 'HPE' }, 1), visit({ engagement: 'Breech' }, 2)]);
    const table = within(await visitTable());
    expect(table.getByText('HPE')).toBeInTheDocument();
    expect(table.getByText('Breech')).toBeInTheDocument();
    expect(screen.queryByText('ENGAGED')).toBeNull();
  });
});

describe('JourneyDetailPage — visits made at another facility', () => {
  const elsewhere = {
    ...visitAllNull,
    visitDate: new Date(Date.now() - 200 * 24 * HOURS).toISOString(),
    visitNumber: 0,
    gaWeeks: 8,
    hospitalName: 'รพ.สต.ทดสอบ',
    hcode: '04001',
    recordedElsewhere: true,
  };

  it('lists the visit with its place, and does not call it incomplete', async () => {
    await renderJourneyWith([visitBpAbnormalPartial, elsewhere]);
    const row = within(await visitTable()).getByText('รพ.สต.ทดสอบ').closest('tr')!;
    expect(row).toHaveTextContent('ตรวจที่สถานพยาบาลอื่น HOSxP มีเฉพาะวันที่');
    expect(row).not.toHaveTextContent('ไม่ได้บันทึกครบ');
    expect(row).not.toHaveTextContent('ไม่พบความผิดปกติ');
  });

  it('says how many of the total were elsewhere, and takes her first visit from there', async () => {
    await renderPageWithFixture({ ...pregnant, ancVisits: [visitBpAbnormalPartial, elsewhere] });
    const facts = within(await screen.findByRole('region', { name: 'ค่าสำคัญของครรภ์นี้' }));
    expect(facts.getByText('ฝากครรภ์แล้ว').closest('[data-tone]')).toHaveTextContent(
      'รวมที่อื่น 1 ครั้ง',
    );
    const first = facts.getByText('ฝากครรภ์ครั้งแรก').closest('[data-tone]')!;
    expect(first).toHaveTextContent('8');
    expect(first).not.toHaveTextContent('ช้ากว่าเกณฑ์');
  });
});

describe('JourneyDetailPage — unknown-state observation severities (WHO containment T1)', () => {
  it('never calls a visit with missing checks normal, and says it is incomplete', async () => {
    await renderPageWithVisits();
    const table = within(await visitTable());
    expect(table.queryByText('ไม่พบความผิดปกติ')).toBeNull();
    expect(table.getByText('ไม่ได้บันทึกครบ')).toBeInTheDocument();
  });

  it('still raises a high systolic whose diastolic is missing', async () => {
    await renderPageWithVisits();
    const table = within(await visitTable());
    expect(table.getByText('ความดันสูง')).toBeInTheDocument();
    expect(table.getByText('200/—')).toBeInTheDocument();
  });

  it('calls a visit clear only when every core check was recorded', async () => {
    await renderJourneyWith([{ ...contactVisit(30, 1), urineProtein: 'NEG' }]);
    expect(within(await visitTable()).getByText('ไม่พบความผิดปกติ')).toBeInTheDocument();
  });
});

// WHO containment T2: with no known week the schedule cannot be judged, so the
// page must not say it is complete.
const contactVisit = (gaWeeks: number, visitNumber: number) => ({
  ...baseVisit,
  visitDate: new Date(Date.now() - (400 - gaWeeks) * 24 * HOURS).toISOString(),
  visitNumber,
  gaWeeks,
  bpSystolic: 110,
  bpDiastolic: 70,
  fetalHr: 140,
  hbGDl: 12,
  fetalMovementOk: true,
});

// All 8 WHO_CONTACT_WEEKS attended — same visit history used for both the
// "GA unknown" and "GA known" fixtures below, so the only variable is
// journey.gaWeeks (the *current* GA the schedule is evaluated against).
const allEightContactsVisits = [12, 20, 26, 30, 34, 36, 38, 40].map((w, i) =>
  contactVisit(w, i + 1),
);

const fixtureUnknownGaAllAttended = {
  ...pregnant,
  journey: { ...pregnant.journey, gaWeeks: null },
  ancVisits: allEightContactsVisits,
};

const fixtureKnownGaAllAttended = {
  ...pregnant,
  journey: { ...pregnant.journey, gaWeeks: 41 },
  ancVisits: allEightContactsVisits,
};

async function renderPageWithFixture<T>(f: T) {
  await act(async () => {
    render(
      <SWRConfig
        value={{
          fetcher: async (_url: string) => f,
          provider: () => new Map(),
          dedupingInterval: 0,
        }}
      >
        <Suspense fallback={null}>
          <JourneyDetailPage params={Promise.resolve({ journeyId: 'j-detail-1' })} />
        </Suspense>
      </SWRConfig>,
    );
  });
}

describe('JourneyDetailPage — unknown-GA schedule semantics (WHO containment T2)', () => {
  it('does not call the schedule complete when her week is unknown', async () => {
    await renderPageWithFixture(fixtureUnknownGaAllAttended);
    expect((await screen.findAllByText(/ไม่ทราบอายุครรภ์/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/ครบทั้ง 8 ช่วง/)).toBeNull();
  });

  it('calls it complete when her week is known and every contact was kept', async () => {
    await renderPageWithFixture(fixtureKnownGaAllAttended);
    expect(await screen.findByText(/ครบทั้ง 8 ช่วง/)).toBeInTheDocument();
    expect(screen.queryByText(/ไม่ทราบอายุครรภ์/)).toBeNull();
  });

  // Nobody at 39 weeks can attend week 12: the page used to ask for exactly that.
  it('asks for the next contact she can still attend, and lists the ones that passed', async () => {
    await renderPageWithFixture({
      ...pregnant,
      journey: { ...pregnant.journey, gaWeeks: 31 },
      ancVisits: [contactVisit(20, 1), contactVisit(30, 2)],
    });
    const card = await screen.findByRole('region', { name: 'นัดและการตรวจ' });
    expect(card).toHaveTextContent('นัดถัดไปช่วงสัปดาห์ที่ 34');
    expect(card).toHaveTextContent('อีก 3 สัปดาห์');
    expect(card).toHaveTextContent('ไม่มีบันทึกการตรวจช่วงสัปดาห์ที่ 12, 26');
  });
});

// WHO containment T6 — spec containment item 5: an incomplete LOW assessment
// must never display as a bare confirmed-LOW chip. T3 persists
// {missingRequired, assessmentIncomplete} into cached_anc_risks.risk_factors
// on the polling path; the journey-detail API surfaces it as
// journey.ancAssessment, and this page must render an amber marker beside
// the risk chip whenever ancAssessment.incomplete is true.
describe('JourneyDetailPage — assessment-completeness marker (WHO containment T6)', () => {
  const incompleteMarkerText = /การประเมินความเสี่ยงไม่สมบูรณ์ \(ขาดข้อมูล 2 รายการ\)/;

  const fixtureIncomplete = {
    ...fixture,
    journey: { ...fixture.journey, ancRiskLevel: 'LOW' },
    latestRisk: { ...fixture.latestRisk, riskLevel: 'LOW' },
    ancAssessment: { incomplete: true, missingRequired: ['bpSystolic', 'hb'] },
  };

  const fixtureComplete = {
    ...fixture,
    journey: { ...fixture.journey, ancRiskLevel: 'LOW' },
    latestRisk: { ...fixture.latestRisk, riskLevel: 'LOW' },
    ancAssessment: { incomplete: false, missingRequired: [] },
  };

  const fixtureNullAssessment = {
    ...fixture,
    journey: { ...fixture.journey, ancRiskLevel: 'LOW' },
    latestRisk: { ...fixture.latestRisk, riskLevel: 'LOW' },
    ancAssessment: null,
  };

  it('renders the amber incomplete marker beside the risk chip when ancAssessment.incomplete is true', async () => {
    await renderPageWithFixture(fixtureIncomplete);
    expect((await screen.findAllByText(incompleteMarkerText)).length).toBeGreaterThan(0);
  });

  it('never renders the marker when ancAssessment.incomplete is false', async () => {
    await renderPageWithFixture(fixtureComplete);
    // Wait for the page to finish rendering before asserting absence.
    expect((await screen.findAllByText('LOW')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/การประเมินความเสี่ยงไม่สมบูรณ์/)).toBeNull();
  });

  it('never renders the marker when ancAssessment is null (e.g. webhook-sourced screening)', async () => {
    await renderPageWithFixture(fixtureNullAssessment);
    expect((await screen.findAllByText('LOW')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/การประเมินความเสี่ยงไม่สมบูรณ์/)).toBeNull();
  });
});

describe('JourneyDetailPage — thalassemia reminder', () => {
  const shared = fixture as unknown as Record<string, unknown>;
  afterEach(() => {
    delete shared.thalassemiaTestsDone;
  });

  it('stops asking for the screen once OF and DCIP have results', async () => {
    shared.thalassemiaTestsDone = ['DCIP', 'OF'];
    await renderPage();
    // The GBS reminder proves the list itself rendered.
    expect(await screen.findByText(/GBS culture/)).toBeInTheDocument();
    expect(screen.queryByText(/Thalassemia screen/)).toBeNull();
  });

  it('asks for the screen when no test has a result', async () => {
    shared.thalassemiaTestsDone = [];
    await renderPage();
    expect(await screen.findByText(/Thalassemia screen/)).toBeInTheDocument();
  });
});

describe('JourneyDetailPage — tests the hospital may have done but not sent', () => {
  it('says there is no result in the system, not that nobody did the test', async () => {
    await renderPageWithFixture(pregnant);
    const card = await screen.findByRole('region', { name: 'นัดและการตรวจ' });
    expect(card).toHaveTextContent('ถึงกำหนดแล้ว แต่ยังไม่มีผลในระบบ');
    expect(card).toHaveTextContent('Tdap (27-36 สัปดาห์)');
    expect(card).not.toHaveTextContent(/OVERDUE|NOT GIVEN|DUE ≤/);
  });

  it('drops the sugar test once there is one from the right weeks', async () => {
    const card = () => screen.findByRole('region', { name: 'นัดและการตรวจ' });
    await renderPageWithFixture(pregnant);
    expect(await card()).toHaveTextContent('GCT หรือ OGTT');
    expect(await card()).toHaveTextContent('คัดกรองดาวน์ซินโดรม');
    cleanup();
    const { glucose, down } = pregnant.screening;
    await renderPageWithFixture({
      ...pregnant,
      screening: { glucose: { ...glucose, status: 'clear' }, down },
    });
    expect(await card()).toHaveTextContent('GBS culture');
    expect(await card()).not.toHaveTextContent('OGTT');
  });

  it('shows the GCT among the key results, on its own card and in the header', async () => {
    const { glucose, down } = pregnant.screening;
    const gct = { value: 152, date: '2026-10-01', week: 26, grade: 'raised' };
    await renderPageWithFixture({
      ...pregnant,
      screening: { glucose: { ...glucose, status: 'needs_ogtt', gct }, down },
    });
    const region = (name: string) => screen.findByRole('region', { name });
    expect(await region('ผลตรวจสำคัญ')).toHaveTextContent('152 mg/dL');
    expect(await region('คัดกรองเบาหวานขณะตั้งครรภ์')).toHaveTextContent('GCT สูง ยังไม่มีผล OGTT');
    expect(screen.getAllByText('GCT สูง ยังไม่มีผล OGTT').length).toBeGreaterThan(1);
    expect(await region('คัดกรองดาวน์ซินโดรม')).toHaveTextContent('ยังไม่มีผลในระบบ');
  });

  it('after the birth keeps the diabetes card only for a woman who had it', async () => {
    const { glucose, down } = fixture.screening;
    const delivered = { ...fixture, journey: { ...fixture.journey, careStage: 'DELIVERED' } };
    await renderPageWithFixture(delivered);
    expect(await screen.findByRole('region', { name: 'ผลตรวจสำคัญ' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'คัดกรองเบาหวานขณะตั้งครรภ์' })).toBeNull();
    cleanup();
    await renderPageWithFixture({
      ...delivered,
      screening: { glucose: { ...glucose, status: 'diabetes' }, down },
    });
    expect(
      await screen.findByRole('region', { name: 'คัดกรองเบาหวานขณะตั้งครรภ์' }),
    ).toBeInTheDocument();
  });

  it('lists vaccines and scans without a record as unknown', async () => {
    await renderPageWithFixture(pregnant);
    const card = await screen.findByRole('region', { name: 'วัคซีนและอัลตราซาวด์' });
    expect(card).toHaveTextContent(/ยังไม่มีข้อมูลในระบบ:.*Tdap.*ตรวจโครงสร้างทารก/);
  });

  it('shows the scan and wellbeing results that did arrive', async () => {
    await renderPageWithFixture({
      ...pregnant,
      journey: {
        ...pregnant.journey,
        anatomyScanDate: '2026-10-01T00:00:00.000Z',
        anatomyScanResult: 'ABNORMAL',
        datingMethod: 'US',
      },
      ancVisits: [{ ...contactVisit(34, 1), nstResult: 'NON_REACTIVE', bppScore: 6 }],
    });
    const card = await screen.findByRole('region', { name: 'วัคซีนและอัลตราซาวด์' });
    expect(within(card).getByText('ผิดปกติ').closest('[data-tone]')).toHaveAttribute(
      'data-tone',
      'danger',
    );
    expect(within(card).getByText('Non-reactive').closest('[data-tone]')).toHaveAttribute(
      'data-tone',
      'danger',
    );
    expect(card).toHaveTextContent('6 / 10');
    expect(card).toHaveTextContent('อัลตราซาวด์');
  });
});

describe('JourneyDetailPage — PIH and PPH watch', () => {
  const none = { level: 'clear', label: '', reasons: [], missing: [], at: null };
  const pih = {
    ...none,
    level: 'danger',
    label: 'ความดันสูงมาก 170/112',
    reasons: ['โปรตีนในปัสสาวะ 2+'],
  };

  it('leads the page with a dangerous pressure and explains it in the card', async () => {
    await renderPageWithFixture({ ...pregnant, watch: { pih, pph: none } });
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'ความดันสูงมาก 170/112',
    );
    expect(screen.getByTestId('watch-pih')).toHaveTextContent('โปรตีนในปัสสาวะ 2+');
    expect(screen.getByTestId('watch-pph')).toHaveTextContent('ไม่ถึงเกณฑ์เฝ้าระวัง');
    // Pulse and MEOWS belong to a ward; no visit record holds them.
    expect(screen.queryByTestId('watch-shock')).toBeNull();
  });

  it('says so when it could not be worked out', async () => {
    await renderPageWithFixture({ ...pregnant, watch: null });
    expect(await screen.findByRole('region', { name: 'เฝ้าระวังมารดา' })).toHaveTextContent(
      'ยังคำนวณไม่ได้',
    );
  });

  it('leaves it to the labour page once she is admitted', async () => {
    await renderPage();
    expect(await screen.findByTestId('labor-admission-link')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'เฝ้าระวังมารดา' })).toBeNull();
  });
});

describe('JourneyDetailPage — the figures at the top', () => {
  const facts = async () => within(await screen.findByRole('region', { name: 'ค่าสำคัญของครรภ์นี้' }));

  it('marks a passed due date only while she is still pregnant', async () => {
    const edc = new Date(Date.now() - 5 * 24 * HOURS).toISOString();
    await renderPageWithFixture({ ...pregnant, journey: { ...pregnant.journey, edc } });
    const note = (await facts()).getByText('เกินกำหนด 5 วัน');
    expect(note.closest('[data-tone]')).toHaveAttribute('data-tone', 'danger');
  });

  // "Preterm" is about a birth. Seven weeks pregnant is simply seven weeks.
  it.each([7, 30, 36])('does not call a pregnancy of %i weeks preterm', async (gaWeeks) => {
    await renderPageWithFixture({ ...pregnant, journey: { ...pregnant.journey, gaWeeks } });
    const week = (await facts()).getByText(String(gaWeeks)).closest('[data-tone]')!;
    expect(week).toHaveAttribute('data-tone', 'none');
    expect(week).not.toHaveTextContent('ก่อนกำหนด');
  });

  it.each([
    [38, 'ครบกำหนด', 'none'],
    [42, 'เกินกำหนด', 'danger'],
  ])('says where %i weeks stands at term', async (gaWeeks, words, tone) => {
    await renderPageWithFixture({ ...pregnant, journey: { ...pregnant.journey, gaWeeks } });
    const week = (await facts()).getByText(String(gaWeeks)).closest('[data-tone]')!;
    expect(week).toHaveTextContent(words);
    expect(week).toHaveAttribute('data-tone', tone);
  });

  it('raises nothing about dates after the birth', async () => {
    const long = new Date(Date.now() - 90 * 24 * HOURS).toISOString();
    await renderPageWithFixture({
      ...pregnant,
      journey: {
        ...pregnant.journey,
        careStage: 'DELIVERED',
        gaWeeks: 41,
        edc: long,
        lastAncDate: long,
      },
    });
    const strip = await screen.findByRole('region', { name: 'ค่าสำคัญของครรภ์นี้' });
    expect(strip.querySelector('[data-tone="danger"], [data-tone="warn"]')).toBeNull();
    expect(strip).not.toHaveTextContent('เกินกำหนด');
    expect(screen.queryByText(/นัดถัดไป/)).toBeNull();
  });
});

describe('JourneyDetailPage — layout', () => {
  it('no zoom; one h1 with the masked name; Thai back button', async () => {
    await renderPage();
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.querySelector('[style*="zoom"]')).toBeNull();
    expect(screen.getByRole('button', { name: /ย้อนกลับ/ })).toBeInTheDocument();
  });

  it('leaves the trends out until something was measured twice', async () => {
    await renderPageWithVisits();
    expect(await screen.findByRole('region', { name: 'ประวัติการฝากครรภ์' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'แนวโน้มสัญญาณชีพและน้ำหนัก' })).toBeNull();
  });

  it('is written in Thai, without shorthand or numbered panels', async () => {
    await renderJourneyWith([contactVisit(26, 1), contactVisit(30, 2)]);
    for (const name of [
      'แนวโน้มสัญญาณชีพและน้ำหนัก',
      'ประวัติการฝากครรภ์',
      'ผลตรวจสำคัญ',
      'วัคซีนและอัลตราซาวด์',
      'ความเสี่ยงของครรภ์นี้',
      'นัดและการตรวจ',
      'การดูแล',
    ]) {
      expect(await screen.findByRole('region', { name })).toBeInTheDocument();
    }
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(
      /METRIC|LATEST|TREND|RISK ASSESSMENT|Next action|HCODE|REGISTERED|SCREENED|LABOR RECORD|WHO CONTACT|d ago/i,
    );
    expect(document.querySelector('.font-mono')).toBeNull();
  });

  it('keeps the risk rail in the page at every width, first on a phone', async () => {
    await renderPage();
    const rail = await screen.findByTestId('journey-rail');
    expect(rail.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(rail.className).toContain('@min-[1160px]:');
    const table = screen.getByRole('region', { name: 'ประวัติการฝากครรภ์' });
    expect(rail.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('JourneyDetailPage — serology', () => {
  const labTone = async (label: string) =>
    within(await screen.findByRole('region', { name: 'ผลตรวจสำคัญ' }))
      .getByText(label)
      .closest('[data-tone]')
      ?.getAttribute('data-tone');

  it('explains withheld results, and never claims there are no risk factors', async () => {
    await renderPageWithFixture({
      ...fixture,
      serologyWithheld: true,
      latestRisk: { ...fixture.latestRisk, triggeredRules: [] },
    });
    expect((await screen.findByTestId('serology-withheld-note')).textContent).toBe(
      ANC_LAB_SEROLOGY_WITHHELD_NOTE,
    );
    expect(screen.queryByText('ไม่มีปัจจัยเสี่ยง')).toBeNull();
    const labs = screen.getByRole('region', { name: 'ผลตรวจสำคัญ' });
    // Restricted is a state of its own, so neither test is listed as missing.
    expect(within(labs).getByText('HIV')).toBeInTheDocument();
    expect(within(labs).getByText(/ยังไม่มีผลในระบบ/)).not.toHaveTextContent('HIV');
  });

  it('shows no restriction note when serology is visible', async () => {
    await renderPage();
    expect(screen.queryByTestId('serology-withheld-note')).toBeNull();
  });

  it('colours only an abnormal result', async () => {
    await renderPageWithFixture({
      ...fixture,
      journey: { ...fixture.journey, hbsagResult: 'POS', vdrlResult: '1:8' },
    });
    expect(await labTone('HBsAg')).toBe('danger');
    expect(await labTone('VDRL')).toBe('none');
    expect(await labTone('HIV')).toBe('none');
  });
});

describe('JourneyDetailPage — her whole record', () => {
  const everyVisit = () => screen.queryByRole('table', { name: 'ทุกครั้งที่มาโรงพยาบาล' });
  const antenatal = historyEntry({
    kind: 'anc',
    pulse: null,
    respiratoryRate: null,
    temperature: null,
    spo2: null,
  });
  const renderWithEntries = async (entries: HistoryEntry[]) => {
    mockUseHealthHistory.mockReturnValue(historyOf({ history: healthHistory({ entries }) }));
    await renderPage();
    await screen.findByRole('region', { name: 'ประวัติสุขภาพที่ควรรู้' });
  };

  it('lists visits to every clinic, antenatal ones among them', async () => {
    await renderWithEntries(healthHistory().entries);
    expect(within(everyVisit()!).getByText('ฉุกเฉิน')).toBeInTheDocument();
    expect(within(everyVisit()!).getByText('ฝากครรภ์')).toBeInTheDocument();
  });

  it('leaves the list out while it would only repeat the antenatal table', async () => {
    await renderWithEntries([antenatal]);
    expect(everyVisit()).toBeNull();
  });

  it.each([
    ['a reading the antenatal table has no column for', { temperature: 39 }],
    ['a diagnosis', { diagnoses: ['Acute pyelonephritis'] }],
    ['another pregnancy', { phase: 'before' as const }],
  ])('shows an antenatal visit that adds %s', async (_, over) => {
    await renderWithEntries([{ ...antenatal, ...over }]);
    expect(everyVisit()).toBeInTheDocument();
  });

  it('draws one pressure chart, from every visit once they are known', async () => {
    mockUseHealthHistory.mockReturnValue(historyOf({ history: healthHistory() }));
    await renderJourneyWith([contactVisit(26, 1), contactVisit(30, 2)]);
    const trends = await screen.findByRole('region', { name: 'แนวโน้มสัญญาณชีพและน้ำหนัก' });
    expect(within(trends).getAllByText('ความดันโลหิต')).toHaveLength(1);
    expect(within(trends).getByText('ชีพจร')).toBeInTheDocument();
  });

  it('keeps the page and says what is missing when the history fails', async () => {
    const mutate = vi.fn();
    mockUseHealthHistory.mockReturnValue(historyOf({ error: new Error('x'), mutate }));
    await renderPage();
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    const alert = screen
      .getAllByRole('alert')
      .find((a) => a.textContent?.includes('โหลดประวัติการรักษาไม่สำเร็จ'))!;
    fireEvent.click(within(alert).getByRole('button', { name: /ลองใหม่/ }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});
