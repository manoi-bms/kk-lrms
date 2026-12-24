// One hospital at a glance, opened from the province map: who is in labour
// there, what it can take, and where it refers on.
'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FreshnessBadge } from '@/components/shared/FreshnessBadge';
import { StatusChip } from '@/components/shared/StatusChip';
import { LaborRoster } from '@/components/dashboard/LaborRoster';
import { HOSPITAL_CAPABILITIES } from '@/config/hospital-capabilities';
import { classifyHospitalLink, HOSPITAL_LINK_STATUS } from '@/config/hospital-status';
import type { DashboardHospital, HighRiskPatient } from '@/types/api';

interface HospitalDetailDialogProps {
  hcode: string | null;
  hospital?: DashboardHospital;
  allHighRiskPatients: HighRiskPatient[];
  open: boolean;
  onClose: () => void;
}

const NO_PATIENTS = { low: 0, medium: 0, high: 0, total: 0 };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-label font-normal text-ink-muted">{label}</dt>
      <dd className="text-body-lg text-ink">{children}</dd>
    </div>
  );
}

export function HospitalDetailDialog({ hcode, hospital, allHighRiskPatients, open, onClose }: HospitalDetailDialogProps) {
  const capability = HOSPITAL_CAPABILITIES.find((c) => c.hcode === hcode);
  const referTo = HOSPITAL_CAPABILITIES.find((c) => c.hcode === capability?.referTo);
  const patients = allHighRiskPatients.filter((p) => p.hcode === hcode);
  const link = hospital && HOSPITAL_LINK_STATUS[classifyHospitalLink(hospital.connectionStatus, hospital.syncStatus)];

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] w-[95vw] max-w-[860px]! gap-0 overflow-y-auto bg-surface-card p-0">
        <DialogHeader className="border-b border-border px-5 py-4 pr-14 text-left">
          <DialogTitle className="text-page text-ink">{hospital?.name ?? capability?.name ?? hcode ?? '—'}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-label font-normal text-ink-muted">
            <span>รหัส {hcode}</span>
            {hospital?.level && <span>ระดับ {hospital.level}</span>}
            {link && <StatusChip tone={link.tone} label={link.labelTh} />}
          </DialogDescription>
          {hospital && <FreshnessBadge lastSyncAt={hospital.lastSyncAt} syncStatus={hospital.syncStatus} />}
        </DialogHeader>

        <section className="px-5 py-4">
          <h3 className="pb-3 text-title text-ink">ผู้คลอดที่โรงพยาบาลนี้</h3>
          <LaborRoster patients={patients} counts={hospital?.counts ?? NO_PATIENTS} />
        </section>

        {capability && (
          <section className="border-t border-border px-5 py-4">
            <h3 className="pb-3 text-title text-ink">เกณฑ์การรับดูแล</h3>
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Fact label="อายุครรภ์">ตั้งแต่ {capability.minGaWeeks} สัปดาห์</Fact>
              <Fact label="น้ำหนักทารก">ตั้งแต่ {capability.minFetalWeightG.toLocaleString('en-US')} กรัม</Fact>
              <Fact label="ความเสี่ยงสูงสุดที่รับ">{capability.maxRiskLevel}</Fact>
              <Fact label="ส่งต่อไปที่">
                {referTo ? (
                  <Link href={`/hospitals/${referTo.hcode}`} onClick={onClose} className="text-brand hover:underline">
                    {referTo.name}
                  </Link>
                ) : (
                  'เป็นปลายทางของจังหวัด'
                )}
              </Fact>
            </dl>
          </section>
        )}

        {hcode && (
          <div className="border-t border-border px-5 py-4">
            <Link
              href={`/hospitals/${hcode}`}
              onClick={onClose}
              className="inline-flex rounded-lg bg-brand px-4 py-2 text-label text-white hover:bg-brand-strong"
            >
              เปิดหน้าโรงพยาบาล
            </Link>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
