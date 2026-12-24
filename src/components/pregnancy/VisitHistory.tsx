// Every antenatal visit, newest first. What was off is named in words; a visit
// is called clear only when all the core checks were recorded.
'use client';
import { useState, type ReactNode } from 'react';
import type { DataTableColumn } from '@/components/shared/DataTable';
import { FlagChip } from '@/components/shared/FlagChip';
import { ResponsiveTable } from '@/components/shared/ResponsiveTable';
import { SectionCard } from '@/components/shared/SectionCard';
import { Button } from '@/components/ui/button';
import { fetalPosition } from '@/lib/fetal-position';
import { formatThaiDate } from '@/lib/utils';
import { careGiven, gapsInEveryVisit, visitFindings, visitGaps } from '@/services/journey-findings';
import type { AncVisitEntry } from '@/types/api';

const TITLE = 'ประวัติการฝากครรภ์';
const SHOWN_AT_FIRST = 8;
const NONE = <span className="text-ink-muted">—</span>;

const pressure = (v: AncVisitEntry) =>
  v.bpSystolic === null && v.bpDiastolic === null
    ? null
    : `${v.bpSystolic ?? '—'}/${v.bpDiastolic ?? '—'}`;

function Findings({ visit }: { visit: AncVisitEntry }) {
  const found = visitFindings(visit);
  const given = careGiven(visit);
  return (
    <div className="flex flex-col items-start gap-1">
      {found.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {found.map(({ label, tone }) => (
            <FlagChip key={label} tone={tone}>
              {label}
            </FlagChip>
          ))}
        </div>
      ) : visit.recordedElsewhere ? (
        <span className="text-label font-normal text-ink-muted">
          ตรวจที่สถานพยาบาลอื่น HOSxP มีเฉพาะวันที่
        </span>
      ) : visitGaps(visit).length > 0 ? (
        <span className="text-label font-normal text-ink-muted">ไม่ได้บันทึกครบ</span>
      ) : (
        <span className="text-label font-normal text-ink">ไม่พบความผิดปกติ</span>
      )}
      {given.length > 0 && (
        <span className="text-caption text-ink-muted">ได้รับ{given.join(', ')}</span>
      )}
    </div>
  );
}

function Baby({ visit: v }: { visit: AncVisitEntry }) {
  const position = fetalPosition(v.presentation);
  const engagement = v.engagement?.trim();
  if (!position.text && !engagement) return NONE;
  return (
    <div className="flex flex-col">
      {position.text && (
        <span className={position.notHeadDown ? 'font-semibold text-warn-text' : undefined}>
          {position.text}
        </span>
      )}
      {engagement && <span className="text-caption text-ink-muted">{engagement}</span>}
    </div>
  );
}

function When({ visit: v }: { visit: AncVisitEntry }) {
  return (
    <div className="flex flex-col">
      <span className="font-medium whitespace-nowrap text-ink">{formatThaiDate(v.visitDate)}</span>
      {v.hospitalName && <span className="text-caption text-ink-muted">{v.hospitalName}</span>}
    </div>
  );
}

function Urine({ visit: v }: { visit: AncVisitEntry }) {
  if (!v.urineProtein && !v.urineGlucose) return NONE;
  return (
    <div className="flex flex-col text-label font-normal whitespace-nowrap">
      <span>โปรตีน {v.urineProtein ?? '—'}</span>
      <span>น้ำตาล {v.urineGlucose ?? '—'}</span>
    </div>
  );
}

const number = (
  key: string,
  header: string,
  read: (v: AncVisitEntry) => number | string | null,
): Column => ({
  key,
  header,
  numeric: true,
  recorded: (v) => read(v) !== null,
  cell: (v) => <span className="whitespace-nowrap tabular-nums">{read(v) ?? '—'}</span>,
});

type Column = DataTableColumn<AncVisitEntry> & {
  /** Columns no visit has anything for are left out. */
  recorded?: (v: AncVisitEntry) => boolean;
};

const COLUMNS: Column[] = [
  { key: 'when', header: 'วันที่', cell: (v) => <When visit={v} /> },
  number('ga', 'สัปดาห์', (v) => v.gaWeeks),
  number('bp', 'ความดัน', pressure),
  number('weight', 'น้ำหนัก', (v) => v.weightKg),
  {
    key: 'urine',
    header: 'ปัสสาวะ',
    recorded: (v) => Boolean(v.urineProtein || v.urineGlucose),
    cell: (v) => <Urine visit={v} />,
  },
  number('fhr', 'หัวใจทารก', (v) => v.fetalHr),
  number('hb', 'Hb', (v) => v.hbGDl),
  number('fh', 'ยอดมดลูก', (v) => v.fundalHeightCm),
  {
    key: 'baby',
    header: 'ท่าและส่วนนำ',
    recorded: (v) => Boolean(v.presentation?.trim() || v.engagement?.trim()),
    cell: (v) => <Baby visit={v} />,
  },
  { key: 'found', header: 'สิ่งที่พบ', cell: (v) => <Findings visit={v} /> },
];

function VisitCard({ visit: v }: { visit: AncVisitEntry }) {
  const values: Array<[string, ReactNode]> = [
    ['ความดัน', pressure(v)],
    ['น้ำหนัก', v.weightKg],
    ['หัวใจทารก', v.fetalHr],
    ['Hb', v.hbGDl],
    ['ยอดมดลูก', v.fundalHeightCm],
    ['ท่า', fetalPosition(v.presentation).text],
  ];
  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <When visit={v} />
        {v.gaWeeks !== null && (
          <span className="shrink-0 text-label tabular-nums text-ink">{v.gaWeeks} สัปดาห์</span>
        )}
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal">
        {values
          .filter(([, value]) => value !== null)
          .map(([label, value]) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-ink-muted">{label}</dt>
              <dd className="tabular-nums text-ink">{value}</dd>
            </div>
          ))}
      </dl>
      <Findings visit={v} />
    </div>
  );
}

export function VisitHistory({ visits }: { visits: readonly AncVisitEntry[] }) {
  const [all, setAll] = useState(false);
  const newestFirst = [...visits].reverse();
  const gaps = gapsInEveryVisit(visits);
  const rowKey = (v: AncVisitEntry) => `${v.visitDate}#${v.visitNumber}#${v.hcode}`;
  return (
    <SectionCard
      title={TITLE}
      description={gaps.length > 0 ? `ทุกครั้งยังไม่มีบันทึก: ${gaps.join(', ')}` : undefined}
    >
      <ResponsiveTable
        tableFrom="md"
        caption={TITLE}
        cardListLabel={TITLE}
        columns={COLUMNS.filter((c) => !c.recorded || visits.some(c.recorded))}
        rows={all ? newestFirst : newestFirst.slice(0, SHOWN_AT_FIRST)}
        rowKey={rowKey}
        renderCard={(v) => <VisitCard visit={v} />}
        empty={<p className="text-body text-ink-muted">ยังไม่มีบันทึกการตรวจครรภ์ในระบบ</p>}
      />
      {visits.length > SHOWN_AT_FIRST && (
        <Button
          variant="outline"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="mt-3 h-10 rounded-full border-border bg-surface-card px-4 text-label text-ink hover:bg-brand-soft print:hidden"
        >
          {all ? `แสดง ${SHOWN_AT_FIRST} ครั้งล่าสุด` : `ดูทั้งหมด ${visits.length} ครั้ง`}
        </Button>
      )}
    </SectionCard>
  );
}
