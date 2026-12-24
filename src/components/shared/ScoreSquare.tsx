// The CPD score as the anchor of a roster row: number, level in words, colour.
import { RiskChip } from '@/components/shared/RiskChip';
import { RISK_LEVELS } from '@/config/risk-levels';
import { cn } from '@/lib/utils';
import type { RiskLevel } from '@/types/domain';

const SQUARE = 'h-16 w-16 shrink-0 flex-col gap-0 rounded-xl p-0 text-center';

export function ScoreSquare({ score, level }: { score: number | null; level: RiskLevel | null }) {
  if (!level || score === null) {
    return (
      <span
        className={cn(
          'flex items-center justify-center bg-surface-muted text-caption text-ink-muted',
          SQUARE,
        )}
      >
        ยังไม่มีคะแนน
      </span>
    );
  }
  return (
    <RiskChip level={level} score={score} data-risk={level} className={SQUARE}>
      <span className="text-title leading-tight">{score}</span>
      <span className="text-caption font-medium">{RISK_LEVELS[level].shortLabelTh}</span>
    </RiskChip>
  );
}
