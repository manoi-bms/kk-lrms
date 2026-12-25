'use client';
// One pregnancy, read-only: what needs attention, the figures she is followed
// by, then why she is at risk and what is due beside her visits and results.
// The rules are in journey-findings, anc-clinical and maternal-watch; what is
// not in the record is said to be missing, never taken for normal.

import { use, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import useSWR from 'swr';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { JourneyLabPanel } from '@/components/patient/JourneyLabPanel';
import { MaternalWatchCard } from '@/components/patient/detail/MaternalWatchCard';
import { NewbornOutcomesCard } from '@/components/patient/detail/NewbornOutcomesCard';
import { ReferralHistoryCard } from '@/components/patient/detail/ReferralHistoryCard';
import { HealthHighlightsCard } from '@/components/patient/history/HealthHighlightsCard';
import { goesBeyondAntenatal, HistoryTable } from '@/components/patient/history/HistoryTable';
import { HistoryTrends } from '@/components/patient/history/HistoryTrends';
import { CareCard } from '@/components/pregnancy/CareCard';
import { CareScheduleCard } from '@/components/pregnancy/CareScheduleCard';
import { DownScreeningCard } from '@/components/pregnancy/DownScreeningCard';
import { GlucoseScreeningCard } from '@/components/pregnancy/GlucoseScreeningCard';
import { LaborAdmissionNotice } from '@/components/pregnancy/LaborAdmissionNotice';
import { PregnancyFactsStrip } from '@/components/pregnancy/PregnancyFactsStrip';
import { PregnancyHeader } from '@/components/pregnancy/PregnancyHeader';
import { PregnancyRiskCard } from '@/components/pregnancy/PregnancyRiskCard';
import { VaccineScanCard } from '@/components/pregnancy/VaccineScanCard';
import { VisitHistory } from '@/components/pregnancy/VisitHistory';
import { ErrorState } from '@/components/shared/ErrorState';
import { InlineNotice } from '@/components/shared/InlineNotice';
import { KeyLabFacts } from '@/components/shared/KeyLabFacts';
import { LoadingState } from '@/components/shared/LoadingState';
import { SectionCard } from '@/components/shared/SectionCard';
import { Button } from '@/components/ui/button';
import { ANC_LAB_SEROLOGY_WITHHELD_NOTE } from '@/config/anc-lab-display';
import { useHealthHistory } from '@/hooks/useHealthHistory';
import { useSSE } from '@/hooks/useSSE';
import { describeJourneyLoadError } from '@/lib/actionable-errors';
import { debounceLeadingTrailing, SSE_REFRESH_DEBOUNCE_MS } from '@/lib/debounce';
import { maskName } from '@/lib/pii-mask';
import { journeyAttention, readVisits } from '@/services/journey-findings';
import type { JourneyDetailResponse } from '@/types/api';

const REFRESH_INTERVAL_MS = 60_000;

export default function JourneyDetailPage({ params }: { params: Promise<{ journeyId: string }> }) {
  const { journeyId } = use(params);
  const router = useRouter();
  const { data, error, isLoading, mutate } = useSWR<JourneyDetailResponse>(
    `/api/journeys/${journeyId}`,
    { refreshInterval: REFRESH_INTERVAL_MS },
  );
  const earlier = useHealthHistory(journeyId);
  const earlierMutate = earlier.mutate;
  const refresh = useMemo(
    () =>
      debounceLeadingTrailing(() => {
        void mutate();
        void earlierMutate();
      }, SSE_REFRESH_DEBOUNCE_MS),
    [mutate, earlierMutate],
  );
  useSSE({ onPatientUpdate: refresh, onSyncComplete: refresh });
  const visits = useMemo(() => readVisits(data?.ancVisits ?? []), [data?.ancVisits]);

  useSetBreadcrumbs([
    { label: 'แดชบอร์ด', href: '/' },
    { label: 'ฝากครรภ์', href: '/pregnancies' },
    { label: data?.journey?.name ? maskName(data.journey.name) : 'ข้อมูลการตั้งครรภ์' },
  ]);

  if (isLoading) return <LoadingState message="กำลังโหลดข้อมูลการฝากครรภ์..." />;

  if (!data?.journey) {
    const e = describeJourneyLoadError(error ?? { status: 404 });
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-5 md:px-6">
        <ErrorState
          message={e.message}
          remedy={e.remedy}
          detail={e.detail}
          onRetry={() => void mutate()}
        />
        <Link href="/pregnancies" className="text-label text-brand underline">
          กลับหน้าฝากครรภ์
        </Link>
      </div>
    );
  }

  const { journey, referrals, newborns, laborAdmission, serologyWithheld, screening } = data;
  const pregnant = journey.careStage === 'PREGNANCY';
  const delivered = !pregnant && journey.careStage !== 'LABOR';
  const everyVisit = earlier.history?.entries ?? [];

  return (
    <div className="@container min-h-full bg-surface-page">
      {error && (
        <ErrorState
          variant="banner"
          message="อัปเดตข้อมูลไม่สำเร็จ กำลังแสดงข้อมูลล่าสุดที่โหลดไว้"
          remedy="ตรวจสอบเครือข่ายแล้วกด ลองใหม่"
          onRetry={() => void mutate()}
        />
      )}
      <PregnancyHeader
        journey={journey}
        assessment={data.ancAssessment}
        {...journeyAttention({ journey, visits, watch: data.watch, screening })}
        actions={
          <Button
            variant="outline"
            onClick={() => router.back()}
            className="h-10 rounded-full border-border bg-surface-card px-4 text-label text-ink hover:bg-brand-soft print:hidden"
          >
            <ArrowLeft aria-hidden="true" className="mr-1.5 h-4 w-4" />
            ย้อนกลับ
          </Button>
        }
      />

      <div className="flex flex-col gap-5 px-4 pb-8 md:px-8">
        {laborAdmission && <LaborAdmissionNotice admission={laborAdmission} />}
        <PregnancyFactsStrip journey={journey} visits={visits} />
        {earlier.history && <HealthHighlightsCard history={earlier.history} />}
        {earlier.error && (
          <ErrorState
            variant="banner"
            message="โหลดประวัติการรักษาไม่สำเร็จ แสดงเฉพาะข้อมูลฝากครรภ์"
            remedy="กด ลองใหม่ เพื่อโหลดประวัติอีกครั้ง"
            onRetry={() => void earlier.mutate()}
          />
        )}

        <div className="grid grid-cols-1 items-start gap-5 @min-[1160px]:grid-cols-[minmax(0,1fr)_22rem]">
          {/* First in the page, so a phone shows the risk before the history. */}
          <aside
            data-testid="journey-rail"
            aria-label="ความเสี่ยงและนัด"
            className="flex min-w-0 flex-col gap-5 @min-[1160px]:order-last"
          >
            <PregnancyRiskCard data={data} />
            {pregnant && <MaternalWatchCard watch={data.watch ?? null} readFrom="การฝากครรภ์" />}
            {/* She still needs a sugar test after the birth, if she had diabetes. */}
            {(!delivered || screening?.glucose.status === 'diabetes') && (
              <GlucoseScreeningCard glucose={screening?.glucose ?? null} />
            )}
            {pregnant && (
              <DownScreeningCard down={screening?.down ?? null} withheld={serologyWithheld} />
            )}
            {!delivered && <CareScheduleCard data={data} visits={visits} />}
            <CareCard journey={journey} visits={visits} />
            {referrals.length > 0 && <ReferralHistoryCard referrals={referrals} />}
          </aside>

          <div className="flex min-w-0 flex-col gap-5">
            {newborns.length > 0 && <NewbornOutcomesCard newborns={newborns} />}
            <HistoryTrends
              title="แนวโน้มสัญญาณชีพและน้ำหนัก"
              history={earlier.history}
              visits={visits}
            />
            <VisitHistory visits={visits} />
            {goesBeyondAntenatal(everyVisit) && (
              <HistoryTable title="ทุกครั้งที่มาโรงพยาบาล" entries={everyVisit} />
            )}
            <SectionCard title="ผลตรวจสำคัญ">
              {serologyWithheld && (
                <InlineNotice tone="info" className="mb-4">
                  <span data-testid="serology-withheld-note">{ANC_LAB_SEROLOGY_WITHHELD_NOTE}</span>
                </InlineNotice>
              )}
              <KeyLabFacts data={data} />
            </SectionCard>
            <JourneyLabPanel journeyId={journeyId} />
            <VaccineScanCard journey={journey} visits={visits} />
          </div>
        </div>
      </div>
    </div>
  );
}
