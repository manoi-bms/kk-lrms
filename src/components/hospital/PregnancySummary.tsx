// The woman under the pointer in the ANC register: where she is in the
// pregnancy, why she is at risk, her blood pressure so far and her lab results.
'use client';
import { useMemo } from 'react';
import useSWR from 'swr';
import { SummaryPane, SummaryPart } from '@/components/hospital/SummaryPane';
import { TrendLines } from '@/components/charts/TrendLines';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import { EmptyState } from '@/components/shared/EmptyState';
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { LoadingState } from '@/components/shared/LoadingState';
import { ScaleTrack } from '@/components/shared/ScaleTrack';
import { labCodeWord } from '@/config/anc-lab-display';
import { ANC_RISK_RULES } from '@/config/anc-risk-rules';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import { maskName } from '@/lib/pii-mask';
import { formatRelativeAge } from '@/lib/relative-time';
import { formatThaiDate } from '@/lib/utils';
import { serologyTile } from '@/services/anc-lab-presentation';
import { isAncVisitOverdue } from '@/services/hospital-console';
import type { JourneyDetailResponse } from '@/types/api';

type Journey = JourneyDetailResponse['journey'];

const RULE_BY_ID = new Map(ANC_RISK_RULES.map((r) => [r.id, r]));

function dueFact(edc: string | null): Fact {
  if (!edc) return { label: 'กำหนดคลอด', value: null };
  const days = bangkokDaysUntil(edc);
  const base = { label: 'กำหนดคลอด', value: formatThaiDate(edc) };
  if (days < 0) return { ...base, tone: 'danger', note: `เกินกำหนด ${-days} วัน` };
  const soon = days <= HOSPITAL_CONSOLE.ancDueWithinDays;
  return {
    ...base,
    tone: soon ? 'warn' : undefined,
    note: days === 0 ? 'ครบกำหนดวันนี้' : `อีก ${days} วัน`,
  };
}

function lastVisitFact(lastAncDate: string | null): Fact {
  if (!lastAncDate) return { label: 'ANC ล่าสุด', value: null };
  const overdue = isAncVisitOverdue(lastAncDate);
  return {
    label: 'ANC ล่าสุด',
    value: formatThaiDate(lastAncDate),
    tone: overdue ? 'warn' : undefined,
    note: `${overdue ? 'ห่างนัด' : 'ผ่านมา'} ${formatRelativeAge(lastAncDate)}`,
  };
}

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

function coded(label: string, value: string | null | undefined, abnormal: string[]): Fact {
  return {
    label,
    value: labCodeWord(value),
    tone: value && abnormal.includes(value) ? 'danger' : undefined,
  };
}

function serology(
  label: string,
  value: string | null | undefined,
  test: 'HIV' | 'VDRL_RPR',
  withheld: boolean | undefined,
): Fact {
  const tile = serologyTile(value, test, withheld);
  return {
    label,
    value: labCodeWord(tile.value) ?? tile.statusLabel,
    tone: tile.status === 'abnormal' ? 'danger' : undefined,
  };
}

function labFacts(j: Journey, withheld: boolean | undefined): Fact[] {
  const rh = j.rhFactor === 'NEG' ? ' Rh-' : j.rhFactor === 'POS' ? ' Rh+' : '';
  return [
    {
      label: 'หมู่เลือด',
      value: j.bloodGroup ? `${j.bloodGroup}${rh}` : null,
      tone: j.rhFactor === 'NEG' ? 'danger' : undefined,
    },
    coded('HBsAg', j.hbsagResult, ['POS']),
    serology('VDRL', j.vdrlResult, 'VDRL_RPR', withheld),
    serology('HIV', j.hivResult, 'HIV', withheld),
    coded('OGTT', j.ogttResult, ['ABNORMAL', 'POS']),
    coded('DCIP', j.dcipResult, ['POS']),
    coded('HbE', j.hbEResult, ['POS']),
    coded('GBS', j.gbsResult, ['POS']),
  ];
}

export function PregnancySummary({ journeyId }: { journeyId: string }) {
  const { data, error, isLoading } = useSWR<JourneyDetailResponse>(`/api/journeys/${journeyId}`, {
    refreshInterval: 60_000,
  });
  const visits = useMemo(
    () => [...(data?.ancVisits ?? [])].sort((a, b) => a.visitDate.localeCompare(b.visitDate)),
    [data?.ancVisits],
  );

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
  const labs = labFacts(j, data.serologyWithheld);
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
            dueFact(j.edc),
            { label: 'ฝากครรภ์', value: j.ancVisitCount, unit: 'ครั้ง' },
            lastVisitFact(j.lastAncDate),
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
          <ul className="flex flex-col gap-2">
            {rules.map((id) => {
              const rule = RULE_BY_ID.get(id);
              return (
                <li key={id} className="flex items-start gap-3 text-label font-normal text-ink">
                  {rule && <AncRiskChip level={rule.level} />}
                  <span>{rule?.labelTh ?? id}</span>
                </li>
              );
            })}
          </ul>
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
        <FactGrid facts={labs} />
      </SummaryPart>
    </SummaryPane>
  );
}
