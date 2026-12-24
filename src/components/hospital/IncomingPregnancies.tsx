// Women followed elsewhere who are expected to deliver here, from the
// capability rules of the hospital that looks after them now.
'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import type { DataTableColumn } from '@/components/shared/DataTable';
import { DueCell, GaCell, PregnancyIdentity } from '@/components/shared/PregnancyCells';
import { LIST_CARD_CLASS, ResponsiveTable } from '@/components/shared/ResponsiveTable';
import { SectionCard } from '@/components/shared/SectionCard';
import { classifyEdcDue } from '@/config/anc-ops';
import { maskName } from '@/lib/pii-mask';
import type {
  IncomingPregnanciesResponse,
  IncomingPregnancy,
  IncomingTrigger,
} from '@/types/hospital-console';

const TRIGGER_TH: Record<IncomingTrigger, string> = {
  GA: 'อายุครรภ์',
  FW: 'น้ำหนักทารก',
  RISK: 'ความเสี่ยง',
};

const reasons = (p: IncomingPregnancy) => p.triggers.map((t) => TRIGGER_TH[t]).join(', ') || null;
const weight = (p: IncomingPregnancy) =>
  p.efwG != null ? `${p.efwG.toLocaleString('en-US')} กรัม` : null;
const missing = <span className="text-ink-muted">—</span>;

const COLUMNS: DataTableColumn<IncomingPregnancy>[] = [
  {
    key: 'woman',
    header: 'ผู้ป่วย',
    className: 'min-w-[200px]',
    cell: (p) => <PregnancyIdentity woman={p} href={`/pregnancies/${p.id}`} />,
  },
  { key: 'risk', header: 'ความเสี่ยง', cell: (p) => <AncRiskChip level={p.ancRiskLevel} /> },
  { key: 'ga', header: 'อายุครรภ์', cell: (p) => <GaCell weeks={p.gaWeeks} /> },
  { key: 'efw', header: 'น้ำหนักทารก (ประมาณ)', cell: (p) => weight(p) ?? missing },
  {
    key: 'due',
    header: 'กำหนดคลอด (EDC)',
    cell: (p) => <DueCell edc={p.edc} due={classifyEdcDue(p.edc)} />,
  },
  { key: 'why', header: 'เหตุผลที่จะส่งต่อ', cell: (p) => reasons(p) ?? missing },
  {
    key: 'from',
    header: 'ฝากครรภ์ที่',
    className: 'min-w-[120px]',
    cell: (p) => p.fromHospitalName,
  },
];

function IncomingCard({ woman: p }: { woman: IncomingPregnancy }) {
  return (
    <Link href={`/pregnancies/${p.id}`} className={LIST_CARD_CLASS}>
      <div className="flex items-start justify-between gap-2">
        <PregnancyIdentity woman={p} />
        <AncRiskChip level={p.ancRiskLevel} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3 text-label">
        <GaCell weeks={p.gaWeeks} />
        <DueCell edc={p.edc} due={classifyEdcDue(p.edc)} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 text-caption text-ink-muted">
        <span>{p.fromHospitalName}</span>
        {weight(p) && <span>ทารกหนักประมาณ {weight(p)}</span>}
        {reasons(p) && <span>เหตุผล: {reasons(p)}</span>}
      </div>
    </Link>
  );
}

export function IncomingPregnancies({ data }: { data: IncomingPregnanciesResponse | undefined }) {
  const router = useRouter();
  if (!data || data.count === 0) return null;
  const { ga, fw, risk } = data.byTrigger;
  return (
    <SectionCard
      title="ผู้คลอดที่จะส่งต่อมา"
      description={`อายุครรภ์ ${data.minGaWeeks} สัปดาห์ขึ้นไป เข้าเกณฑ์อายุครรภ์ ${ga} ราย น้ำหนักทารก ${fw} ราย ความเสี่ยง ${risk} ราย`}
      actions={
        <span className="text-label whitespace-nowrap text-ink-muted">
          {data.items.length < data.count
            ? `แสดง ${data.items.length} จาก ${data.count} ราย`
            : `ทั้งหมด ${data.count} ราย`}
        </span>
      }
    >
      <ResponsiveTable<IncomingPregnancy>
        caption="ผู้คลอดที่จะส่งต่อมา"
        cardListLabel="ผู้คลอดที่จะส่งต่อมา"
        maxHeight={420}
        columns={COLUMNS}
        rows={data.items}
        rowKey={(p) => p.id}
        onRowClick={(p) => router.push(`/pregnancies/${p.id}`)}
        rowLabel={(p) => `เปิดข้อมูลการตั้งครรภ์ ${maskName(p.name)} HN ${p.hn}`}
        renderCard={(p) => <IncomingCard woman={p} />}
        empty={<p className="text-label text-ink-muted">ยังแสดงรายชื่อไม่ได้ รอรอบซิงค์ถัดไป</p>}
      />
    </SectionCard>
  );
}
