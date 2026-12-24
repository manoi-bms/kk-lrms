// She has been admitted: the labour page is where the ward is charting now.
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { PATIENT_STATUS_LABEL_TH } from '@/config/obstetric-display';
import { fmtDateTimeTh } from '@/components/patient/detail/format';
import type { JourneyDetailResponse } from '@/types/api';

export function LaborAdmissionNotice({
  admission: a,
}: {
  admission: NonNullable<JourneyDetailResponse['laborAdmission']>;
}) {
  return (
    <Link
      data-testid="labor-admission-link"
      href={`/patients/${a.hcode}-${a.an}`}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl bg-brand-soft px-5 py-4 text-body text-brand-strong outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand"
    >
      <span className="flex flex-wrap gap-x-4">
        <span className="font-semibold">
          {PATIENT_STATUS_LABEL_TH[a.laborStatus] ?? a.laborStatus}
        </span>
        <span>รับไว้เมื่อ {fmtDateTimeTh(a.admitDate)}</span>
        <span>AN {a.an}</span>
      </span>
      <span className="inline-flex items-center gap-1 font-semibold">
        เปิดหน้าผู้คลอด
        <ChevronRight aria-hidden="true" className="h-4 w-4" />
      </span>
    </Link>
  );
}
