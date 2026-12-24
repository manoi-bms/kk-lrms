// Uterine contractions as recorded, newest first.
'use client';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { EmptyState } from '@/components/shared/EmptyState';
import { SectionCard } from '@/components/shared/SectionCard';
import { fmtDateTimeTh } from '@/components/patient/detail/format';
import type { ContractionEntry } from '@/types/api';

const INTENSITY_LABEL_TH: Record<string, string> = {
  MILD: 'เบา',
  MODERATE: 'ปานกลาง',
  STRONG: 'รุนแรง',
};

type Row = ContractionEntry & { id: string };

const COLUMNS: DataTableColumn<Row>[] = [
  { key: 'time', header: 'เวลา', cell: (c) => fmtDateTimeTh(c.measuredAt) },
  { key: 'interval', header: 'ระยะห่าง (นาที)', numeric: true, cell: (c) => c.intervalMin ?? '-' },
  { key: 'duration', header: 'ระยะเวลา (วินาที)', numeric: true, cell: (c) => c.durationSec ?? '-' },
  {
    key: 'intensity',
    header: 'ความรุนแรง',
    cell: (c) => INTENSITY_LABEL_TH[c.intensity] ?? INTENSITY_LABEL_TH.MILD,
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
          description="จะแสดงเมื่อบันทึกการหดรัดตัวใน HOSxP และซิงค์รอบถัดไป"
        />
      ) : (
        <DataTable columns={COLUMNS} rows={rows} rowKey={(c) => c.id} maxHeight={560} />
      )}
    </SectionCard>
  );
}
