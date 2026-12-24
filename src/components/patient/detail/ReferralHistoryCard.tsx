// The referrals of this pregnancy, with the same chips as the /referrals board.
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Pill, STATUS_META, URGENCY_META } from '@/components/referrals/chips';
import { SectionCard } from '@/components/shared/SectionCard';
import type { PatientDetailResponse } from '@/types/api';
import { fmtDateTimeTh } from './format';

type Referral = NonNullable<PatientDetailResponse['journeyContext']>['referrals'][number];

export function ReferralHistoryCard({ referrals }: { referrals: Referral[] }) {
  return (
    <SectionCard
      testId="patient-referrals"
      title="การส่งต่อ"
      actions={
        <Link
          href="/referrals"
          className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-label text-brand outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand"
        >
          ดูกระดานส่งต่อ
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      }
    >
      <ul className="divide-y divide-border">
        {referrals.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-start gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0"
          >
            <div className="min-w-56 flex-1">
              <p className="text-body font-medium text-ink">
                จาก {r.fromHospital} ไป {r.toHospital}
              </p>
              {(r.diagnosisCode || r.reason) && (
                <p className="text-label text-ink-muted">
                  {r.diagnosisCode && <span className="mr-2 text-ink">{r.diagnosisCode}</span>}
                  {r.reason}
                </p>
              )}
              {r.referNumber && (
                <p className="text-caption text-ink-muted">
                  เลขที่ <span className="tabular-nums">{r.referNumber}</span>
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1 text-caption text-ink-muted">
              <span className="flex flex-wrap gap-2">
                <Pill meta={STATUS_META[r.status]} fallback={r.status} />
                <Pill meta={URGENCY_META[r.urgencyLevel]} fallback={r.urgencyLevel} />
              </span>
              <span>ส่งเมื่อ {fmtDateTimeTh(r.initiatedAt)}</span>
              {r.arrivedAt && <span>ถึงเมื่อ {fmtDateTimeTh(r.arrivedAt)}</span>}
            </div>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
