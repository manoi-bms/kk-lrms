// Why a pregnancy is at risk: each rule that fired, with the level it carries.
import { AncRiskChip } from '@/components/shared/AncRiskChip';
import { ANC_RISK_RULES } from '@/config/anc-risk-rules';

const RULE_BY_ID = new Map(ANC_RISK_RULES.map((r) => [r.id, r]));

const RANK: Record<string, number> = { HR3: 0, HR2: 1, HR1: 2 };
const rankOf = (id: string) => RANK[RULE_BY_ID.get(id)?.level ?? ''] ?? 3;

/** Gravest first. Rules from the hospital's own list arrive in Thai already,
 *  with no level, and come last. */
export function RiskRuleList({ rules }: { rules: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {[...rules]
        .sort((a, b) => rankOf(a) - rankOf(b))
        .map((id) => {
          const rule = RULE_BY_ID.get(id);
          return (
            <li key={id} className="flex items-start gap-3 text-label font-normal text-ink">
              {rule && <AncRiskChip level={rule.level} />}
              <span>{rule?.labelTh ?? id}</span>
            </li>
          );
        })}
    </ul>
  );
}
