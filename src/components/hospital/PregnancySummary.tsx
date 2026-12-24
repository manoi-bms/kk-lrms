// The woman under the pointer in the ANC register: where she is in the
// pregnancy, why she is at risk, her blood pressure so far and her lab results.
'use client';
import { useMemo } from 'react';
import useSWR from 'swr';
import { SummaryPane, SummaryPart } from '@/components/hospital/SummaryPane';
import { TrendLines } from '@/components/charts/TrendLines';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import { EmptyState } from '@/components/shared/EmptyState';
import { FactGrid } from '@/components/shared/FactGrid';
import { KeyLabFacts } from '@/components/shared/KeyLabFacts';
import { LoadingState } from '@/components/shared/LoadingState';
import { RiskRuleList } from '@/components/shared/RiskRuleList';
import { ScaleTrack } from '@/components/shared/ScaleTrack';
import { dueFact, lastVisitFact } from '@/components/shared/pregnancy-facts';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { maskName } from '@/lib/pii-mask';
import { formatThaiDate } from '@/lib/utils';
import { isAncVisitOverdue } from '@/services/hospital-console';
import { readVisits } from '@/services/journey-findings';
import type { JourneyDetailResponse } from '@/types/api';

/** Her week on the 40-week line, with the trimesters under it. */
function WeekLine({ weeks }: { weeks: number }) {
  return (
    <div>
      <ScaleTrack value={weeks} max={40} marks={[13, 28]} fillClass="bg-brand" />
      <div
        aria-hidden="true"
        className="mt-1 grid grid-cols-[13fr_15fr_12fr] text-caption text-ink-muted"
      >
        <span>ไตรมาส 1</span>
        <span>ไตรมาส 2</span>
        <span>ไตรมาส 3</span>
      </div>
    </div>
  );
}

export function PregnancySummary({ journeyId }: { journeyId: string }) {
  const { data, error, isLoading } = useSWR<JourneyDetailResponse>(`/api/journeys/${journeyId}`, {
    refreshInterval: 60_000,
  });
  const visits = useMemo(() => readVisits(data?.ancVisits ?? []), [data?.ancVisits]);

  if (isLoading) return <LoadingState message="กำลังโหลดข้อมูลฝากครรภ์…" />;
  if (error || !data?.journey) {
    return (
      <EmptyState
        title="โหลดข้อมูลฝากครรภ์ของรายนี้ไม่สำเร็จ"
        description="ชี้ที่ชื่ออื่นแล้วกลับมาอีกครั้ง หรือเปิดหน้าข้อมูลการตั้งครรภ์จากรายชื่อ"
      />
    );
  }

  const j = data.journey;
  const rules = data.latestRisk?.triggeredRules ?? [];
  const pressures = visits.filter((v) => v.bpSystolic != null || v.bpDiastolic != null);

  return (
    <SummaryPane
      name={maskName(j.name)}
      chip={<AncRiskChip level={j.ancRiskLevel} />}
      facts={
        <div className="flex flex-wrap gap-x-3 text-label font-normal text-ink-muted">
          <span>อายุ {j.age} ปี</span>
          <span className="tabular-nums">
            G{j.gravida ?? '-'}P{j.para ?? 0}
          </span>
          <span className="tabular-nums">HN {j.hn}</span>
        </div>
      }
      href={`/pregnancies/${j.id}`}
      openLabel="เปิดข้อมูลการตั้งครรภ์"
    >
      <SummaryPart title="การตั้งครรภ์นี้">
        <FactGrid
          columns={2}
          facts={[
            { label: 'อายุครรภ์', value: j.gaWeeks, unit: 'สัปดาห์' },
            dueFact(j.edc, HOSPITAL_CONSOLE.ancDueWithinDays),
            { label: 'ฝากครรภ์', value: j.ancVisitCount, unit: 'ครั้ง' },
            lastVisitFact(j.lastAncDate, isAncVisitOverdue(j.lastAncDate)),
          ]}
          className="mb-4"
        />
        {j.gaWeeks != null && <WeekLine weeks={j.gaWeeks} />}
      </SummaryPart>

      {rules.length > 0 && (
        <SummaryPart
          title="เกณฑ์ความเสี่ยงที่พบ"
          aside={data.latestRisk && `คัดกรองเมื่อ ${formatThaiDate(data.latestRisk.screenedAt)}`}
        >
          <RiskRuleList rules={rules} />
        </SummaryPart>
      )}

      {pressures.length >= 2 && (
        <SummaryPart title="ความดันโลหิตแต่ละครั้งที่ฝากครรภ์" aside="mmHg">
          <TrendLines
            label="ความดันโลหิต"
            unit="mmHg"
            points={pressures.map((v) => formatThaiDate(v.visitDate))}
            series={[
              { key: 'sys', label: 'ตัวบน', values: pressures.map((v) => v.bpSystolic ?? null) },
              { key: 'dia', label: 'ตัวล่าง', values: pressures.map((v) => v.bpDiastolic ?? null) },
            ]}
            marks={[
              { value: HOSPITAL_CONSOLE.bpHigh.sbp, label: `${HOSPITAL_CONSOLE.bpHigh.sbp}` },
              { value: HOSPITAL_CONSOLE.bpHigh.dbp, label: `${HOSPITAL_CONSOLE.bpHigh.dbp}` },
            ]}
          />
        </SummaryPart>
      )}

      <SummaryPart title="ผลตรวจล่าสุด">
        <KeyLabFacts journey={j} serologyWithheld={data.serologyWithheld} />
      </SummaryPart>
    </SummaryPane>
  );
}
