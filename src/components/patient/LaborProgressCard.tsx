// How far labour has come: dilation on a 0-10 scale, how fast, and whether it
// has fallen behind the alert or action line.
import { AlertTriangle } from 'lucide-react';
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { SectionCard } from '@/components/shared/SectionCard';
import { CONTRACTION_LABEL_TH, LABOUR_PHASE_LABEL_TH } from '@/config/obstetric-display';
import { cn } from '@/lib/utils';
import type { ContractionEntry } from '@/types/api';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PartogramEntry {
  measuredAt: string;
  dilationCm: number;
  alertLineCm: number | null;
  actionLineCm: number | null;
}

interface LaborProgressCardProps {
  partogramEntries: PartogramEntry[] | null;
  contractions: ContractionEntry[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

type Phase = keyof typeof LABOUR_PHASE_LABEL_TH;

/** Upper end of the latent and active phases on this card, in cm. */
const LATENT_MAX_CM = 3;
const ACTIVE_MAX_CM = 7;
const FULL_CM = 10;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPhase(cm: number): Phase {
  if (cm <= LATENT_MAX_CM) return 'latent';
  return cm <= ACTIVE_MAX_CM ? 'active' : 'transition';
}

/**
 * Calculate dilation rate in cm/hour between the earliest and latest entries.
 * Returns null if fewer than 2 entries or if time difference is zero.
 */
function calcDilationRate(entries: PartogramEntry[]): number | null {
  if (entries.length < 2) return null;

  const sorted = [...entries].sort(
    (a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime(),
  );

  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  const timeDiffHours =
    (new Date(last.measuredAt).getTime() - new Date(first.measuredAt).getTime()) / (1000 * 60 * 60);

  if (timeDiffHours <= 0) return null;

  const dilationDiff = last.dilationCm - first.dilationCm;
  return dilationDiff / timeDiffHours;
}

function newest<T extends { measuredAt: string }>(entries: readonly T[]): T | null {
  return entries.reduce<T | null>(
    (last, e) => (last && Date.parse(last.measuredAt) >= Date.parse(e.measuredAt) ? last : e),
    null,
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function DilationScale({ cm }: { cm: number }) {
  const at = (v: number) => `${(Math.min(Math.max(v, 0), FULL_CM) / FULL_CM) * 100}%`;
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-kpi-sm tabular-nums text-ink">{cm}</span>
        <span className="text-body text-ink-muted">ซม.</span>
        <span className="text-body text-ink">{LABOUR_PHASE_LABEL_TH[getPhase(cm)]}</span>
      </div>
      <div aria-hidden="true" className="mt-2">
        <div className="relative h-2.5 rounded-full bg-surface-muted">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-brand"
            style={{ width: at(cm) }}
          />
          {/* Where one phase ends and the next begins. */}
          {[LATENT_MAX_CM, ACTIVE_MAX_CM].map((v) => (
            <div
              key={v}
              className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-surface-card"
              style={{ left: at(v) }}
            />
          ))}
        </div>
        <div className="relative mt-1 h-5 text-caption tabular-nums text-ink-muted">
          {[0, LATENT_MAX_CM, ACTIVE_MAX_CM, FULL_CM].map((v) => (
            <span
              key={v}
              className={cn(
                'absolute',
                v === FULL_CM ? '-translate-x-full' : v > 0 && '-translate-x-1/2',
              )}
              style={{ left: at(v) }}
            >
              {v}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function LineCrossed({ tone, children }: { tone: 'danger' | 'warn'; children: string }) {
  return (
    <p
      className={cn(
        'mt-4 flex items-start gap-2 rounded-xl px-3 py-2 text-body',
        tone === 'danger' ? 'bg-danger-tint text-danger-text' : 'bg-warn-tint text-warn-text',
      )}
    >
      <AlertTriangle aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function LaborProgressCard({ partogramEntries, contractions }: LaborProgressCardProps) {
  const latest = newest(partogramEntries ?? []);
  if (!latest) {
    return (
      <SectionCard title="ความก้าวหน้าการคลอด">
        <p className="text-body text-ink-muted">ยังไม่มีจุดปากมดลูกบนพาร์โทกราฟ</p>
      </SectionCard>
    );
  }

  const rate = calcDilationRate(partogramEntries ?? []);
  const contraction = newest(contractions);
  // Past the latent phase, 1 cm an hour is the expected pace.
  const slow = rate !== null && rate < 1 && getPhase(latest.dilationCm) !== 'latent';
  const facts: Fact[] = [
    {
      label: 'อัตราการขยาย',
      value: rate === null ? null : rate.toFixed(1),
      unit: 'ซม./ชม.',
      ...(slow ? { tone: 'warn' as const, note: 'ช้ากว่า 1 ซม./ชม.' } : {}),
    },
    {
      label: 'การหดรัดตัวล่าสุด',
      value: contraction?.intensity ? CONTRACTION_LABEL_TH[contraction.intensity] : null,
      ...(contraction?.per10Min != null ? { note: `${contraction.per10Min} ครั้งใน 10 นาที` } : {}),
    },
  ];

  // Each line is the dilation expected by now, so labour has crossed it when
  // the cervix is BEHIND it (same direction as services/partogram.ts).
  const crossed = (line: number | null) => line !== null && latest.dilationCm < line;

  return (
    <SectionCard title="ความก้าวหน้าการคลอด">
      <DilationScale cm={latest.dilationCm} />
      <FactGrid facts={facts} columns={2} className="mt-3" />
      {crossed(latest.actionLineCm) ? (
        <LineCrossed tone="danger">เกินเส้นปฏิบัติ — ควรพิจารณาดำเนินการ</LineCrossed>
      ) : (
        crossed(latest.alertLineCm) && (
          <LineCrossed tone="warn">เกินเส้นเตือน — พิจารณาเฝ้าระวังใกล้ชิด</LineCrossed>
        )
      )}
    </SectionCard>
  );
}
