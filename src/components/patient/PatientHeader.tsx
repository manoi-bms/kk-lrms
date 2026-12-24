// The top of the patient page: who she is, what needs attention now, and how to
// find her in HOSxP. Her figures follow below and are not repeated here.
import type { ReactNode } from 'react';
import { SceneHeader } from '@/components/shared/SceneHeader';
import { PATIENT_STATUS_LABEL_TH } from '@/config/obstetric-display';
import { maskName } from '@/lib/pii-mask';
import { formatGpal, type PatientAttention } from '@/services/patient-findings';
import type { PatientDetailResponse } from '@/types/api';

type Patient = PatientDetailResponse['patient'];

export type PatientHeaderProps = PatientAttention & {
  patient: Pick<
    Patient,
    'hn' | 'an' | 'name' | 'age' | 'gravida' | 'para' | 'abortion' | 'livingChildren' | 'syncedAt'
  > & { laborStatus: string; hospital: { name: string } };
  actions?: ReactNode;
};

export function PatientHeader({
  patient: p,
  attention,
  attentionTone,
  actions,
}: PatientHeaderProps) {
  const facts = [
    p.age != null && `อายุ ${p.age} ปี`,
    formatGpal(p),
    `AN ${p.an}`,
    `HN ${p.hn}`,
    p.hospital.name,
  ].filter((f): f is string => Boolean(f));
  return (
    <SceneHeader
      compact
      scene={p.laborStatus === 'DELIVERED' ? 'newborn' : 'ward'}
      title={p.name ? maskName(p.name) : 'ไม่ทราบชื่อ'}
      attention={attention}
      attentionTone={attentionTone}
      subtitle={
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="rounded-full bg-brand-soft px-3 py-0.5 text-label text-brand-strong">
            {PATIENT_STATUS_LABEL_TH[p.laborStatus] ?? p.laborStatus}
          </span>
          {facts.map((f) => (
            <span key={f} className="whitespace-nowrap">
              {f}
            </span>
          ))}
        </span>
      }
      freshness={{ lastSyncAt: p.syncedAt, label: 'ข้อมูลจาก HOSxP' }}
      actions={actions}
    />
  );
}
