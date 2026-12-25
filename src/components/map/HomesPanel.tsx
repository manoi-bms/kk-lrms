// The figures beside the map of where pregnant women live: the chosen
// sub-district, the ranking, the women from elsewhere, and nationality.
'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AreaFacts } from '@/components/dashboard/province3d/AreaTooltip';
import { SectionCard } from '@/components/shared/SectionCard';
import { cn } from '@/lib/utils';
import type { PregnancyMapArea, PregnancyMapResponse } from '@/types/api';

const LISTED_AREAS = 8;
const women = (count: number) => `${count.toLocaleString('en-US')} ราย`;
const ROW =
  'flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-body text-ink outline-none hover:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-brand';

function Count({ children }: { children: ReactNode }) {
  return <span className="shrink-0 tabular-nums">{children}</span>;
}

export function HomesPanel({
  map,
  selected,
  onSelect,
}: {
  map: PregnancyMapResponse;
  selected: { code: string; name: string } | null;
  onSelect: (code: string) => void;
}) {
  const [all, setAll] = useState(false);
  const { areas, outside, nationalities } = map;
  const chosen = areas.find((area) => area.code === selected?.code);
  const noNationality = nationalities.every((n) => n.code === null);
  return (
    <>
      {selected && (
        <SectionCard title={selected.name}>
          <ChosenArea area={chosen} />
        </SectionCard>
      )}
      <SectionCard title="ตำบลที่มีมากที่สุด">
        <ul aria-label="ตำบลที่มีหญิงตั้งครรภ์">
          {(all ? areas : areas.slice(0, LISTED_AREAS)).map((area) => (
            <li key={area.code}>
              <button
                type="button"
                aria-pressed={area.code === selected?.code}
                onClick={() => onSelect(area.code)}
                className={cn(ROW, area.code === selected?.code && 'bg-brand-soft')}
              >
                <span>
                  ต.{area.name}{' '}
                  <span className="text-caption text-ink-muted">อ.{area.districtName}</span>
                </span>
                <Count>{women(area.total)}</Count>
              </button>
            </li>
          ))}
        </ul>
        {areas.length > LISTED_AREAS && (
          <button
            type="button"
            onClick={() => setAll(!all)}
            className="mt-2 px-2 text-label text-brand hover:underline"
          >
            {all ? 'แสดงเฉพาะที่มากที่สุด' : `แสดงทั้ง ${areas.length.toLocaleString('en-US')} ตำบล`}
          </button>
        )}
      </SectionCard>
      {outside.length > 0 && (
        <SectionCard title="ที่อยู่นอกจังหวัด">
          <ul>
            {outside.map(({ code, name, total }) => (
              <li key={code}>
                <Link href={`/pregnancies?area=${code}`} className={ROW}>
                  <span>จ.{name}</span> <Count>{women(total)}</Count>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <SectionCard title="สัญชาติ">
        {noNationality ? (
          <p className="text-body text-ink-muted">
            ยังไม่มีโรงพยาบาลส่งข้อมูลสัญชาติ ข้อมูลจะมาเมื่อโรงพยาบาลเปิดใช้ KK-LRMS ครั้งต่อไป
          </p>
        ) : (
          <ul>
            {nationalities.map(({ code, name, total }) => (
              <li key={code ?? 'unknown'}>
                <Link href={`/pregnancies?nationality=${code ?? 'unknown'}`} className={ROW}>
                  <span>{name}</span> <Count>{women(total)}</Count>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </>
  );
}

function ChosenArea({ area }: { area: PregnancyMapArea | undefined }) {
  if (!area) return <p className="text-body text-ink-muted">ไม่มีหญิงตั้งครรภ์ในทะเบียน</p>;
  return (
    <>
      <AreaFacts area={area} />
      <Link
        href={`/pregnancies?area=${area.code}`}
        className="mt-3 inline-flex h-10 items-center rounded-lg bg-brand px-4 text-label text-white hover:bg-brand-strong"
      >
        ดูรายชื่อ {women(area.total)}
      </Link>
    </>
  );
}
