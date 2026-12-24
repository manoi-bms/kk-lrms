// Beside a risk level that was worked out from an incomplete record, so that an
// unfinished LOW never passes for a confirmed one (WHO containment T6).
import { AlertTriangle } from 'lucide-react';
import { STATUS_TONE } from '@/config/status-tone';
import { cn } from '@/lib/utils';

export function IncompleteAssessmentMarker({
  missingCount,
  'data-testid': testId = 'anc-assessment-incomplete-marker',
}: {
  missingCount: number;
  'data-testid'?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-caption font-semibold',
        STATUS_TONE.warn.chip,
      )}
    >
      <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {`การประเมินความเสี่ยงไม่สมบูรณ์ (ขาดข้อมูล ${missingCount} รายการ)`}
    </span>
  );
}
