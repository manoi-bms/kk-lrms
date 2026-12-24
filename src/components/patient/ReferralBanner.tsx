// src/components/patient/ReferralBanner.tsx
// What to do about a MEDIUM or HIGH CPD score, said once. Colours come from
// RISK_LEVELS (tint background, marker accent, AA text); copy unchanged.
'use client';

import { RiskLevel } from '@/types/domain';
import { RISK_LEVELS } from '@/config/risk-levels';

interface ReferralBannerProps {
  score: number;
  riskLevel: RiskLevel;
  recommendation: string;
}

const CTA: Record<'MEDIUM' | 'HIGH', { label: string; pulse: boolean }> = {
  MEDIUM: { label: 'เฝ้าระวังใกล้ชิด · เตรียมพร้อมส่งต่อ', pulse: false },
  HIGH: { label: 'ควรประสานส่งต่อทันที', pulse: true },
};

const lettersOf = (text: string) => text.replace(/[^\p{L}\p{M}\p{N}]/gu, '');

export function ReferralBanner({ score, riskLevel, recommendation }: ReferralBannerProps) {
  if (riskLevel === RiskLevel.LOW) return null;
  const cfg = RISK_LEVELS[riskLevel];
  const cta = CTA[riskLevel as 'MEDIUM' | 'HIGH'];
  // The stored recommendation is usually the headline with other punctuation.
  const adds = lettersOf(recommendation) !== lettersOf(cta.label);
  return (
    <div
      role="alert"
      aria-label={`${cfg.labelTh} — ${cta.label}`}
      className="flex items-center gap-4 rounded-2xl border-l-4 px-5 py-4 print:hidden"
      style={{ backgroundColor: cfg.bgColor, borderLeftColor: cfg.color }}
    >
      {cta.pulse && (
        <span aria-hidden="true" className="relative flex h-3 w-3 shrink-0">
          <span
            className="absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping"
            style={{ backgroundColor: cfg.color }}
          />
          <span
            className="relative inline-flex h-3 w-3 rounded-full"
            style={{ backgroundColor: cfg.color }}
          />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-body-lg font-semibold" style={{ color: cfg.textColor }}>
          {cta.label}
        </p>
        <p className="text-label text-ink-muted">
          คะแนน CPD <span className="font-semibold tabular-nums">{score}</span> {cfg.labelTh}
          {adds && <span className="ml-3">{recommendation}</span>}
        </p>
      </div>
    </div>
  );
}
