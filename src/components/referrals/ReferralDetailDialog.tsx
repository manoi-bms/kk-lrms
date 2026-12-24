// Referral detail dialog — full lifecycle timeline + patient context for one
// referral, fetched from /api/dashboard/referrals/[id]. Opened by clicking a
// row on the referrals board.
'use client';

import useSWR from 'swr';
import Link from 'next/link';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadingState } from '@/components/shared/LoadingState';
import { ErrorState } from '@/components/shared/ErrorState';
import { cn, formatThaiDate, formatThaiTime } from '@/lib/utils';
import { maskName } from '@/lib/pii-mask';
import { Pill, RiskChip, STATUS_META, URGENCY_META } from '@/components/referrals/chips';
import { ExternalLink } from 'lucide-react';
import type { ReferralDetail, ReferralDetailResponse } from '@/types/api';

const TRANSPORT_LABEL_TH: Record<string, string> = {
  AMBULANCE: 'รถพยาบาล',
  HELICOPTER: 'เฮลิคอปเตอร์',
  PRIVATE_CAR: 'รถส่วนตัว',
};

interface Milestone {
  key: string;
  label: string;
  at: string | null;
  detail?: string | null;
}

/** The lifecycle path depends on the outcome: rejected referrals show
 *  initiated → rejected; everything else shows the full transfer chain. */
function buildMilestones(r: ReferralDetail): Milestone[] {
  if (r.status === 'REJECTED') {
    return [
      { key: 'initiated', label: 'ส่งคำขอ', at: r.initiatedAt },
      { key: 'rejected', label: 'ปฏิเสธ', at: r.rejectedAt, detail: r.rejectionReason },
    ];
  }
  return [
    { key: 'initiated', label: 'ส่งคำขอ', at: r.initiatedAt },
    { key: 'accepted', label: 'ตอบรับ', at: r.acceptedAt },
    {
      key: 'departed',
      label: 'ออกเดินทาง',
      at: r.departedAt,
      detail: r.transportMode ? (TRANSPORT_LABEL_TH[r.transportMode] ?? r.transportMode) : null,
    },
    { key: 'arrived', label: 'ถึงปลายทาง', at: r.arrivedAt },
  ];
}

/** One part of the referral, under a plain heading. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-border pt-3">
      <h3 className="text-label text-ink-muted">{title}</h3>
      <div className="mt-1">{children}</div>
    </section>
  );
}

/** Steps on a rail: filled once they happened, hollow while they have not. */
function Milestones({ steps }: { steps: Milestone[] }) {
  return (
    <ol>
      {steps.map((m, i) => {
        const done = m.at !== null;
        return (
          <li
            key={m.key}
            data-testid={`milestone-${m.key}`}
            data-state={done ? 'done' : 'pending'}
            className="relative flex gap-3 pb-3 last:pb-0"
          >
            {i < steps.length - 1 && (
              <span aria-hidden className="absolute top-3 left-[5px] h-full w-px bg-border" />
            )}
            <span
              aria-hidden
              className={cn(
                'relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2',
                done ? 'border-brand bg-brand' : 'border-border bg-surface-card',
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className={cn('text-body', done ? 'font-medium text-ink' : 'text-ink-muted')}>
                  {m.label}
                </span>
                <span className="text-caption text-ink-muted tabular-nums">
                  {m.at ? `${formatThaiDate(m.at)} ${formatThaiTime(m.at)}` : '—'}
                </span>
              </div>
              {m.detail && <p className="text-label font-normal text-ink-muted">{m.detail}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function ReferralDetailDialog({
  referralId,
  onClose,
}: {
  referralId: string | null;
  onClose: () => void;
}) {
  const { data, error, isLoading, mutate } = useSWR<ReferralDetailResponse>(
    referralId ? `/api/dashboard/referrals/${referralId}` : null,
  );
  const referral = data?.referral;

  return (
    <Dialog open={referralId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg text-ink">
        <DialogHeader>
          <DialogTitle className="text-title">
            {referral
              ? `จาก ${referral.fromHospital} ไป ${referral.toHospital}`
              : 'รายละเอียดการส่งต่อ'}
          </DialogTitle>
        </DialogHeader>

        {isLoading && <LoadingState message="กำลังโหลดรายละเอียด..." />}

        {error && !referral && (
          <ErrorState
            message="โหลดรายละเอียดไม่สำเร็จ กรุณาลองใหม่"
            detail={error instanceof Error ? error.message : String(error)}
            onRetry={() => mutate()}
          />
        )}

        {referral && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill meta={STATUS_META[referral.status]} fallback={referral.status} />
              <Pill meta={URGENCY_META[referral.urgencyLevel]} fallback={referral.urgencyLevel} />
              {referral.referNumber && (
                <span className="text-label font-normal text-ink-muted">
                  เลขที่ <span className="tabular-nums">{referral.referNumber}</span>
                </span>
              )}
            </div>
            {referral.suggestedAlternativeHospital && (
              <p className="text-body text-ink">
                แนะนำส่งต่อ: {referral.suggestedAlternativeHospital}
              </p>
            )}

            <Part title="ผู้ป่วย">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-body-lg text-ink">{maskName(referral.patientName)}</span>
                <RiskChip level={referral.ancRiskLevel} />
              </div>
              <div className="mt-0.5 flex flex-wrap gap-x-4 text-label font-normal text-ink-muted tabular-nums">
                <span>HN {referral.hn || '—'}</span>
                {referral.gaWeeks != null && <span>{referral.gaWeeks} สัปดาห์</span>}
              </div>
              <Link
                href={`/pregnancies/${referral.journeyId}`}
                className="mt-1 inline-flex items-center gap-1 text-label text-brand hover:underline"
              >
                <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                ดูประวัติผู้ป่วย
              </Link>
            </Part>

            <Part title="เหตุผลการส่งต่อ">
              <p className="text-body text-ink">{referral.reason || 'ไม่ได้ระบุเหตุผล'}</p>
              {referral.diagnosisCode && (
                <p className="text-label font-normal text-ink-muted tabular-nums">
                  ICD-10: {referral.diagnosisCode}
                </p>
              )}
            </Part>

            <Part title="ลำดับเหตุการณ์">
              <Milestones steps={buildMilestones(referral)} />
            </Part>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
