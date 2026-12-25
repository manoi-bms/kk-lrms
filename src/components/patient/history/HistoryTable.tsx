// Every visit with its vital signs, newest first, under headings that say where
// it falls in relation to this pregnancy. Only a reading that is off is
// coloured, and what is off is also named in words.
'use client';
import { useState, type ReactNode } from 'react';
import type { DataTableColumn } from '@/components/shared/DataTable';
import { FlagChip } from '@/components/shared/FlagChip';
import { ResponsiveTable } from '@/components/shared/ResponsiveTable';
import { SectionCard } from '@/components/shared/SectionCard';
import { Button } from '@/components/ui/button';
import { HISTORY_KIND_TH, HISTORY_PHASE_TH } from '@/config/health-history-display';
import { WATCH_PROVISIONAL_TH } from '@/config/maternal-watch';
import { cn, formatThaiDate, formatThaiTime } from '@/lib/utils';
import type { HistoryEntry } from '@/services/health-history';
import { vitalFindings, type VitalFindingKey } from '@/services/vital-findings';

const SHOWN_AT_FIRST = 8;

interface Reading {
  key: VitalFindingKey | 'weight';
  header: string;
  read: (e: HistoryEntry) => string | number | null;
}

const READINGS: readonly Reading[] = [
  {
    key: 'bp',
    header: 'ความดัน',
    read: (e) =>
      e.sbp === null && e.dbp === null ? null : `${e.sbp ?? '—'}/${e.dbp ?? '—'}`,
  },
  { key: 'pulse', header: 'ชีพจร', read: (e) => e.pulse },
  { key: 'respiratoryRate', header: 'หายใจ', read: (e) => e.respiratoryRate },
  { key: 'temperature', header: 'อุณหภูมิ', read: (e) => e.temperature },
  { key: 'spo2', header: 'SpO₂', read: (e) => e.spo2 },
  { key: 'weight', header: 'น้ำหนัก', read: (e) => e.weightKg },
];

function Value({ entry, reading }: { entry: HistoryEntry; reading: Reading }) {
  const off = vitalFindings(entry).some((f) => f.key === reading.key);
  return (
    <span
      className={cn('whitespace-nowrap tabular-nums', off && 'font-semibold text-danger-text')}
    >
      {reading.read(entry) ?? '—'}
    </span>
  );
}

function When({ entry: e }: { entry: HistoryEntry }) {
  return (
    <div className="flex flex-col">
      <span className="font-medium whitespace-nowrap text-ink">
        {formatThaiDate(e.at)}
        {e.hasTime && ` ${formatThaiTime(e.at)}`}
      </span>
      <span className="text-caption text-ink-muted">{e.hospitalName}</span>
      {e.dischargedOn && (
        <span className="text-caption text-ink-muted">กลับบ้าน {formatThaiDate(e.dischargedOn)}</span>
      )}
    </div>
  );
}

function Found({ entry: e }: { entry: HistoryEntry }) {
  if (e.findings.length === 0 && e.diagnoses.length === 0) {
    return <span className="text-ink-muted">—</span>;
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {e.findings.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {e.findings.map(({ label, tone }) => (
            <FlagChip key={label} tone={tone}>
              {label}
            </FlagChip>
          ))}
        </div>
      )}
      {e.diagnoses.length > 0 && (
        <span className="text-label font-normal text-ink">{e.diagnoses.join(', ')}</span>
      )}
    </div>
  );
}

const COLUMNS: DataTableColumn<HistoryEntry>[] = [
  { key: 'when', header: 'วันที่', cell: (e) => <When entry={e} /> },
  {
    key: 'kind',
    header: 'ประเภท',
    cell: (e) => <span className="whitespace-nowrap">{HISTORY_KIND_TH[e.kind]}</span>,
  },
  {
    key: 'ga',
    header: 'สัปดาห์',
    numeric: true,
    cell: (e) => <span className="tabular-nums">{e.gaWeeks ?? '—'}</span>,
  },
  ...READINGS.map((reading) => ({
    key: reading.key,
    header: reading.header,
    numeric: true,
    cell: (e: HistoryEntry) => <Value entry={e} reading={reading} />,
  })),
  { key: 'found', header: 'สิ่งที่พบและการวินิจฉัย', cell: (e) => <Found entry={e} /> },
];

function EntryCard({ entry: e }: { entry: HistoryEntry }) {
  const place: ReactNode[] = [
    HISTORY_KIND_TH[e.kind],
    e.gaWeeks !== null && `${e.gaWeeks} สัปดาห์`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <When entry={e} />
        <span className="shrink-0 text-right text-label tabular-nums text-ink">
          {place.join(' ')}
        </span>
      </div>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal">
        {READINGS.filter((r) => r.read(e) !== null).map((reading) => (
          <div key={reading.key} className="flex gap-1.5">
            <dt className="text-ink-muted">{reading.header}</dt>
            <dd className="text-ink">
              <Value entry={e} reading={reading} />
            </dd>
          </div>
        ))}
      </dl>
      {(e.findings.length > 0 || e.diagnoses.length > 0) && <Found entry={e} />}
    </div>
  );
}

const byPhase = (e: HistoryEntry) => {
  const key = e.phase ?? 'unknown';
  return {
    key,
    header: <span className="text-label font-semibold text-ink">{HISTORY_PHASE_TH[key]}</span>,
  };
};

/** Whether the list says more than the table of this pregnancy's antenatal visits. */
export const goesBeyondAntenatal = (entries: readonly HistoryEntry[]): boolean =>
  entries.some(
    (e) =>
      e.kind !== 'anc' ||
      e.phase !== 'during' ||
      e.diagnoses.length > 0 ||
      [e.pulse, e.respiratoryRate, e.temperature, e.spo2].some((value) => value !== null),
  );

export function HistoryTable({
  title,
  entries,
}: {
  title: string;
  /** Newest first. */
  entries: readonly HistoryEntry[];
}) {
  const [all, setAll] = useState(false);
  return (
    <SectionCard
      title={title}
      description={entries.length > 0 ? `ค่าสีแดงคือค่าผิดปกติ ${WATCH_PROVISIONAL_TH}` : undefined}
    >
      <ResponsiveTable
        tableFrom="lg"
        caption={title}
        cardListLabel={title}
        columns={COLUMNS}
        rows={all ? [...entries] : entries.slice(0, SHOWN_AT_FIRST)}
        rowKey={(e) => e.id}
        rowGroup={byPhase}
        renderCard={(e) => <EntryCard entry={e} />}
        empty={<p className="text-body text-ink-muted">ยังไม่มีบันทึกการมาโรงพยาบาลในระบบ</p>}
      />
      {entries.length > SHOWN_AT_FIRST && (
        <Button
          variant="outline"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="mt-3 h-10 rounded-full border-border bg-surface-card px-4 text-label text-ink hover:bg-brand-soft print:hidden"
        >
          {all ? `แสดง ${SHOWN_AT_FIRST} ครั้งล่าสุด` : `ดูทั้งหมด ${entries.length} ครั้ง`}
        </Button>
      )}
    </SectionCard>
  );
}
