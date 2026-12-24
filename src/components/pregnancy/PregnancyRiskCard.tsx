// Why this pregnancy is at risk: the rules that fired, what the assessment did
// not have, and the history worth a warning. The level itself is in the header.
import { FlagChip } from '@/components/shared/FlagChip';
import { RiskRuleList } from '@/components/shared/RiskRuleList';
import { SectionCard } from '@/components/shared/SectionCard';
import { ANC_RISK_LABEL_TH } from '@/config/anc-risk-display';
import { ANC_RISK_INPUT_LABEL_TH } from '@/config/anc-risk-rules';
import { formatThaiDate } from '@/lib/utils';
import { historyFindings } from '@/services/journey-findings';
import type { JourneyDetailResponse } from '@/types/api';

function Assessment({
  latestRisk,
  ancAssessment,
  serologyWithheld,
}: Pick<JourneyDetailResponse, 'latestRisk' | 'ancAssessment' | 'serologyWithheld'>) {
  if (!latestRisk) return <p className="text-body text-ink-muted">ยังไม่มีผลคัดกรองความเสี่ยง</p>;
  const { triggeredRules: rules, recommendedFacility: refer } = latestRisk;
  const missing = ancAssessment?.incomplete ? ancAssessment.missingRequired : [];
  return (
    <>
      {rules.length > 0 && <RiskRuleList rules={rules} />}
      {/* Silent when rules may be hidden or unchecked: none shown is not none found. */}
      {rules.length === 0 && !serologyWithheld && missing.length === 0 && (
        <p className="text-body text-ink">ไม่เข้าเกณฑ์เสี่ยงข้อใดในการคัดกรองครั้งล่าสุด</p>
      )}
      {missing.length > 0 && (
        <p className="text-label font-normal text-warn-text">
          ยังประเมินไม่ครบ ขาด {missing.map((m) => ANC_RISK_INPUT_LABEL_TH[m] ?? m).join(', ')}
        </p>
      )}
      {refer && <p className="text-body font-medium text-ink">แนะนำให้ส่งต่อ {refer}</p>}
    </>
  );
}

export function PregnancyRiskCard({ data }: { data: JourneyDetailResponse }) {
  const history = historyFindings(data.journey);
  const past = data.journey.pastMedicalHistory;
  const { latestRisk } = data;
  return (
    <SectionCard
      title="ความเสี่ยงของครรภ์นี้"
      description={
        latestRisk
          ? `${ANC_RISK_LABEL_TH[latestRisk.riskLevel] ?? latestRisk.riskLevel} คัดกรองเมื่อ ${formatThaiDate(latestRisk.screenedAt)}`
          : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <Assessment {...data} />
        {history.length > 0 && (
          <div data-testid="high-risk-history" className="border-t border-border pt-3">
            <h3 className="mb-2 text-label text-ink-muted">ประวัติที่ต้องระวัง</h3>
            <ul className="flex flex-wrap gap-1.5">
              {history.map(({ label, tone }) => (
                <li key={label}>
                  <FlagChip tone={tone}>{label}</FlagChip>
                </li>
              ))}
            </ul>
          </div>
        )}
        {past && (
          <div className="border-t border-border pt-3">
            <h3 className="mb-1 text-label text-ink-muted">โรคประจำตัวและประวัติเดิม</h3>
            <p className="text-body whitespace-pre-line text-ink">{past}</p>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
