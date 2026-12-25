'use client';
// One labour patient, read-only: what needs attention, the five figures she is
// judged by, then her readings beside what makes up the CPD score. Data comes
// from usePatient / usePartogram / useMaternalScreenings with a debounced SSE
// refresh. The partograph renders at its native width inside a scrolling card.

import { use, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, HeartPulse, History, LineChart, Printer, Waves } from 'lucide-react';
import { debounceLeadingTrailing, SSE_REFRESH_DEBOUNCE_MS } from '@/lib/debounce';
import { useHealthHistory } from '@/hooks/useHealthHistory';
import { usePatient } from '@/hooks/usePatient';
import { usePartogram } from '@/hooks/usePartogram';
import { useMaternalScreenings } from '@/hooks/useMaternalScreenings';
import { useSSE } from '@/hooks/useSSE';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { PatientHeader } from '@/components/patient/PatientHeader';
import { ReferralBanner } from '@/components/patient/ReferralBanner';
import { StickyPatientHeader } from '@/components/patient/StickyPatientHeader';
import { LaborProgressCard } from '@/components/patient/LaborProgressCard';
import { MaternalScreeningCard } from '@/components/patient/MaternalScreeningCard';
import { ContractionTable } from '@/components/patient/ContractionTable';
import { PrintForm } from '@/components/patient/PrintForm';
import { HealthHighlightsCard } from '@/components/patient/history/HealthHighlightsCard';
import { HistoryTable } from '@/components/patient/history/HistoryTable';
import { HistoryTrends } from '@/components/patient/history/HistoryTrends';
import { JourneyLabPanel } from '@/components/patient/JourneyLabPanel';
import { AdmissionCard } from '@/components/patient/detail/AdmissionCard';
import { AncSummaryCard } from '@/components/patient/detail/AncSummaryCard';
import { CpdFactorsCard } from '@/components/patient/detail/CpdFactorsCard';
import { ReferralHistoryCard } from '@/components/patient/detail/ReferralHistoryCard';
import { NewbornOutcomesCard } from '@/components/patient/detail/NewbornOutcomesCard';
import { PartographWorkspace, cdssTabBadge } from '@/components/patient/detail/PartographWorkspace';
import { PatientFactsStrip } from '@/components/patient/detail/PatientFactsStrip';
import { MaternalWatchCard } from '@/components/patient/detail/MaternalWatchCard';
import { VitalsCard } from '@/components/patient/detail/VitalsCard';
import { HighRiskAlert } from '@/components/shared/HighRiskAlert';
import { LoadingState } from '@/components/shared/LoadingState';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { maskName } from '@/lib/pii-mask';
import { cn } from '@/lib/utils';
import { describePatientLoadError } from '@/lib/actionable-errors';
import { RiskLevel } from '@/types/domain';
import { RISK_LEVELS, isHighRisk } from '@/config/risk-levels';
import { STATUS_TONE, type StatusTone } from '@/config/status-tone';
import { patientAttention, vitalReadings } from '@/services/patient-findings';

type WorkspaceTab = 'summary' | 'partograph' | 'contractions' | 'history';

const TABS: Array<{ k: WorkspaceTab; label: string; icon: typeof HeartPulse }> = [
  { k: 'summary', label: 'สรุป', icon: HeartPulse },
  { k: 'partograph', label: 'พาร์โทกราฟ', icon: LineChart },
  { k: 'contractions', label: 'การหดรัดตัว', icon: Waves },
  { k: 'history', label: 'ประวัติ', icon: History },
];

function badgeClass(tone: StatusTone): string {
  return cn(STATUS_TONE[tone].border, STATUS_TONE[tone].text);
}

export default function PatientDetailPage({ params }: { params: Promise<{ an: string }> }) {
  const { an: patientId } = use(params);
  const router = useRouter();
  const mainHeaderRef = useRef<HTMLDivElement>(null);
  // Frozen render-time anchor (react-hooks/purity forbids Date.now() in render).
  const [now] = useState<number>(() => Date.now());

  const {
    patient,
    cpdScore,
    journeyContext,
    watch,
    latest,
    vitals,
    contractions,
    isLoading,
    error,
    vitalsError,
    contractionsError,
    mutate,
    mutateVitals,
    mutateContractions,
  } = usePatient(patientId);
  const { partogram, error: partogramError, mutate: mutatePartogram } = usePartogram(patientId);
  // SEPARATE hook, not folded into usePatient's composite isLoading (GC-U4 /
  // plan Task U3) — this provisional, flag-gated feed must never block first
  // paint of the rest of the page.
  const screenings = useMaternalScreenings(patientId);
  // Her earlier visits, kept by pregnancy; also apart from the first paint.
  const journeyId = journeyContext?.journeyId ?? null;
  const earlier = useHealthHistory(journeyId, patient?.id);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('summary');

  useSetBreadcrumbs([{ label: 'แดชบอร์ด', href: '/' }, { label: `AN ${patientId}` }]);

  // Debounced SSE reaction (2026-07-17 incident: refetch-per-event across
  // continuous sync cycles). Stable across renders via the SWR mutates.
  const screeningsMutate = screenings.mutate;
  const earlierMutate = earlier.mutate;
  const debouncedSseRefresh = useMemo(
    () =>
      debounceLeadingTrailing(() => {
        mutate();
        screeningsMutate();
        void earlierMutate();
      }, SSE_REFRESH_DEBOUNCE_MS),
    [mutate, screeningsMutate, earlierMutate],
  );
  useSSE({ onPatientUpdate: debouncedSseRefresh, onSyncComplete: debouncedSseRefresh });

  if (isLoading) return <LoadingState message="กำลังโหลดข้อมูลผู้คลอด..." />;

  if (error || !patient) {
    // /api/patients/[an] returns 400 (bad id format) / 404 / 500. No error
    // and no patient also means not found.
    const e = describePatientLoadError(error ?? { status: 404 });
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-5 md:px-6">
        <ErrorState
          message={e.message}
          remedy={e.remedy}
          detail={e.detail}
          onRetry={() => void mutate()}
        />
        <Link href="/" className="text-label text-brand underline">
          กลับหน้าแดชบอร์ด
        </Link>
      </div>
    );
  }

  const latestVitalAt = vitals.length > 0 ? vitals[vitals.length - 1].measuredAt : null;

  // Secondary feeds (vitals / contractions / partograph) load independently of
  // the main patient detail. When one fails we keep the detail on screen and
  // surface a non-blocking banner naming the failed feed(s); onRetry revalidates
  // only those feeds. The partograph tab additionally distinguishes its own
  // error state from the "no data yet" empty state.
  // Maternal-screening fetch failures only join the shared banner when the
  // feature is actually visible (uiEnabled) — flag-on failures surface via
  // the banner; flag-off failures stay silent in the UI by design (GC-U3 —
  // the route logs server-side; the enabling operator verifies the section
  // during rollout per spec 17.2 step 4).
  const screeningsFailed = Boolean(screenings.error) && screenings.uiEnabled;
  const failedFeeds = [
    { failed: Boolean(vitalsError), label: 'สัญญาณชีพ', retry: mutateVitals },
    { failed: Boolean(contractionsError), label: 'การหดรัดตัว', retry: mutateContractions },
    { failed: Boolean(partogramError), label: 'พาร์โทกราฟ', retry: mutatePartogram },
    { failed: screeningsFailed, label: 'การคัดกรองความเสี่ยงมารดา', retry: screenings.mutate },
    { failed: Boolean(earlier.error), label: 'ประวัติการรักษา', retry: earlier.mutate },
  ]
    .filter((f) => f.failed)
    .map(({ label, retry }) => ({ label, retry: () => void retry() }));

  // Once she has left, a score built on her last readings means nothing.
  const inHospital = patient.laborStatus === 'ACTIVE' || patient.laborStatus === 'DELIVERED';
  const badge = partogram ? cdssTabBadge(partogram.alerts) : null;
  const gpal = [
    patient.gravida != null ? `G${patient.gravida}` : null,
    patient.gaWeeks != null ? `GA${patient.gaWeeks}` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const partographHeader = {
    an: patient.an,
    hn: patient.hn,
    patientName: maskName(patient.name),
    gpal: gpal || undefined,
    age: patient.age != null ? String(patient.age) : undefined,
    admitAt: patient.admitDate,
  };
  const cpd = cpdScore
    ? { score: cpdScore.score, riskLevel: cpdScore.riskLevel as RiskLevel }
    : null;

  const actions = (
    <>
      <Button
        variant="outline"
        onClick={() => router.back()}
        className="h-10 rounded-full border-border bg-surface-card px-4 text-label text-ink hover:bg-brand-soft print:hidden"
      >
        <ArrowLeft aria-hidden="true" className="mr-1.5 h-4 w-4" />
        ย้อนกลับ
      </Button>
      <Dialog>
        <DialogTrigger
          render={
            <Button
              variant="outline"
              className="h-10 rounded-full border-border bg-surface-card px-4 text-label text-ink hover:bg-brand-soft print:hidden"
            />
          }
        >
          <Printer aria-hidden="true" className="mr-1.5 h-4 w-4" />
          พิมพ์
        </DialogTrigger>
        <DialogContent className="max-w-4xl">
          <PrintForm patient={patient} hospitalName={patient.hospital.name} vitals={vitals} />
          <div className="flex justify-end gap-2">
            <Button
              onClick={() => window.print()}
              className="bg-brand text-white hover:bg-brand-strong"
            >
              พิมพ์
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );

  return (
    <div className="@container min-h-full bg-surface-page">
      {cpdScore && isHighRisk(cpdScore.score) && (
        <HighRiskAlert score={cpdScore.score} an={patient.an} />
      )}

      <StickyPatientHeader
        name={patient.name}
        hn={patient.hn}
        an={patient.an}
        laborStatus={patient.laborStatus}
        hospitalName={patient.hospital.name}
        cpdScore={cpd}
        mainHeaderRef={mainHeaderRef}
      />

      <div ref={mainHeaderRef} data-testid="patient-header">
        <PatientHeader
          patient={patient}
          {...patientAttention({
            laborStatus: patient.laborStatus,
            readings: vitalReadings(vitals),
            cpdScore: cpd?.score ?? null,
            watch,
          })}
          actions={actions}
        />
      </div>

      <div className="flex flex-col gap-5 px-4 pb-8 md:px-8">
        {cpdScore && cpdScore.riskLevel !== RiskLevel.LOW && (
          <ReferralBanner
            score={cpdScore.score}
            riskLevel={cpdScore.riskLevel as RiskLevel}
            recommendation={
              cpdScore.recommendation ?? RISK_LEVELS[cpdScore.riskLevel as RiskLevel].action
            }
          />
        )}

        <PatientFactsStrip
          laborStatus={patient.laborStatus}
          gaWeeks={patient.gaWeeks}
          gaDay={patient.gaDay}
          admitDate={patient.admitDate}
          cervix={latest?.cervixCm ?? null}
          latestVitalAt={latestVitalAt}
          cpd={cpd}
        />

        {failedFeeds.length > 0 && (
          <ErrorState
            variant="banner"
            message={`โหลดข้อมูลบางส่วนไม่สำเร็จ: ${failedFeeds.map((f) => f.label).join(' / ')}`}
            remedy="กด ลองใหม่ เพื่อโหลดเฉพาะส่วนนี้อีกครั้ง ส่วนอื่นของหน้ายังเป็นข้อมูลล่าสุด"
            onRetry={() => failedFeeds.forEach((f) => f.retry())}
          />
        )}

        {earlier.history && <HealthHighlightsCard history={earlier.history} />}

        <div
          role="group"
          aria-label="มุมมองข้อมูลผู้คลอด"
          className="flex w-full gap-1 rounded-xl bg-surface-muted p-1 @min-[40rem]:w-fit print:hidden"
        >
          {TABS.map((t) => {
            const active = activeTab === t.k;
            const Icon = t.icon;
            return (
              <button
                key={t.k}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(t.k)}
                className={cn(
                  'inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-label whitespace-nowrap outline-none @min-[40rem]:px-4 focus-visible:ring-2 focus-visible:ring-brand',
                  active
                    ? 'bg-surface-card font-semibold text-brand-strong shadow-soft'
                    : 'text-ink-muted hover:text-ink',
                )}
              >
                <Icon aria-hidden="true" className="hidden h-4 w-4 @min-[40rem]:block" />
                {t.label}
                {t.k === 'partograph' && badge && (
                  <span
                    className={cn(
                      'rounded-full border px-2 text-caption font-semibold',
                      badgeClass(badge.tone),
                    )}
                  >
                    {badge.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'summary' && (
          <>
            {journeyContext && journeyContext.newborns.length > 0 && (
              <NewbornOutcomesCard newborns={journeyContext.newborns} />
            )}
            <div className="grid grid-cols-1 items-start gap-5 @min-[1000px]:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-5">
                {inHospital && <MaternalWatchCard watch={watch} />}
                <VitalsCard vitals={vitals} laborStatus={patient.laborStatus} />
                <LaborProgressCard
                  partogramEntries={partogram?.entries ?? null}
                  contractions={contractions}
                />
                <AdmissionCard values={patient} />
              </div>
              <CpdFactorsCard values={patient} cpd={cpdScore} />
            </div>
          </>
        )}

        {activeTab === 'partograph' && (
          <PartographWorkspace
            partogram={partogram}
            error={partogramError}
            onRetry={() => void mutatePartogram()}
            vitals={vitals}
            header={partographHeader}
          />
        )}

        {activeTab === 'contractions' && <ContractionTable contractions={contractions} />}

        {activeTab === 'history' && (
          <>
            {!journeyId && (
              <EmptyState
                title="ยังไม่มีประวัติย้อนหลัง"
                description="ยังไม่มีทะเบียนฝากครรภ์ที่ตรงกับผู้คลอดรายนี้ จึงยังเชื่อมกับการมาโรงพยาบาลครั้งก่อนไม่ได้"
              />
            )}
            {earlier.isLoading && <LoadingState message="กำลังโหลดประวัติการรักษา..." />}
            {earlier.history && (
              <>
                <HistoryTrends
                  title="แนวโน้มสัญญาณชีพและน้ำหนัก"
                  history={earlier.history}
                  visits={[]}
                />
                <HistoryTable
                  title="ทุกครั้งที่มาโรงพยาบาล"
                  entries={earlier.history.entries}
                />
              </>
            )}
            {journeyId && <JourneyLabPanel journeyId={journeyId} />}
          </>
        )}

        {/* Below the tabs, so these stay in reach whichever one is open. */}
        {journeyContext && <AncSummaryCard journey={journeyContext} now={now} />}
        {journeyContext && journeyContext.referrals.length > 0 && (
          <ReferralHistoryCard referrals={journeyContext.referrals} />
        )}

        {/* Maternal labour-triage screening (shadow mode). The API decides
            `uiEnabled` from MATERNAL_SCREEN_UI_ENABLED; when it is off this
            renders nothing at all (GC-U3). */}
        {screenings.uiEnabled && (
          <MaternalScreeningCard
            data={{
              latest: screenings.latest,
              history: screenings.history,
              nextCursor: screenings.nextCursor,
              uiEnabled: screenings.uiEnabled,
            }}
            isLoading={screenings.isLoading}
            error={screenings.error}
            onRetry={() => screenings.mutate()}
          />
        )}
      </div>
    </div>
  );
}
