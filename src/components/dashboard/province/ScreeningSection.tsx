// How many pregnant women have high blood sugar, and how many still have no
// diabetes or Down syndrome result. Counts come from getScreeningOverview; the
// rows of a table add up to every woman on the register.
'use client';

import Link from 'next/link';
import { SectionCard } from '@/components/shared/SectionCard';
import { ANC_REGISTRY_LABEL_TH } from '@/config/anc-freshness';
import { DOWN_STATUS_TH } from '@/config/down-screening';
import { GLUCOSE_STATUS_TH, SCREENING_SOURCE_TH } from '@/config/glucose-screening';
import { cn } from '@/lib/utils';
import type { ScreeningOverview } from '@/services/pregnancy-screening';

const fmt = (n: number) => n.toLocaleString('en-US');

interface Row {
  label: string;
  count: number;
  tone?: string;
  cohort?: string;
}

function Counts({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <table className="w-full border-collapse">
      <caption className="pb-1 text-left text-label font-semibold text-ink">{title}</caption>
      <tbody>
        {rows.map(({ label, count, tone, cohort }) => {
          const number = (
            <span
              className={cn(
                'text-kpi-sm tabular-nums',
                count > 0 ? (tone ?? 'text-ink') : 'text-ink-subtle',
              )}
            >
              {fmt(count)}
            </span>
          );
          return (
            <tr key={label} className="border-t border-border">
              <th scope="row" className="py-2 pr-3 text-left text-body font-normal text-ink">
                {label}
              </th>
              <td className="py-2 text-right">
                {cohort && count > 0 ? (
                  <Link
                    href={`/pregnancies?cohort=${cohort}`}
                    aria-label={`${label} ${fmt(count)} ราย เปิดรายชื่อ`}
                    className="-mr-2 inline-block rounded-lg px-2 py-1 outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {number}
                  </Link>
                ) : (
                  number
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function rowsOf({ glucose: g, down: d }: ScreeningOverview): { glucose: Row[]; down: Row[] } {
  return {
    glucose: [
      {
        label: GLUCOSE_STATUS_TH.diabetes,
        count: g.diabetes,
        tone: 'text-danger-text',
        cohort: 'glucose_high',
      },
      {
        label: GLUCOSE_STATUS_TH.needs_ogtt,
        count: g.needs_ogtt,
        tone: 'text-warn-text',
        cohort: 'glucose_ogtt',
      },
      {
        label: GLUCOSE_STATUS_TH.needs_review,
        count: g.needs_review,
        tone: 'text-warn-text',
        cohort: 'glucose_review',
      },
      {
        label: `ถึงช่วงตรวจ ${GLUCOSE_STATUS_TH.needs_test}`,
        count: g.needs_test,
        cohort: 'glucose_untested',
      },
      { label: 'ยังไม่ถึงช่วงตรวจ หรือไม่ทราบอายุครรภ์', count: g.not_due + g.unknown },
      { label: GLUCOSE_STATUS_TH.clear, count: g.clear },
    ],
    down: [
      // No list: opening one would tell every hospital whose result it is.
      {
        label: 'เสี่ยงสูงหรือโครโมโซมผิดปกติ',
        count: d.high_risk + d.abnormal,
        tone: 'text-danger-text',
      },
      { label: DOWN_STATUS_TH.no_result, count: d.no_result, cohort: 'down_untested' },
      { label: 'รอผล หรือระบบอ่านผลไม่ได้', count: d.pending + d.unclear },
      { label: 'ยังไม่ถึงช่วงตรวจ', count: d.not_due },
      { label: 'เสี่ยงต่ำหรือโครโมโซมปกติ', count: d.low_risk + d.normal },
    ],
  };
}

export function ScreeningSection({ screening }: { screening: ScreeningOverview | null }) {
  const rows = screening && rowsOf(screening);
  return (
    <SectionCard title="คัดกรองเบาหวานและดาวน์ซินโดรม" description={SCREENING_SOURCE_TH}>
      {rows === null ? (
        <p className="text-body text-ink-muted">
          ยังคำนวณไม่ได้ในขณะนี้ ระบบจะลองใหม่ภายใน 30 วินาที ระหว่างนี้ดูผลตรวจที่หน้าฝากครรภ์แต่ละราย
        </p>
      ) : (
        <>
          <p className="mb-3 text-label font-normal text-ink-muted">
            {ANC_REGISTRY_LABEL_TH} {fmt(screening!.total)} ราย
          </p>
          <div className="@container">
            <div className="grid grid-cols-1 items-start gap-x-8 gap-y-5 @min-[600px]:grid-cols-2">
              <Counts title="เบาหวานขณะตั้งครรภ์" rows={rows.glucose} />
              <Counts title="ดาวน์ซินโดรม" rows={rows.down} />
            </div>
          </div>
          <p className="mt-3 text-caption text-ink-muted">
            ไม่มีผลในระบบ อาจตรวจแล้วแต่โรงพยาบาลยังไม่ได้ส่งผล รายชื่อผู้ที่ผลดาวน์ซินโดรมเสี่ยงสูงดูได้เฉพาะโรงพยาบาลที่ดูแล
            ที่หน้าฝากครรภ์
          </p>
        </>
      )}
    </SectionCard>
  );
}
