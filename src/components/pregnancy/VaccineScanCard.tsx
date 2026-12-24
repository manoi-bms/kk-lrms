// Vaccines, scans and tests of the baby's wellbeing: what was recorded, then in
// one line what the system knows nothing about.
import { FactGrid, type Fact } from '@/components/shared/FactGrid';
import { NoRecordLine } from '@/components/shared/NoRecordLine';
import { SectionCard } from '@/components/shared/SectionCard';
import { labCodeWord } from '@/config/anc-lab-display';
import { formatThaiDate } from '@/lib/utils';
import { vaccineFacts } from '@/services/journey-findings';
import type { AncVisitEntry, JourneyDetailResponse } from '@/types/api';

/** Out of ten; below this the baby needs assessing. */
const BPP_LOW = 8;

const DATING_TH: Record<string, string> = {
  LMP: 'ประจำเดือน',
  US: 'อัลตราซาวด์',
  ART: 'เทคโนโลยีช่วยเจริญพันธุ์',
};
const NST_WORD: Record<string, string> = { REACTIVE: 'Reactive', NON_REACTIVE: 'Non-reactive' };

const latest = <T,>(visits: readonly AncVisitEntry[], read: (v: AncVisitEntry) => T | null) => {
  const visit = visits.findLast((v) => read(v) != null);
  return visit ? { value: read(visit) as T, date: formatThaiDate(visit.visitDate) } : null;
};

function scanFacts(j: JourneyDetailResponse['journey'], visits: readonly AncVisitEntry[]) {
  const nst = latest(visits, (v) => v.nstResult);
  const bpp = latest(visits, (v) => v.bppScore);
  const doppler = latest(visits, (v) => v.umbilicalDopplerResult);
  const scanned = Boolean(j.anatomyScanDate || j.anatomyScanResult);
  const facts: Array<Fact & { known: boolean }> = [
    {
      label: 'ตรวจโครงสร้างทารก',
      known: scanned,
      value: labCodeWord(j.anatomyScanResult) ?? 'ตรวจแล้ว',
      tone: j.anatomyScanResult === 'ABNORMAL' ? 'danger' : undefined,
      note: j.anatomyScanDate ? formatThaiDate(j.anatomyScanDate) : undefined,
    },
    { label: 'น้ำหนักทารกโดยประมาณ', known: j.efwG != null, value: j.efwG, unit: 'กรัม' },
    {
      label: 'วิธีกำหนดอายุครรภ์',
      known: j.datingMethod != null,
      value: DATING_TH[j.datingMethod ?? ''] ?? j.datingMethod,
    },
    {
      label: 'NST',
      known: nst !== null,
      value: nst && (NST_WORD[nst.value] ?? labCodeWord(nst.value)),
      tone: nst?.value === 'NON_REACTIVE' ? 'danger' : undefined,
      note: nst?.date,
    },
    {
      label: 'BPP',
      known: bpp !== null,
      value: bpp && `${bpp.value} / 10`,
      tone: bpp && bpp.value < BPP_LOW ? 'danger' : undefined,
      note: bpp?.date,
    },
    {
      label: 'Doppler สายสะดือ',
      known: doppler !== null,
      value: labCodeWord(doppler?.value),
      tone: doppler?.value === 'ABNORMAL' ? 'danger' : undefined,
      note: doppler?.date,
    },
  ];
  return facts;
}

export function VaccineScanCard({
  journey,
  visits,
}: {
  journey: JourneyDetailResponse['journey'];
  /** From readVisits. */
  visits: readonly AncVisitEntry[];
}) {
  const { given, missing } = vaccineFacts(visits);
  const scans = scanFacts(journey, visits);
  const facts: Fact[] = [
    ...given.map(({ name, detail }) => ({ label: name, value: detail })),
    ...scans.filter((s) => s.known),
  ];
  return (
    <SectionCard title="วัคซีนและอัลตราซาวด์">
      <div className="flex flex-col gap-4">
        {facts.length > 0 && <FactGrid facts={facts} />}
        <NoRecordLine
          what="ข้อมูล"
          names={[...missing, ...scans.filter((s) => !s.known).map((s) => s.label)]}
        />
      </div>
    </SectionCard>
  );
}
