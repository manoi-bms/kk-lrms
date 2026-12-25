// Pregnancies — provincial ANC board on the shared list-page pattern (UI
// sub-project 4). Risk and ops-cohort KPI tiles (DB-wide counts, click to
// filter), a responsive registry (table when wide, cards when narrow), Thai
// labels with thresholds from config. Data wiring unchanged: /api/journeys,
// 30s refresh, debounced SSE refresh, server-side search.
'use client';

import { Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { NETWORK_RETRY_REMEDY } from '@/lib/actionable-errors';
import { useSSE } from '@/hooks/useSSE';
import { useListData } from '@/hooks/useListData';
import { useDebouncedSearch } from '@/hooks/useDebouncedSearch';
import { debounceLeadingTrailing, SSE_REFRESH_DEBOUNCE_MS } from '@/lib/debounce';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { LoadingState } from '@/components/shared/LoadingState';
import { ErrorState } from '@/components/shared/ErrorState';
import { ListPageLayout } from '@/components/shared/ListPageLayout';
import { SectionCard } from '@/components/shared/SectionCard';
import { KpiGrid } from '@/components/shared/KpiGrid';
import { KpiTile } from '@/components/shared/KpiTile';
import { EmptyState } from '@/components/shared/EmptyState';
import { FlagChip } from '@/components/shared/FlagChip';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import {
  ClearFiltersButton,
  FilterBar,
  FilterSelect,
  SearchField,
} from '@/components/shared/FilterBar';
import { LIST_CARD_CLASS, ResponsiveTable } from '@/components/shared/ResponsiveTable';
import { Pagination } from '@/components/shared/Pagination';
import type { DataTableColumn } from '@/components/shared/DataTable';
import { HintButton } from '@/components/shared/HintButton';
import {
  ageFlag,
  DueCell,
  GaCell,
  LastAncCell,
  PregnancyIdentity,
} from '@/components/shared/PregnancyCells';
import { ScreeningChips } from '@/components/shared/ScreeningChips';
import { watchHint, WatchChips } from '@/components/shared/WatchChips';
import { SplitBar, SplitLegend } from '@/components/shared/SplitBar';
import { ancRiskParts } from '@/components/shared/anc-risk-parts';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import { formatThaiDate } from '@/lib/utils';
import { maskName } from '@/lib/pii-mask';
import { ANC_RISK_BAR_CLASS, ANC_RISK_LABEL_TH } from '@/config/anc-risk-display';
import {
  ANC_OPS,
  classifyAncFollowup,
  classifyEdcDue,
  type AncFollowupClass,
  type EdcDueClass,
} from '@/config/anc-ops';
import {
  ANC_EDC_MAX_PAST_DAYS,
  ANC_LAST_VISIT_MAX_AGE_DAYS,
  ANC_MAX_GA_WEEKS,
} from '@/config/anc-freshness';
import { DOWN_HIGH_TH, DOWN_SCREEN_WEEKS, DOWN_WINDOW_TH } from '@/config/down-screening';
import {
  FASTING_DIABETES_MG_DL,
  GCT_MG_DL,
  GLUCOSE_STATUS_TH,
  GLUCOSE_WINDOW_TH,
  OGTT_100G_MG_DL,
  OGTT_SAMPLES,
  SCREENING_SOURCE_TH,
} from '@/config/glucose-screening';
import { LIST_PAGE } from '@/config/list-page';
import { NATIONALITY_FILTERS } from '@/config/nationality';
import { HOME_ADDRESS_NOTE_TH } from '@/config/province-map';
import { pregnanciesHeadline } from '@/config/page-headlines';
import { PIH_BP, WATCH_PROVISIONAL_TH } from '@/config/maternal-watch';
import type {
  AncOpsCounts,
  JourneyListItem,
  JourneyListResponse,
  JourneyScreeningCounts,
  JourneyWatchCounts,
} from '@/types/api';

type AncRisk = 'LOW' | 'HR1' | 'HR2' | 'HR3';
const RISKS: AncRisk[] = ['LOW', 'HR1', 'HR2', 'HR3'];

/** Her ANC risk level, then what her last pressure and history add to it. */
function JourneyRisk({ journey: j }: { journey: JourneyListItem }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <AncRiskChip level={j.ancRiskLevel} />
      {j.watch && <WatchChips watch={j.watch} />}
      {j.screening && <ScreeningChips screening={j.screening} />}
    </div>
  );
}

const COLUMNS: DataTableColumn<JourneyListItem>[] = [
  {
    key: 'patient',
    header: 'ผู้ป่วย',
    className: 'min-w-[200px]',
    cell: (j) => <PregnancyIdentity woman={j} href={`/pregnancies/${j.id}`} />,
  },
  { key: 'risk', header: 'ความเสี่ยง', cell: (j) => <JourneyRisk journey={j} /> },
  { key: 'ga', header: 'อายุครรภ์', cell: (j) => <GaCell weeks={j.gaWeeks} /> },
  { key: 'anc', header: 'ฝากครรภ์', cell: (j) => `${j.ancVisitCount} ครั้ง` },
  {
    key: 'last',
    header: 'ANC ล่าสุด',
    cell: (j) => (
      <LastAncCell lastAncDate={j.lastAncDate} followup={classifyAncFollowup(j.lastAncDate)} />
    ),
  },
  {
    key: 'due',
    header: 'กำหนดคลอด (EDC)',
    cell: (j) => <DueCell edc={j.edc} due={classifyEdcDue(j.edc)} />,
  },
  { key: 'hospital', header: 'โรงพยาบาล', className: 'min-w-[120px]', cell: (j) => j.hospitalName },
];

function JourneyCard({ journey: j }: { journey: JourneyListItem }) {
  return (
    <Link
      href={`/pregnancies/${j.id}`}
      data-testid={`journey-card-${j.id}`}
      className={LIST_CARD_CLASS}
    >
      <div className="flex items-start justify-between gap-2">
        <PregnancyIdentity woman={j} />
        <AncRiskChip level={j.ancRiskLevel} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 empty:hidden">
        {j.watch && <WatchChips watch={j.watch} />}
        {j.screening && <ScreeningChips screening={j.screening} />}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-1 text-label font-normal text-ink-muted">
        {j.gaWeeks != null && <GaCell weeks={j.gaWeeks} />}
        <span>ฝากครรภ์ {j.ancVisitCount} ครั้ง</span>
        <span>{j.hospitalName}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-caption text-ink-muted">ANC ล่าสุด</span>
          <LastAncCell lastAncDate={j.lastAncDate} followup={classifyAncFollowup(j.lastAncDate)} />
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-caption text-ink-muted">กำหนดคลอด (EDC)</span>
          <DueCell edc={j.edc} due={classifyEdcDue(j.edc)} />
        </div>
      </div>
    </Link>
  );
}

// Hint copy mirrors journey-list.ts SQL and config thresholds so it cannot drift.
const RISK_TIPS: Record<AncRisk, string> = {
  LOW: 'ผลคัดกรองอยู่ระดับปกติ ติดตามตามนัดมาตรฐาน',
  HR1: 'ความเสี่ยงระดับ 1 จากแบบคัดกรอง ANC ของ HOSxP ติดตามใกล้ชิดขึ้น',
  HR2: 'ความเสี่ยงระดับ 2 ควรพบแพทย์ตามแนวทางครรภ์เสี่ยง',
  HR3: 'ความเสี่ยงสูงสุด ควรฝากครรภ์และคลอดในโรงพยาบาลที่มีศักยภาพ',
};

const RISK_HINT = (
  <ul className="flex flex-col gap-1">
    {RISKS.map((k) => (
      <li key={k}>
        <b>{k}</b> {RISK_TIPS[k]}
      </li>
    ))}
  </ul>
);

const SORT_OPTIONS = [
  { value: 'due', label: 'ใกล้กำหนดคลอด' },
  { value: 'ga', label: 'GA มาก → น้อย' },
  { value: 'last_anc', label: 'ขาดนัดนานสุด' },
  { value: 'newest', label: 'ลงทะเบียนล่าสุด' },
];

interface CohortDef<Counts> {
  testId: string;
  cohort: string;
  label: string;
  value: (counts: Counts) => number;
  /** Colours the number when it is above zero. */
  toneWhenPositive?: 'high' | 'warn';
  hint: { title: string; body: ReactNode };
}

const COHORTS: CohortDef<AncOpsCounts>[] = [
  {
    testId: 'kpi-overdue-edc',
    cohort: 'overdue_edc',
    label: 'เลยกำหนดคลอด ยังไม่มีบันทึกคลอด',
    value: (o) => o.overdueEdc,
    toneWhenPositive: 'warn',
    hint: {
      title: 'เลยกำหนดคลอดแล้วยังไม่คลอด',
      body: `EDC ผ่านมาแล้วแต่ยังไม่มีบันทึกคลอด (ระบบตัดออกจากทะเบียนอัตโนมัติเมื่อเกิน ${ANC_EDC_MAX_PAST_DAYS} วัน) — ควรตรวจสอบสถานะจริงกับโรงพยาบาล`,
    },
  },
  {
    testId: 'kpi-due-soon',
    cohort: 'due_soon',
    label: `ครบกำหนดคลอดใน ${ANC_OPS.dueSoonDays} วัน`,
    value: (o) => o.dueSoon,
    hint: {
      title: `ครบกำหนดคลอดภายใน ${ANC_OPS.dueSoonDays} วัน`,
      body: `EDC อยู่ภายใน ${ANC_OPS.dueSoonDays} วันข้างหน้า (รวมที่เลยกำหนดแล้ว) — ภาระงานห้องคลอดที่กำลังมาถึง ใช้วางแผนเตียงและการส่งต่อ`,
    },
  },
  {
    testId: 'kpi-near-term',
    cohort: 'near_term',
    label: `ใกล้คลอด GA ≥ ${ANC_OPS.nearTermGaWeeks} สัปดาห์`,
    value: (o) => o.nearTerm,
    hint: {
      title: `อายุครรภ์ ≥ ${ANC_OPS.nearTermGaWeeks} สัปดาห์`,
      body: `กลุ่มใกล้คลอด — ตัวเลขเดียวกับการ์ดใกล้คลอดของหน้าโรงพยาบาลแม่ข่าย ใช้เตรียมแผนรับคลอด`,
    },
  },
  {
    testId: 'kpi-anc-stale',
    cohort: 'anc_stale',
    label: `ห่างนัด ANC เกิน ${ANC_OPS.followupWarnDays} วัน`,
    value: (o) => o.ancStale,
    hint: {
      title: `ห่างนัด ANC เกิน ${ANC_OPS.followupWarnDays} วัน`,
      body: `นัดล่าสุดผ่านมาเกิน ${ANC_OPS.followupWarnDays} วัน แต่ยังไม่ถึงเกณฑ์หลุดการติดตาม (${ANC_LAST_VISIT_MAX_AGE_DAYS} วัน) — ช่วงเวลาทองของการตามกลับมาตรวจ`,
    },
  },
  {
    testId: 'kpi-ltfu',
    cohort: 'ltfu',
    label: `หลุดการติดตาม (${ANC_LAST_VISIT_MAX_AGE_DAYS}–${ANC_OPS.ltfuWindowDays} วัน)`,
    value: (o) => o.ltfu,
    toneWhenPositive: 'warn',
    hint: {
      title: `หลุดการติดตาม (${ANC_LAST_VISIT_MAX_AGE_DAYS}–${ANC_OPS.ltfuWindowDays} วัน)`,
      body: `ขาดนัดเกิน ${ANC_LAST_VISIT_MAX_AGE_DAYS} วันจนถูกตัดออกจากทะเบียน แต่ยังไม่เกิน ${ANC_OPS.ltfuWindowDays} วัน — รายชื่อสำหรับตามกลับเข้าระบบก่อนปิดเคส`,
    },
  },
  {
    testId: 'kpi-low-visits',
    cohort: 'low_visits',
    label: `ANC ไม่ถึง ${ANC_OPS.minVisits} ครั้ง (GA ≥ ${ANC_OPS.minVisitsGaWeeks} สัปดาห์)`,
    value: (o) => o.lowVisits,
    hint: {
      title: `ฝากครรภ์ไม่ครบเกณฑ์ ${ANC_OPS.minVisits} ครั้ง`,
      body: `อายุครรภ์ ≥ ${ANC_OPS.minVisitsGaWeeks} สัปดาห์แล้ว แต่จำนวนครั้ง ANC ยังน้อยกว่า ${ANC_OPS.minVisits} ครั้งตามเกณฑ์คุณภาพ ANC ของ สธ.`,
    },
  },
];

const WATCH_COHORTS: CohortDef<JourneyWatchCounts>[] = [
  {
    testId: 'kpi-pih-danger',
    cohort: 'pih_danger',
    label: 'ความดันสูงมาก หรือสูงร่วมกับโปรตีน',
    value: (w) => w.pihDanger,
    toneWhenPositive: 'high',
    hint: watchHint('pih'),
  },
  {
    testId: 'kpi-pih-warn',
    cohort: 'pih_warn',
    label: `ความดันสูง ${PIH_BP.high.sbp}/${PIH_BP.high.dbp} ขึ้นไป`,
    value: (w) => w.pihWarn,
    toneWhenPositive: 'warn',
    hint: watchHint('pih'),
  },
  {
    testId: 'kpi-pih-risk',
    cohort: 'pih_risk',
    label: 'เสี่ยงความดันสูง (PIH)',
    value: (w) => w.pihRisk,
    hint: watchHint('pih'),
  },
  {
    testId: 'kpi-pph-risk',
    cohort: 'pph_risk',
    label: 'เสี่ยงตกเลือดหลังคลอด (PPH)',
    value: (w) => w.pphRisk,
    hint: watchHint('pph'),
  },
];

// A Down syndrome result is only for the hospitals that look after her.
const OWN_HOSPITAL_TH = 'โรงพยาบาลของท่าน';
const OWN_WOMEN_TH = `นับเฉพาะรายที่ฝากครรภ์กับ${OWN_HOSPITAL_TH} หรือส่งต่อมาที่${OWN_HOSPITAL_TH}`;

const SCREENING_COHORTS: CohortDef<JourneyScreeningCounts>[] = [
  {
    testId: 'kpi-glucose-high',
    cohort: 'glucose_high',
    label: GLUCOSE_STATUS_TH.diabetes,
    value: (s) => s.glucoseHigh,
    toneWhenPositive: 'high',
    hint: {
      title: GLUCOSE_STATUS_TH.diabetes,
      body: `โรงพยาบาลบันทึกว่าเป็นเบาหวาน หรือ GCT ตั้งแต่ ${GCT_MG_DL.diabetes} หรือ OGTT ถึงเกณฑ์ ${OGTT_SAMPLES.map((s) => OGTT_100G_MG_DL[s]).join('/')} ตั้งแต่ 2 ค่า หรือน้ำตาลหลังอดอาหารตั้งแต่ ${FASTING_DIABETES_MG_DL} mg/dL`,
    },
  },
  {
    testId: 'kpi-glucose-ogtt',
    cohort: 'glucose_ogtt',
    label: GLUCOSE_STATUS_TH.needs_ogtt,
    value: (s) => s.glucoseOgtt,
    toneWhenPositive: 'warn',
    hint: {
      title: GLUCOSE_STATUS_TH.needs_ogtt,
      body: `GCT ครั้งล่าสุดตั้งแต่ ${GCT_MG_DL.raised} mg/dL และยังไม่มีผล OGTT ที่ครบชุดหลังจากนั้น`,
    },
  },
  {
    testId: 'kpi-glucose-review',
    cohort: 'glucose_review',
    label: GLUCOSE_STATUS_TH.needs_review,
    value: (s) => s.glucoseReview,
    toneWhenPositive: 'warn',
    hint: {
      title: GLUCOSE_STATUS_TH.needs_review,
      body: 'OGTT ไม่ครบชุดแต่มีค่าที่ถึงเกณฑ์แล้ว หรือไม่ได้ระบุเวลาที่เจาะ ให้ดูผลเต็มใน HOSxP',
    },
  },
  {
    testId: 'kpi-glucose-untested',
    cohort: 'glucose_untested',
    label: GLUCOSE_STATUS_TH.needs_test,
    value: (s) => s.glucoseUntested,
    hint: {
      title: GLUCOSE_STATUS_TH.needs_test,
      body: `ถึงช่วง ${GLUCOSE_WINDOW_TH} แล้ว หรือมีปัจจัยเสี่ยงและยังไม่เคยตรวจ อาจตรวจแล้วแต่โรงพยาบาลยังไม่ได้ส่งผล`,
    },
  },
  {
    testId: 'kpi-down-high',
    cohort: 'down_high',
    label: `${DOWN_HIGH_TH} (${OWN_HOSPITAL_TH})`,
    value: (s) => s.downHigh,
    toneWhenPositive: 'high',
    hint: {
      title: DOWN_HIGH_TH,
      body: `${OWN_WOMEN_TH} เป็นผลคัดกรอง ต้องตรวจยืนยัน`,
    },
  },
  {
    testId: 'kpi-down-untested',
    cohort: 'down_untested',
    label: `ยังไม่มีผลคัดกรองดาวน์ซินโดรม (${OWN_HOSPITAL_TH})`,
    value: (s) => s.downUntested,
    hint: {
      title: 'ยังไม่มีผลคัดกรองดาวน์ซินโดรม',
      body: `${OWN_WOMEN_TH} อายุครรภ์ตั้งแต่ ${DOWN_SCREEN_WEEKS.from} สัปดาห์ (ช่วงตรวจ ${DOWN_WINDOW_TH}) และไม่มีผลในระบบ อาจตรวจแล้วแต่ยังไม่ได้ส่งผล`,
    },
  },
];

/** One panel of counts; each count opens its own list, pressed again it closes. */
function CohortTiles<Counts>({
  defs,
  counts,
  selected,
  onSelect,
}: {
  defs: readonly CohortDef<Counts>[];
  /** null = not known, shown as a dash. */
  counts: Counts | null;
  selected: string;
  onSelect: (cohort: string) => void;
}) {
  return (
    <KpiGrid flat count={defs.length}>
      {defs.map((c) => {
        const v = counts ? c.value(counts) : null;
        return (
          <KpiTile
            key={c.cohort}
            testId={c.testId}
            label={c.label}
            count={v}
            tone={(v ?? 0) > 0 ? (c.toneWhenPositive ?? 'default') : 'default'}
            selected={selected === c.cohort}
            onSelect={() => onSelect(c.cohort)}
            hint={c.hint}
          />
        );
      })}
    </KpiGrid>
  );
}

function PregnanciesBoard() {
  useSetBreadcrumbs([{ label: 'แดชบอร์ด', href: '/' }, { label: 'ฝากครรภ์' }]);
  const router = useRouter();

  // Deep links from the dashboard land pre-filtered (?risk=HR3, ?cohort=anc_stale).
  const searchParams = useSearchParams();
  const riskParam = searchParams.get('risk');
  const [page, setPage] = useState(1);
  const [riskFilter, setRiskFilter] = useState<'' | AncRisk>(
    RISKS.includes(riskParam as AncRisk) ? (riskParam as AncRisk) : '',
  );
  const [cohortFilter, setCohortFilter] = useState(searchParams.get('cohort') ?? '');
  const [hospitalFilter, setHospitalFilter] = useState('');
  // Both come from the map: ?area=<2, 4 or 6 digits>, ?nationality=<choice or code>.
  const [areaFilter, setAreaFilter] = useState(searchParams.get('area') ?? '');
  const [nationalityFilter, setNationalityFilter] = useState(searchParams.get('nationality') ?? '');
  const [sortBy, setSortBy] = useState('due');
  const resetPage = useCallback(() => setPage(1), [setPage]);
  // Server search: HN prefix, decrypted name or hospital name (journey-list.ts).
  const search = useDebouncedSearch(resetPage);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams({
      stage: 'PREGNANCY',
      page: String(page),
      per_page: String(LIST_PAGE.perPage),
      sort: sortBy,
    });
    if (riskFilter) p.set('risk_level', riskFilter);
    if (cohortFilter) p.set('cohort', cohortFilter);
    if (hospitalFilter) p.set('hospital_id', hospitalFilter);
    if (areaFilter) p.set('area', areaFilter);
    if (nationalityFilter) p.set('nationality', nationalityFilter);
    if (search.query) p.set('q', search.query);
    return p.toString();
  }, [
    page,
    sortBy,
    riskFilter,
    cohortFilter,
    hospitalFilter,
    areaFilter,
    nationalityFilter,
    search.query,
  ]);

  const { data, isLoading, error, mutate, lastUpdatedAt } = useListData<JourneyListResponse>(
    `/api/journeys?${queryParams}`,
    LIST_PAGE.refreshMs,
  );

  // Real-time refresh on webhook/sync activity, debounced (leading+trailing)
  // so continuous multi-hospital sync cannot turn every SSE event into a
  // refetch (2026-07-17 incident).
  const refresh = useMemo(
    () => debounceLeadingTrailing(() => void mutate(), SSE_REFRESH_DEBOUNCE_MS),
    [mutate],
  );
  useSSE({ onPatientUpdate: refresh, onSyncComplete: refresh });

  const journeys = useMemo(() => data?.journeys ?? [], [data?.journeys]);
  // DB-wide breakdowns — independent of pagination and filters; null renders "—".
  const counts = data?.counts ?? null;
  const opsCounts = data?.opsCounts ?? null;
  const watchCounts = data?.watchCounts ?? null;
  const screeningCounts = data?.screeningCounts ?? null;
  const hospitalCounts = data?.hospitalCounts ?? [];
  const hasActiveFilters = Boolean(
    riskFilter ||
    cohortFilter ||
    hospitalFilter ||
    areaFilter ||
    nationalityFilter ||
    search.query,
  );
  // One country, picked on the map, joins the fixed choices while it is in use.
  const country = NATIONALITY_FILTERS.some((f) => f.value === nationalityFilter)
    ? null
    : nationalityFilter;
  const countryName = journeys.find((j) => j.nationality?.code === country)?.nationality?.name;

  const toggleCohort = (cohort: string) => {
    setCohortFilter((cur) => (cur === cohort ? '' : cohort));
    setPage(1);
  };

  const clearFilters = () => {
    setRiskFilter('');
    setCohortFilter('');
    setHospitalFilter('');
    setAreaFilter('');
    setNationalityFilter('');
    search.clear();
    setPage(1);
  };

  if (isLoading && !data) return <LoadingState message="กำลังโหลดข้อมูลฝากครรภ์..." />;
  if (error && !data) {
    return (
      <ErrorState
        message="ไม่สามารถโหลดทะเบียนฝากครรภ์ได้"
        detail={error instanceof Error ? error.message : String(error)}
        remedy={NETWORK_RETRY_REMEDY}
        onRetry={() => mutate()}
      />
    );
  }

  const pagination = data?.pagination ?? {
    total: 0,
    page: 1,
    perPage: LIST_PAGE.perPage,
    totalPages: 1,
  };
  const parts = ancRiskParts(counts);

  return (
    <ListPageLayout
      scene="anc"
      {...pregnanciesHeadline(
        counts?.total ?? null,
        opsCounts?.overdueEdc ?? null,
        watchCounts?.pihDanger ?? null,
      )}
      subtitle={`ไม่รวมรายที่คลอดแล้ว อายุครรภ์เกิน ${ANC_MAX_GA_WEEKS} สัปดาห์ หรือขาดการติดตามเกิน ${ANC_LAST_VISIT_MAX_AGE_DAYS} วัน`}
      updatedAt={lastUpdatedAt}
      stale={
        error
          ? {
              message: 'การเชื่อมต่อล้มเหลว — แสดงทะเบียนฝากครรภ์เดิมจากแคช',
              onRetry: () => void mutate(),
              refreshSeconds: LIST_PAGE.refreshMs / 1000,
            }
          : null
      }
    >
      <SectionCard title="กลุ่มที่ต้องติดตาม" description="กดตัวเลขเพื่อดูเฉพาะรายชื่อกลุ่มนั้น กดซ้ำเพื่อยกเลิก">
        <CohortTiles
          defs={COHORTS}
          counts={opsCounts}
          selected={cohortFilter}
          onSelect={toggleCohort}
        />
      </SectionCard>

      <SectionCard title="เฝ้าระวังความดันสูงและตกเลือด" description={WATCH_PROVISIONAL_TH}>
        <CohortTiles
          defs={WATCH_COHORTS}
          counts={watchCounts}
          selected={cohortFilter}
          onSelect={toggleCohort}
        />
      </SectionCard>

      <SectionCard title="คัดกรองเบาหวานและดาวน์ซินโดรม" description={SCREENING_SOURCE_TH}>
        <CohortTiles
          defs={SCREENING_COHORTS}
          counts={screeningCounts}
          selected={cohortFilter}
          onSelect={toggleCohort}
        />
      </SectionCard>

      <SectionCard
        title="ระดับความเสี่ยง"
        actions={
          <HintButton
            label="ระดับความเสี่ยง"
            title="ระดับความเสี่ยงจากแบบคัดกรอง ANC"
            body={RISK_HINT}
            className="text-ink-muted"
          />
        }
      >
        <SplitBar label="ระดับความเสี่ยง" unit="ราย" parts={parts} />
        <SplitLegend
          label="กรองตามระดับความเสี่ยง"
          unit="ราย"
          parts={parts}
          value={riskFilter}
          onSelect={(k) => {
            setRiskFilter((r) => (r === k ? '' : k));
            setPage(1);
          }}
          className="mt-3"
        />
      </SectionCard>

      <SectionCard
        title="รายชื่อหญิงตั้งครรภ์"
        actions={
          <span className="text-label text-ink-muted">
            ทั้งหมด {pagination.total.toLocaleString('en-US')} ราย
          </span>
        }
      >
        <FilterBar active={hasActiveFilters} onClear={clearFilters}>
          <SearchField
            label="ค้นหา"
            value={search.search}
            onChange={search.setSearch}
            placeholder="ชื่อ / HN / โรงพยาบาล"
          />
          <FilterSelect
            label="โรงพยาบาล"
            testId="filter-hospital"
            value={hospitalFilter}
            onChange={(v) => {
              setHospitalFilter(v);
              setPage(1);
            }}
            options={[
              { value: '', label: 'ทุกโรงพยาบาล' },
              ...hospitalCounts.map((h) => ({ value: h.id, label: `${h.name} (${h.count})` })),
            ]}
          />
          <FilterSelect
            label="สัญชาติ"
            value={nationalityFilter}
            onChange={(v) => {
              setNationalityFilter(v);
              setPage(1);
            }}
            options={[
              { value: '', label: 'ทุกสัญชาติ' },
              ...NATIONALITY_FILTERS,
              ...(country ? [{ value: country, label: countryName ?? `รหัส ${country}` }] : []),
            ]}
          />
          <FilterSelect
            label="เรียงตาม"
            testId="sort-select"
            value={sortBy}
            onChange={(v) => {
              setSortBy(v);
              setPage(1);
            }}
            options={SORT_OPTIONS}
            isFilter={false}
          />
        </FilterBar>
        {areaFilter && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 text-label text-ink">
            <span>
              ที่อยู่ {data?.areaName ?? 'ไม่พบพื้นที่นี้'}
              <span className="font-normal text-ink-muted"> {HOME_ADDRESS_NOTE_TH}</span>
            </span>
            <Link href="/map" className="text-brand hover:underline">
              กลับไปแผนที่
            </Link>
          </p>
        )}
        <div className="mt-4">
          <ResponsiveTable<JourneyListItem>
            caption="รายชื่อหญิงตั้งครรภ์"
            cardListLabel="รายชื่อหญิงตั้งครรภ์"
            columns={COLUMNS}
            rows={journeys}
            rowKey={(j) => j.id}
            rowAttrs={(j) => ({
              'data-testid': `journey-row-${j.id}`,
              'data-due': classifyEdcDue(j.edc),
              'data-followup': classifyAncFollowup(j.lastAncDate),
              'data-age-flag': ageFlag(j.age),
            })}
            onRowClick={(j) => router.push(`/pregnancies/${j.id}`)}
            rowLabel={(j) => `เปิดข้อมูลการตั้งครรภ์ ${maskName(j.name)} HN ${j.hn}`}
            renderCard={(j) => <JourneyCard journey={j} />}
            empty={
              <EmptyState
                title="ไม่พบข้อมูลฝากครรภ์"
                description={
                  hasActiveFilters
                    ? 'ไม่มีรายที่ตรงกับตัวกรอง — กด ล้างตัวกรอง เพื่อดูทั้งหมด'
                    : 'ยังไม่มีข้อมูลฝากครรภ์ในทะเบียน — ข้อมูลจะปรากฏเมื่อโรงพยาบาลซิงค์จาก HOSxP'
                }
                action={
                  hasActiveFilters ? <ClearFiltersButton onClick={clearFilters} /> : undefined
                }
              />
            }
          />
        </div>
        <Pagination pagination={pagination} unit="ราย" onPageChange={setPage} />
      </SectionCard>
    </ListPageLayout>
  );
}

// useSearchParams (dashboard deep links) needs a Suspense boundary in
// prerendered app-router pages.
export default function PregnanciesPage() {
  return (
    <Suspense fallback={<LoadingState message="กำลังโหลด..." />}>
      <PregnanciesBoard />
    </Suspense>
  );
}
