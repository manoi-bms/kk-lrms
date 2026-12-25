// Provincial dashboard `/`: how many women are in labour, who to look at
// first, and what is overdue. A thin composition over useProvinceDashboard
// (SWR + debounced SSE + browser poll) and the sections in
// src/components/dashboard/province/. The kiosk keeps its own frozen dark
// layout (KioskDashboard).
// Spec: docs/superpowers/specs/2026-12-24-ui-redesign-v2-design.md
'use client';

import { useState } from 'react';
import { NETWORK_RETRY_REMEDY } from '@/lib/actionable-errors';
import { useSetBreadcrumbs } from '@/components/layout/BreadcrumbContext';
import { useKioskMode } from '@/hooks/useKioskMode';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useProvinceDashboard } from '@/hooks/useProvinceDashboard';
import { useScene3d } from '@/hooks/useScene3d';
import { SceneHeader } from '@/components/shared/SceneHeader';
import { LoadingState } from '@/components/shared/LoadingState';
import { ErrorState } from '@/components/shared/ErrorState';
import { HospitalDetailDialog } from '@/components/dashboard/HospitalDetailDialog';
import { ShiftSummary } from '@/components/dashboard/ShiftSummary';
import { KioskDashboard } from '@/components/dashboard/province/KioskDashboard';
import { DashboardHeaderActions } from '@/components/dashboard/province/DashboardHeaderActions';
import { OnboardingWebhookAlert } from '@/components/dashboard/province/OnboardingWebhookAlert';
import { AlertsSection } from '@/components/dashboard/province/AlertsSection';
import { ContinuumSection } from '@/components/dashboard/province/ContinuumSection';
import { laborAttention } from '@/config/page-headlines';
import { MaternalWatchSection } from '@/components/dashboard/province/MaternalWatchSection';
import { ScreeningSection } from '@/components/dashboard/province/ScreeningSection';
import { HighRiskSection } from '@/components/dashboard/province/HighRiskSection';
import { ProvinceHero } from '@/components/dashboard/province3d/ProvinceHero';
import { ProvinceOverviewPanel } from '@/components/dashboard/province/ProvinceOverviewPanel';
import { ProvinceOverviewDialog } from '@/components/dashboard/province/ProvinceOverviewDialog';
import { HosxpSyncDialog } from '@/components/dashboard/province/HosxpSyncDialog';
import type { OverviewMode } from '@/components/dashboard/province/OverviewModeToggle';

export default function DashboardPage() {
  useSetBreadcrumbs([{ label: 'แดชบอร์ด' }]);
  const d = useProvinceDashboard();
  const { isKiosk, toggleKiosk, exitKiosk } = useKioskMode();
  // The 3D province heads the page where there is room and graphics for it; the
  // panel then starts on its list instead of a second map.
  const wide = useMediaQuery('(min-width: 1024px)');
  const show3d = useScene3d(d.provinceCode) && wide;
  const [chosenMode, setOverviewMode] = useState<OverviewMode | null>(null);
  const overviewMode = chosenMode ?? (show3d ? 'list' : 'map');
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [selectedHospital, setSelectedHospital] = useState<string | null>(null);
  const [detailHcode, setDetailHcode] = useState<string | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [hosxpOpen, setHosxpOpen] = useState(false);

  // Map pin or list row: highlight the marker and open the hospital detail.
  const openHospitalDetail = (hcode: string | null) => {
    setSelectedHospital(hcode);
    if (hcode) setDetailHcode(hcode);
  };

  if (d.isLoading) return <LoadingState message="กำลังโหลดภาพรวมจังหวัด..." />;

  // Fetch failed with nothing cached — an all-zero dashboard is
  // indistinguishable from an empty province, so show the failure instead.
  if (d.error && !d.updatedAt) {
    return (
      <ErrorState
        message="ไม่สามารถโหลดข้อมูลภาพรวมจังหวัดได้"
        detail={d.error instanceof Error ? d.error.message : String(d.error)}
        remedy={NETWORK_RETRY_REMEDY}
        onRetry={d.refreshAll}
      />
    );
  }

  if (isKiosk) {
    return (
      <KioskDashboard
        hospitals={d.hospitals}
        summary={d.summary}
        trends={d.trends}
        continuum={d.continuum}
        alerts={d.alerts}
        highRiskPatients={d.highRiskPatients}
        hrLoading={d.hrLoading}
        updatedAt={d.updatedAt}
        dataStale={d.dataStale}
        onRetry={d.refreshAll}
        freshCount={d.freshCount}
        reportingCount={d.reportingCount}
        sseState={d.sseState}
        referralRoutes={d.referralRoutes}
        provinceCode={d.provinceCode}
        selectedHospital={selectedHospital}
        onSelectHospital={openHospitalDetail}
        onExit={exitKiosk}
      />
    );
  }

  const { totalActive, totalHigh } = d.summary;

  return (
    <div className="@container min-h-full bg-surface-page">
      {/* Fetch failed but SWR still holds the last good payload — keep it on
          screen with its timestamp (Constitution VI). */}
      {d.dataStale && (
        <ErrorState
          variant="banner"
          message="การเชื่อมต่อล้มเหลว — แสดงข้อมูลเดิมจากแคช"
          lastUpdatedAt={d.updatedAt}
          remedy="ระบบจะลองใหม่อัตโนมัติทุก 30 วินาที หรือกด ลองใหม่"
          onRetry={d.refreshAll}
        />
      )}
      <SceneHeader
        scene="province"
        title={
          totalActive > 0
            ? `ทั้งจังหวัดมีผู้คลอด ${totalActive.toLocaleString('en-US')} ราย`
            : 'ไม่มีผู้คลอดในห้องคลอดขณะนี้'
        }
        {...laborAttention({
          active: totalActive,
          cpdHigh: totalHigh,
          watch: d.watch?.labor ?? null,
        })}
        subtitle="จังหวัดขอนแก่น ทุกโรงพยาบาลที่ส่งข้อมูลเข้า KK-LRMS"
        freshness={{ lastSyncAt: d.updatedAt, label: 'ข้อมูลหน้านี้ ณ' }}
        actions={
          <DashboardHeaderActions
            sseState={d.sseState}
            hosxpStatus={d.hosxpStatus}
            hosxpDetail={d.hosxpDetail}
            onOpenHosxp={() => setHosxpOpen(true)}
            syncing={d.syncing}
            onSync={() => void d.triggerSync()}
            onKiosk={toggleKiosk}
          />
        }
        visual={
          show3d &&
          d.provinceCode && (
            <ProvinceHero
              provinceCode={d.provinceCode}
              hospitals={d.hospitals}
              routes={d.referralRoutes}
              selected={selectedHospital}
              onSelectHospital={openHospitalDetail}
            />
          )
        }
      />
      <div className="flex flex-col gap-5 px-4 pb-8 md:px-8">
        {d.onboardingError && !onboardingDismissed && (
          <OnboardingWebhookAlert
            error={d.onboardingError}
            onDismiss={() => setOnboardingDismissed(true)}
          />
        )}
        {/* Two columns only when the page itself (not the viewport) is wide enough. */}
        <div className="grid grid-cols-1 items-start gap-5 @min-[1080px]:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex min-w-0 flex-col gap-5">
            <MaternalWatchSection watch={d.watch} />
            <ScreeningSection screening={d.screening} />
            <HighRiskSection
              patients={d.highRiskPatients}
              isLoading={d.hrLoading}
              summary={d.summary}
            />
            {d.continuum && (
              <ContinuumSection continuum={d.continuum} delivered={d.stageKPIs.delivered} />
            )}
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <AlertsSection alerts={d.alerts} />
            <ShiftSummary trends={d.trends} />
            <ProvinceOverviewPanel
              hospitals={d.hospitals}
              onlineCount={d.onlineCount}
              selected={selectedHospital}
              onSelect={openHospitalDetail}
              // One Leaflet map at a time: while the dialog is open the panel
              // behind it shows its list view (the map unmounts).
              mode={overviewOpen ? 'list' : overviewMode}
              short={show3d}
              onModeChange={setOverviewMode}
              onExpand={() => setOverviewOpen(true)}
            />
          </div>
        </div>
      </div>

      <HospitalDetailDialog
        hcode={detailHcode}
        hospital={d.hospitals.find((h) => h.hcode === detailHcode)}
        allHighRiskPatients={d.highRiskPatients}
        open={detailHcode !== null}
        onClose={() => setDetailHcode(null)}
      />
      <ProvinceOverviewDialog
        open={overviewOpen}
        onOpenChange={setOverviewOpen}
        hospitals={d.hospitals}
        onlineCount={d.onlineCount}
        selected={selectedHospital}
        onSelect={openHospitalDetail}
        mode={overviewMode}
        onModeChange={setOverviewMode}
      />
      <HosxpSyncDialog
        open={hosxpOpen}
        onOpenChange={setHosxpOpen}
        state={d.hosxpSyncState}
        status={d.hosxpStatus}
        help={d.hosxpHelp}
      />
    </div>
  );
}
