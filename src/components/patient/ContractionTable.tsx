// Uterine contractions as recorded, newest first.
'use client';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { SectionCard } from '@/components/shared/SectionCard';
import { CONTRACTION_LABEL_TH } from '@/config/obstetric-display';
import { fmtDateTimeTh } from '@/components/patient/detail/format';
import type { ContractionEntry } from '@/types/api';

type Row = ContractionEntry & { id: string };

const COLUMNS: DataTableColumn<Row>[] = [
  { key: 'time', header: 'เวลา', cell: (c) => fmtDateTimeTh(c.measuredAt) },
  { key: 'rate', header: 'ครั้งใน 10 นาที', numeric: true, cell: (c) => c.per10Min ?? '-' },
  { key: 'duration', header: 'นานครั้งละ (วินาที)', numeric: true, cell: (c) => c.durationSec ?? '-' },
  {
    key: 'intensity',
    header: 'ความรุนแรง',
    cell: (c) => (c.intensity ? CONTRACTION_LABEL_TH[c.intensity] : '-'),
  },
];

export function ContractionTable({ contractions }: { contractions: ContractionEntry[] }) {
  const rows = contractions
    .map((c, i): Row => ({ ...c, id: `${c.measuredAt}-${i}` }))
    .sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt));
  return (
    <SectionCard title="การหดรัดตัวของมดลูก (UC)">
      {rows.length === 0 ? (
        <EmptyState
          title="ยังไม่มีข้อมูลการหดรัดตัว"
          description="จะแสดงเมื่อบันทึกการหดรัดตัวใน partograph ของ HOSxP และซิงค์รอบถัดไป"
        />
      ) : (
        <DataTable columns={COLUMNS} rows={rows} rowKey={(c) => c.id} maxHeight={560} />
      )}
    </SectionCard>
  );
}
