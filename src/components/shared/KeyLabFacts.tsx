// The booking tests that have a result, then the ones that do not in one line:
// a grid of dashes would hide the few results that did arrive.
import { FactGrid } from '@/components/shared/FactGrid';
import { NoRecordLine } from '@/components/shared/NoRecordLine';
import { keyLabs } from '@/services/anc-lab-presentation';
import type { JourneyDetailResponse } from '@/types/api';

export function KeyLabFacts({
  journey,
  serologyWithheld,
}: {
  journey: JourneyDetailResponse['journey'];
  serologyWithheld?: boolean;
}) {
  const labs = keyLabs(journey, serologyWithheld);
  const known = labs.filter((l) => l.status !== 'missing');
  const missing = labs.filter((l) => l.status === 'missing').map((l) => l.label);
  return (
    <div className="flex flex-col gap-4">
      {known.length > 0 && (
        <FactGrid
          facts={known.map(({ label, value, status }) => ({
            label,
            value,
            tone: status === 'abnormal' ? 'danger' : undefined,
          }))}
        />
      )}
      <NoRecordLine what="ผล" names={missing} />
    </div>
  );
}
