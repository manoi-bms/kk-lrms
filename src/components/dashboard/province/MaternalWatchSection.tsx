// เฝ้าระวังมารดา: how many women have a dangerous reading, one to watch, or a
// risk factor, for PIH, PPH, shock index and MEOWS. Counts come from the server
// (getWatchOverview). Every row also says how many women had no data, because
// an empty cell next to missing readings is not good news.
'use client';

import Link from 'next/link';
import { HintButton } from '@/components/shared/HintButton';
import { SectionCard } from '@/components/shared/SectionCard';
import { ANC_REGISTRY_LABEL_TH } from '@/config/anc-freshness';
import {
  WATCH_HINT_TH,
  WATCH_LEVEL_TH,
  WATCH_NAME_TH,
  WATCH_PROVISIONAL_TH,
  type WatchKey,
} from '@/config/maternal-watch';
import type { WatchLevelCounts } from '@/services/maternal-watch';
import type { WatchOverview } from '@/services/watch-overview';
import { cn } from '@/lib/utils';

const fmt = (n: number) => n.toLocaleString('en-US');

const COLUMNS = [
  { key: 'danger', label: WATCH_LEVEL_TH.danger, tone: 'text-danger-text' },
  { key: 'warn', label: WATCH_LEVEL_TH.warn, tone: 'text-warn-text' },
  { key: 'risk', label: WATCH_LEVEL_TH.risk, tone: 'text-ink' },
] as const;
type Column = (typeof COLUMNS)[number]['key'];

interface Row {
  key: WatchKey;
  counts: WatchLevelCounts;
  /** Conditions judged on readings alone have no "at risk" level. */
  hasRisk: boolean;
  /** Blood loss cannot be measured before a birth. */
  hasReadings: boolean;
  links?: Partial<Record<Column, string>>;
}

function Cell({ row, column }: { row: Row; column: (typeof COLUMNS)[number] }) {
  const { key, label, tone } = column;
  const applies = key === 'risk' ? row.hasRisk : row.hasReadings;
  if (!applies) return <span className="text-ink-subtle">–</span>;
  const n = key === 'risk' ? row.counts.risk + row.counts.risk_high : row.counts[key];
  const number = (
    <span className={cn('text-kpi-sm tabular-nums', n > 0 ? tone : 'text-ink-subtle')}>
      {fmt(n)}
    </span>
  );
  const href = row.links?.[key];
  return n > 0 && href ? (
    <Link
      href={href}
      aria-label={`${WATCH_NAME_TH[row.key]} ${label} ${fmt(n)} ราย เปิดรายชื่อ`}
      className="rounded-lg px-2 py-1 outline-none hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand"
    >
      {number}
    </Link>
  ) : (
    number
  );
}

function Group({ title, total, rows }: { title: string; total: number; rows: Row[] }) {
  return (
    <table className="w-full table-fixed border-collapse">
      <caption className="sr-only">
        {title} {fmt(total)} ราย
      </caption>
      <thead>
        <tr className="text-caption text-ink-muted">
          <th scope="col" className="w-[40%] pb-1 pl-5 text-left text-label text-ink">
            {title} <span className="tabular-nums">{fmt(total)} ราย</span>
          </th>
          {COLUMNS.map((c) => (
            <th
              key={c.key}
              scope="col"
              className="px-1 pb-1 text-center align-bottom font-normal last:pr-5"
            >
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} data-testid={`watch-row-${row.key}`} className="border-t border-border">
            <th scope="row" className="py-2 pl-5 text-left font-normal">
              <span className="flex items-center gap-1.5">
                <span className="text-body text-ink">{WATCH_NAME_TH[row.key]}</span>
                <HintButton
                  label={WATCH_NAME_TH[row.key]}
                  title={WATCH_NAME_TH[row.key]}
                  body={
                    <ul className="flex flex-col gap-1">
                      {WATCH_HINT_TH[row.key].map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  }
                  className="text-ink-muted"
                />
              </span>
              {row.counts.unknown > 0 && (
                <span className="block text-caption text-ink-muted">
                  ข้อมูลไม่พอ {fmt(row.counts.unknown)} ราย
                </span>
              )}
            </th>
            {COLUMNS.map((c) => (
              <td key={c.key} className="px-1 py-2 text-center last:pr-5">
                <Cell row={row} column={c} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MaternalWatchSection({ watch }: { watch: WatchOverview | null }) {
  return (
    <SectionCard title="เฝ้าระวังมารดา" description={WATCH_PROVISIONAL_TH}>
      {watch === null ? (
        <p className="text-body text-ink-muted">
          ยังคำนวณไม่ได้ในขณะนี้ ระบบจะลองใหม่ภายใน 30 วินาที ระหว่างนี้ดูสัญญาณชีพที่หน้าผู้ป่วยแต่ละราย
        </p>
      ) : (
        <div className="-mx-5 flex flex-col gap-5">
          <Group
            title="ในห้องคลอด"
            total={watch.labor.total}
            rows={[
              { key: 'shock', counts: watch.labor.shock, hasRisk: false, hasReadings: true },
              { key: 'pih', counts: watch.labor.pih, hasRisk: true, hasReadings: true },
              { key: 'pph', counts: watch.labor.pph, hasRisk: true, hasReadings: true },
              { key: 'meows', counts: watch.labor.meows, hasRisk: false, hasReadings: true },
            ]}
          />
          <Group
            title={ANC_REGISTRY_LABEL_TH}
            total={watch.anc.total}
            rows={[
              {
                key: 'pih',
                counts: watch.anc.pih,
                hasRisk: true,
                hasReadings: true,
                links: {
                  danger: '/pregnancies?cohort=pih_danger',
                  warn: '/pregnancies?cohort=pih_warn',
                  risk: '/pregnancies?cohort=pih_risk',
                },
              },
              {
                key: 'pph',
                counts: watch.anc.pph,
                hasRisk: true,
                hasReadings: false,
                links: { risk: '/pregnancies?cohort=pph_risk' },
              },
            ]}
          />
          <p className="px-5 text-caption text-ink-muted">
            ข้อมูลไม่พอ คือไม่มีค่าที่วัดใน 24 ชม. หรือไม่มีประวัติ ไม่ได้แปลว่าปกติ หญิงตั้งครรภ์ใช้ค่าจากการฝากครรภ์ครั้งล่าสุด
          </p>
        </div>
      )}
    </SectionCard>
  );
}
