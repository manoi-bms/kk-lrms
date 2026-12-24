// The four ANC risk levels as parts of one split bar.
import type { SplitPart } from '@/components/shared/SplitBar';
import { ANC_RISK_BAR_CLASS, ANC_RISK_LABEL_TH } from '@/config/anc-risk-display';
import type { JourneyListResponse } from '@/types/api';

export type AncRisk = 'LOW' | 'HR1' | 'HR2' | 'HR3';

const COUNT_KEY = { LOW: 'low', HR1: 'hr1', HR2: 'hr2', HR3: 'hr3' } as const;

export function ancRiskParts(counts: JourneyListResponse['counts'] | null): SplitPart<AncRisk>[] {
  return (Object.keys(COUNT_KEY) as AncRisk[]).map((k) => ({
    key: k,
    label: k === 'LOW' ? ANC_RISK_LABEL_TH[k] : `${k} ${ANC_RISK_LABEL_TH[k]}`,
    count: counts ? counts[COUNT_KEY[k]] : null,
    swatch: ANC_RISK_BAR_CLASS[k],
    testId: `risk-${k}`,
  }));
}
