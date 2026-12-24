// One hospital: its labour ward and its ANC register. Two cards say how each
// stands and choose the list; beside the list, a summary of the woman under
// the pointer. Rules live in src/services/hospital-console.ts.
'use client';

import { use, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { ArrowLeft } from 'lucide-react';
import { IncomingPregnancies } from '@/components/hospital/IncomingPregnancies';
import { LaborList } from '@/components/hospital/LaborList';
import { LaborSummary } from '@/components/hospital/LaborSummary';
import { PartographCoverage } from '@/components/hospital/PartographCoverage';
import { PregnancyRegister } from '@/components/hospital/PregnancyRegister';
import { PregnancySummary } from '@/components/hospital/PregnancySummary';
import { RegisterCard } from '@/components/hospital/RegisterCard';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { ancRiskParts } from '@/components/shared/anc-risk-parts';
import { ConnectionStatus } from '@/components/shared/ConnectionStatus';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { KpiGrid } from '@/components/shared/KpiGrid';
import { KpiTile } from '@/components/shared/KpiTile';
import { ListPageLayout } from '@/components/shared/ListPageLayout';
import { LoadingState } from '@/components/shared/LoadingState';
import { SectionCard } from '@/components/shared/SectionCard';
import type { SplitPart } from '@/components/shared/SplitBar';
import { ANC_REGISTRY_CRITERIA_TH } from '@/config/anc-freshness';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { HOSPITAL_LEVELS } from '@/config/hospitals';
import { consoleHeadline } from '@/config/page-headlines';
import { RISK_LEVELS } from '@/config/risk-levels';
import { NETWORK_RETRY_REMEDY } from '@/lib/actionable-errors';
import { hasRecentData } from '@/lib/sync-age';
import { preferredScrollBehavior } from '@/lib/scroll-preview';
import {
  dueWithinDays,
  groupByTrimester,
  hasLaborAlarm,
  isAncVisitOverdue,
  isNearSecondStage,
  laborRiskCounts,
  sortByUrgency,
} from '@/services/hospital-console';
import type { JourneyListResponse } from '@/types/api';
import {
  RiskLevel,
  type ConnectionStatus as ConnectionStatusEnum,
  type HospitalLevel,
} from '@/types/domain';
import type {
  ConsoleLaborPatient,
  ConsoleLaborResponse,
  IncomingPregnanciesResponse,
} from '@/types/hospital-console';

type Register = 'labor' | 'anc';

function laborRiskParts(patients: readonly ConsoleLaborPatient[]): SplitPart[] {
  const counts = laborRiskCounts(patients);
  const part = (key: string, level: RiskLevel, count: number, swatch: string): SplitPart => ({
    key,
    label: RISK_LEVELS[level].labelTh,
    count,
    swatch,
  });
  return [
    part('low', RiskLevel.LOW, counts.low, 'bg-risk-low'),
    part('medium', RiskLevel.MEDIUM, counts.medium, 'bg-risk-medium'),
    part('high', RiskLevel.HIGH, counts.high, 'bg-risk-high'),
    // Not scored is not low risk; shown only when there is someone in it.
    ...(counts.unscored > 0
      ? [
          {
            key: 'unscored',
            label: 'ยังไม่มีคะแนน',
            count: counts.unscored,
            swatch: 'bg-ink-subtle',
          },
        ]
      : []),
  ];
}

/** "แสดง 500 จาก 612 ราย", or nothing when the list is complete. */
function Truncated({ shown, total }: { shown: number; total: number }) {
  if (shown >= total) return null;
  return (
    <span className="text-label whitespace-nowrap text-ink-muted">
      แสดง {shown.toLocaleString('en-US')} จาก {total.toLocaleString('en-US')} ราย
    </span>
  );
}

export default function HospitalConsolePage({ params }: { params: Promise<{ hcode: string }> }) {
  const { hcode } = use(params);
  const [register, setRegister] = useState<Register>('labor');
  const [pointedLabor, setPointedLabor] = useState<string | null>(null);
  const [pointedAnc, setPointedAnc] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const {
    data: laborData,
    isLoading: laborLoading,
    error: laborError,
    mutate: laborMutate,
    // The route defaults to 20 rows, below the largest ward census (34–39).
  } = useSWR<ConsoleLaborResponse>(`/api/hospitals/${hcode}/patients?per_page=500`, {
    refreshInterval: 30000,
  });
  const {
    data: ancData,
    isLoading: ancLoading,
    error: ancError,
    mutate: ancMutate,
    // Above the largest register, so the list does not silently drop women.
  } = useSWR<JourneyListResponse>(
    `/api/hospitals/${hcode}/journeys?stage=PREGNANCY&per_page=1000`,
    { refreshInterval: 60000 },
  );
  // Women elsewhere whose hospital will send them here to deliver. Only hub
  // hospitals have any.
  const { data: incoming } = useSWR<IncomingPregnanciesResponse>(
    `/api/hospitals/${hcode}/incoming-pregnancies?min_ga=${HOSPITAL_CONSOLE.referInMinGaWeeks}`,
    { refreshInterval: 60000 },
  );

  const hospital = laborData?.hospital;
  const hospitalName = hospital?.name ?? `รหัส ${hcode}`;
  useSetBreadcrumbs([
    { label: 'แดชบอร์ด', href: '/' },
    { label: 'โรงพยาบาล', href: '/hospitals' },
    { label: hospitalName },
  ]);

  const labor = useMemo(() => sortByUrgency(laborData?.patients ?? []), [laborData]);
  const laborFigures = useMemo(
    () => ({
      parts: laborRiskParts(labor),
      alarms: labor.filter((p) => hasLaborAlarm(p)).length,
      nearSecondStage: labor.filter(isNearSecondStage).length,
    }),
    [labor],
  );
  const journeys = useMemo(() => ancData?.journeys ?? [], [ancData]);
  const ancFigures = useMemo(
    () => ({
      groups: groupByTrimester(journeys),
      overdue: journeys.filter((j) => isAncVisitOverdue(j.lastAncDate)).length,
      dueSoon: dueWithinDays(journeys, HOSPITAL_CONSOLE.ancDueWithinDays),
    }),
    [journeys],
  );
  // Totals are the server's counts; the rows can be capped.
  const laborTotal = laborData ? (laborData.pagination?.total ?? labor.length) : null;
  const ancTotal = ancData?.pagination.total ?? null;

  // The summary follows the pointer; before that, the first row of the list.
  const laborShown = labor.find((p) => p.an === pointedLabor) ?? labor[0];
  const ancShown =
    journeys.find((j) => j.id === pointedAnc)?.id ?? ancFigures.groups[0]?.rows[0]?.id ?? null;

  // Both feeds first: a half-empty page would flash "no patients".
  if (laborLoading || ancLoading) return <LoadingState message="กำลังโหลดข้อมูลโรงพยาบาล…" />;
  if (laborError && ancError && !laborData && !ancData) {
    return (
      <ErrorState
        message="ไม่สามารถโหลดข้อมูลโรงพยาบาลได้"
        detail={laborError instanceof Error ? laborError.message : String(laborError ?? ancError)}
        remedy={NETWORK_RETRY_REMEDY}
        onRetry={() => {
          laborMutate();
          ancMutate();
        }}
      />
    );
  }

  const choose = (next: Register) => {
    setRegister(next);
    // On a phone the list starts below both cards; bring it into view.
    const list = listRef.current;
    if (list && list.getBoundingClientRect().top > window.innerHeight * 0.75) {
      list.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'start' });
    }
  };

  const level = hospital?.level ? HOSPITAL_LEVELS[hospital.level as HospitalLevel] : undefined;
  const { alarms, nearSecondStage } = laborFigures;
  const triggers = incoming?.byTrigger;
  const hasSummary = register === 'labor' ? laborShown != null : ancShown !== null;

  const recent = hasRecentData(hospital?.lastSyncAt);

  return (
    <ListPageLayout
      scene="hospital"
      {...consoleHeadline(hospitalName, laborTotal, alarms, recent)}
      subtitle={[level?.nameTh, `รหัส ${hcode}`].filter(Boolean).join(' ')}
      updatedAt={hospital?.lastSyncAt ?? null}
      freshnessLabel="ซิงค์ล่าสุด"
      actions={
        <>
          <Link
            href="/hospitals"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-surface-card px-4 text-label text-ink outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            รายชื่อโรงพยาบาล
          </Link>
          {hospital?.connectionStatus && (
            <ConnectionStatus
              status={hospital.connectionStatus as ConnectionStatusEnum}
              className="h-10 rounded-full border border-border bg-surface-card px-4 text-label"
            />
          )}
        </>
      }
    >
      {/* One feed can fail while the other keeps its cached data, so say which. */}
      {laborError && (
        <ErrorState
          variant="banner"
          message="โหลดข้อมูลห้องคลอดไม่สำเร็จ กำลังแสดงข้อมูลเดิม"
          remedy="ระบบจะลองใหม่อัตโนมัติ หรือกด ลองใหม่"
          onRetry={() => laborMutate()}
        />
      )}
      {ancError && (
        <ErrorState
          variant="banner"
          message="โหลดข้อมูลฝากครรภ์ไม่สำเร็จ กำลังแสดงข้อมูลเดิม"
          remedy="ระบบจะลองใหม่อัตโนมัติ หรือกด ลองใหม่"
          onRetry={() => ancMutate()}
        />
      )}

      <div className="grid grid-cols-1 gap-6 @min-[900px]:grid-cols-2">
        <RegisterCard
          title="ห้องคลอด"
          total={laborTotal}
          totalTestId="kpi-labor-total"
          parts={laborFigures.parts}
          selected={register === 'labor'}
          onSelect={() => choose('labor')}
        >
          <KpiGrid flat count={3}>
            <KpiTile
              testId="kpi-labor-alarms"
              label="มีสัญญาณเตือน"
              count={alarms}
              tone="high"
              sub={alarms > 0 ? 'ตรวจสอบทันที' : undefined}
              hint={{
                title: 'มีสัญญาณเตือน',
                body: `ค่าล่าสุดเข้าเกณฑ์อย่างน้อยหนึ่งข้อ: ความดันตั้งแต่ ${HOSPITAL_CONSOLE.bpSevere.sbp}/${HOSPITAL_CONSOLE.bpSevere.dbp} หัวใจทารกนอกช่วง ${HOSPITAL_CONSOLE.fetalHeartNormal.min}–${HOSPITAL_CONSOLE.fetalHeartNormal.max} หรือคะแนน CPD สูง`,
              }}
            />
            <KpiTile
              testId="kpi-labor-second-stage"
              label={`ปากมดลูก ≥ ${HOSPITAL_CONSOLE.nearSecondStageCervixCm} ซม.`}
              count={nearSecondStage}
              sub="ใกล้ระยะเบ่งคลอด"
            />
            <KpiTile
              testId="kpi-refer-in"
              label={`จะส่งต่อมา (GA ≥ ${incoming?.minGaWeeks ?? HOSPITAL_CONSOLE.referInMinGaWeeks} สัปดาห์)`}
              count={incoming?.count ?? null}
              hint={{
                title: 'จะส่งต่อมา',
                body: `หญิงตั้งครรภ์ที่ฝากครรภ์ที่อื่นและเข้าเกณฑ์มาคลอดที่นี่: อายุครรภ์ ${triggers?.ga ?? 0} ราย น้ำหนักทารก ${triggers?.fw ?? 0} ราย ความเสี่ยง ${triggers?.risk ?? 0} ราย`,
              }}
            />
          </KpiGrid>
        </RegisterCard>
        <RegisterCard
          title="ทะเบียนฝากครรภ์"
          total={ancTotal}
          totalTestId="kpi-anc-total"
          hint={{ title: 'ทะเบียนฝากครรภ์ของโรงพยาบาล', body: ANC_REGISTRY_CRITERIA_TH }}
          parts={ancRiskParts(ancData?.counts ?? null)}
          selected={register === 'anc'}
          onSelect={() => choose('anc')}
        >
          <KpiGrid flat count={2}>
            <KpiTile
              testId="kpi-anc-overdue"
              label={`ห่างนัด ANC ≥ ${HOSPITAL_CONSOLE.ancOverdueAfterDays} วัน`}
              count={ancData ? ancFigures.overdue : null}
              tone="warn"
            />
            <KpiTile
              testId="kpi-anc-due-week"
              label={`ครบกำหนดคลอดใน ${HOSPITAL_CONSOLE.ancDueWithinDays} วัน`}
              count={ancData ? ancFigures.dueSoon : null}
            />
          </KpiGrid>
        </RegisterCard>
      </div>

      <div
        ref={listRef}
        className={
          hasSummary
            ? 'grid scroll-mt-[calc(var(--app-header-h,0px)+16px)] grid-cols-1 items-start gap-6 @min-[1000px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'
            : 'scroll-mt-[calc(var(--app-header-h,0px)+16px)]'
        }
      >
        {register === 'labor' ? (
          <SectionCard
            title="รายชื่อผู้คลอด"
            description={labor.length > 0 ? 'รายที่มีสัญญาณเตือนขึ้นก่อน แล้วเรียงตามคะแนน CPD' : undefined}
            actions={<Truncated shown={labor.length} total={laborTotal ?? 0} />}
          >
            {labor.some((p) => !p.watch || !p.latest) && (
              <p role="status" className="mb-4 text-label text-warn-text">
                ยังโหลดสัญญาณชีพของบางรายไม่ได้ แถวที่ไม่มีป้ายเตือนไม่ได้แปลว่าปกติ ให้ดูที่หน้าผู้คลอด ระบบจะลองใหม่ภายใน
                30 วินาที
              </p>
            )}
            {labor.length === 0 ? (
              <EmptyState
                illustration="ward"
                title={
                  !laborData
                    ? 'ยังโหลดรายชื่อผู้คลอดไม่ได้'
                    : recent
                      ? 'ไม่มีผู้คลอดในขณะนี้'
                      : 'ยังไม่ทราบว่ามีผู้คลอดหรือไม่'
                }
                description={
                  !laborData
                    ? 'กด ลองใหม่ ที่แถบแจ้งเตือนด้านบน'
                    : recent
                      ? 'รายชื่อจะปรากฏเมื่อโรงพยาบาลรับผู้คลอดเข้าห้องคลอดใน HOSxP'
                      : 'ไม่ได้รับข้อมูลจากโรงพยาบาลนี้ใน 24 ชม. ที่ผ่านมา รายชื่อจะปรากฏเมื่อมีข้อมูลเข้ามาอีกครั้ง'
                }
              />
            ) : (
              <LaborList
                patients={labor}
                hcode={hcode}
                selected={laborShown?.an ?? null}
                onSelect={setPointedLabor}
              />
            )}
          </SectionCard>
        ) : (
          <SectionCard
            title="รายชื่อหญิงตั้งครรภ์"
            description={journeys.length > 0 ? 'ใกล้คลอดขึ้นก่อน แล้วเรียงตามความเสี่ยง' : undefined}
            actions={<Truncated shown={journeys.length} total={ancTotal ?? 0} />}
          >
            {journeys.length === 0 ? (
              <EmptyState
                title={ancData ? 'ยังไม่มีหญิงตั้งครรภ์ลงทะเบียนกับโรงพยาบาลนี้' : 'ยังโหลดทะเบียนฝากครรภ์ไม่ได้'}
                description={
                  ancData
                    ? 'รายชื่อจะปรากฏเมื่อโรงพยาบาลซิงค์ทะเบียนฝากครรภ์จาก HOSxP'
                    : 'กด ลองใหม่ ที่แถบแจ้งเตือนด้านบน'
                }
              />
            ) : (
              <PregnancyRegister
                groups={ancFigures.groups}
                selected={ancShown}
                onSelect={setPointedAnc}
              />
            )}
          </SectionCard>
        )}

        {hasSummary && (
          <section
            aria-label="ข้อมูลสรุป"
            className="sticky top-[calc(var(--app-header-h,0px)+16px)] hidden max-h-[calc(100dvh_-_var(--app-header-h,0px)_-_32px)] overflow-y-auto rounded-2xl bg-surface-card p-5 shadow-soft @min-[1000px]:block"
          >
            {register === 'labor'
              ? laborShown && <LaborSummary patient={laborShown} hcode={hcode} />
              : ancShown && <PregnancySummary journeyId={ancShown} />}
          </section>
        )}
      </div>

      {register === 'labor' && <PartographCoverage audit={laborData?.partographAudit} />}
      <IncomingPregnancies data={incoming} />
    </ListPageLayout>
  );
}
