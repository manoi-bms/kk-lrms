// The hospital's ANC register, grouped by trimester with the nearest to
// delivery first. A register can hold hundreds of women, so it opens in pages.
'use client';
import { useState } from 'react';
import { ConsoleRowLink } from '@/components/hospital/ConsoleRowLink';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import { FlagChip } from '@/components/shared/FlagChip';
import { GaCell, LastAncCell, PregnancyIdentity } from '@/components/shared/PregnancyCells';
import { HOSPITAL_CONSOLE } from '@/config/hospital-network';
import { bangkokDaysUntil } from '@/lib/bangkok-time';
import { isAncVisitOverdue, type TrimesterGroup } from '@/services/hospital-console';
import type { JourneyListItem } from '@/types/api';

/** Only when it matters here: due this week, or past the date. */
function DueFlag({ edc }: { edc: string | null }) {
  if (!edc) return null;
  const days = bangkokDaysUntil(edc);
  if (days < 0) return <FlagChip tone="danger">เกินกำหนด {-days} วัน</FlagChip>;
  if (days > HOSPITAL_CONSOLE.ancDueWithinDays) return null;
  return <FlagChip tone="warn">{days === 0 ? 'ครบกำหนดวันนี้' : `ครบกำหนดใน ${days} วัน`}</FlagChip>;
}

function RegisterRow({
  journey: j,
  selected,
  onSelect,
}: {
  journey: JourneyListItem;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <ConsoleRowLink
      href={`/pregnancies/${j.id}`}
      selected={selected}
      onSelect={onSelect}
      className="grid-cols-2 @min-[560px]:grid-cols-[minmax(0,1fr)_7rem_9rem]"
    >
      <div className="col-span-2 min-w-0 @min-[560px]:col-span-1">
        <PregnancyIdentity woman={j} chip={<AncRiskChip level={j.ancRiskLevel} />} />
        <div className="mt-1">
          <DueFlag edc={j.edc} />
        </div>
      </div>
      <div className="text-label">
        <GaCell weeks={j.gaWeeks} />
        <div className="mt-1 text-caption text-ink-muted">ฝากครรภ์ {j.ancVisitCount} ครั้ง</div>
      </div>
      <div>
        <div className="text-caption text-ink-muted">ANC ล่าสุด</div>
        <LastAncCell
          lastAncDate={j.lastAncDate}
          followup={isAncVisitOverdue(j.lastAncDate) ? 'warn' : 'ok'}
        />
      </div>
    </ConsoleRowLink>
  );
}

export function PregnancyRegister({
  groups,
  selected,
  onSelect,
}: {
  groups: readonly TrimesterGroup[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const page = HOSPITAL_CONSOLE.registerPageSize;
  const [limit, setLimit] = useState<number>(page);
  const listed = groups.reduce((sum, g) => sum + g.rows.length, 0);

  // How many rows each group may show: earlier groups use up the limit first.
  const shown = groups.map((g, i) => {
    const before = groups.slice(0, i).reduce((sum, x) => sum + x.rows.length, 0);
    return { ...g, rows: g.rows.slice(0, Math.max(0, limit - before)), size: g.rows.length };
  });

  return (
    <>
      {shown
        .filter((g) => g.rows.length > 0)
        .map((g) => (
          <section key={g.key} aria-label={g.title} className="-mx-5">
            <div className="flex flex-wrap items-baseline gap-x-3 border-y border-border bg-surface-muted px-5 py-2 text-label">
              <h3 className="text-body font-semibold text-ink">{g.title}</h3>
              {g.range && <span className="font-normal text-ink-muted">{g.range}</span>}
              <span className="ml-auto font-normal text-ink-muted tabular-nums">{g.size} ราย</span>
              {g.highRisk > 0 && (
                <span className="text-danger-text tabular-nums">HR3 {g.highRisk} ราย</span>
              )}
            </div>
            <ul className="divide-y divide-border">
              {g.rows.map((j) => (
                <li key={j.id}>
                  <RegisterRow
                    journey={j}
                    selected={selected === j.id}
                    onSelect={() => onSelect(j.id)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      {limit < listed && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + page)}
          className="mt-3 h-10 w-full rounded-lg bg-brand-soft text-label text-brand-strong outline-none hover:bg-brand-soft/70 focus-visible:ring-2 focus-visible:ring-brand"
        >
          แสดงอีก {Math.min(page, listed - limit)} ราย
        </button>
      )}
    </>
  );
}
