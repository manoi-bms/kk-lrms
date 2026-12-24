// The eight CPD factors in one table: the value HOSxP sent beside what it added
// to the score, the ones that raised it first.
import { SectionCard } from '@/components/shared/SectionCard';
import { CPD_MAX_SCORE } from '@/config/risk-levels';
import { cn, formatRelativeTime } from '@/lib/utils';
import {
  cpdFactorRows,
  type ClinicalValues,
  type FactorRow,
  type Severity,
} from '@/services/patient-findings';
import type { PatientDetailResponse } from '@/types/api';

const SEVERITY: Record<Severity, { text: string; word?: string }> = {
  normal: { text: 'text-ink' },
  unknown: { text: 'text-ink-muted' },
  borderline: { text: 'text-warn-text', word: 'เฝ้าระวัง' },
  abnormal: { text: 'text-danger-text', word: 'ผิดปกติ' },
};

function pointsTone({ points, max }: FactorRow): string {
  if (!points) return 'text-ink-muted';
  return cn('font-semibold', points >= max ? 'text-danger-text' : 'text-warn-text');
}

const CELL = 'py-2.5 align-baseline';

function Row({ row: r, scored }: { row: FactorRow; scored: boolean }) {
  const severity = SEVERITY[r.severity];
  return (
    <tr className="border-t border-border">
      <th scope="row" className={cn(CELL, 'pr-3 text-left text-body font-normal text-ink')}>
        {r.name}
      </th>
      <td className={cn(CELL, 'pr-3')}>
        <span
          className={cn(
            'text-body tabular-nums',
            severity.text,
            r.value !== null && 'font-semibold',
          )}
        >
          {r.value ?? 'ไม่มีข้อมูล'}
        </span>
        {(severity.word || r.note) && (
          <span className={cn('flex flex-wrap gap-x-2 text-caption', severity.text)}>
            {severity.word && <span>{severity.word}</span>}
            {r.note && <span>{r.note}</span>}
          </span>
        )}
      </td>
      {scored && (
        <td
          className={cn(CELL, 'text-right text-body whitespace-nowrap tabular-nums', pointsTone(r))}
        >
          {r.points === null ? '—' : `${r.points > 0 ? '+' : ''}${r.points}/${r.max}`}
        </td>
      )}
    </tr>
  );
}

export function CpdFactorsCard({
  values,
  cpd,
}: {
  values: ClinicalValues;
  cpd: PatientDetailResponse['cpdScore'];
}) {
  const rows = cpdFactorRows(values, cpd);
  const missing = cpd?.missingFactors.length ?? 0;
  const head = 'pb-2 text-left text-label font-normal text-ink-muted';
  return (
    <SectionCard
      title="ที่มาของคะแนน CPD"
      description={
        cpd ? `เกณฑ์จังหวัดขอนแก่น คำนวณเมื่อ ${formatRelativeTime(cpd.calculatedAt)}` : 'ยังไม่มีคะแนน CPD'
      }
    >
      <table className="w-full">
        <thead>
          <tr>
            <th scope="col" className={head}>
              ปัจจัย
            </th>
            <th scope="col" className={head}>
              ค่าที่บันทึก
            </th>
            {cpd && (
              <th scope="col" className={cn(head, 'text-right')}>
                คะแนน
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Row key={r.key} row={r} scored={cpd !== null} />
          ))}
        </tbody>
        {cpd && (
          <tfoot>
            <tr className="border-t-2 border-border">
              <th
                scope="row"
                colSpan={2}
                className={cn(CELL, 'text-left text-body font-semibold text-ink')}
              >
                คะแนนรวม
              </th>
              <td
                className={cn(
                  CELL,
                  'text-right text-body font-semibold whitespace-nowrap tabular-nums text-ink',
                )}
              >
                {Number(cpd.score)}/{CPD_MAX_SCORE}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
      {missing > 0 && (
        <p className="mt-1 text-label text-ink-muted">ขาดข้อมูล {missing} ปัจจัย คะแนนจริงอาจสูงกว่านี้</p>
      )}
    </SectionCard>
  );
}
