// A chip only for a screening result that needs someone to act. Most women have
// no result yet, and a chip on every row would hide the ones that do.
import { FlagChip } from '@/components/shared/FlagChip';
import { DOWN_HIGH_TH } from '@/config/down-screening';
import {
  GLUCOSE_ACT_ON,
  GLUCOSE_STATUS_TH,
  GLUCOSE_STATUS_TONE,
} from '@/config/glucose-screening';
import type { JourneyListItem } from '@/types/api';

export function ScreeningChips({
  screening: { glucose, downHigh },
}: {
  screening: NonNullable<JourneyListItem['screening']>;
}) {
  return (
    <>
      {GLUCOSE_ACT_ON.includes(glucose) && (
        <FlagChip tone={GLUCOSE_STATUS_TONE[glucose]}>{GLUCOSE_STATUS_TH[glucose]}</FlagChip>
      )}
      {downHigh && <FlagChip tone="danger">{DOWN_HIGH_TH}</FlagChip>}
    </>
  );
}
