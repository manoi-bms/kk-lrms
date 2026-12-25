// Which readings of one visit are off, and what to call them. Pure and
// client-safe. Blood pressure follows PIH_BP; the rest uses the red limits of
// MEOWS, because a past reading that is only slightly off says little.
// PROVISIONAL until obstetric sign-off, like the maternal watch: display only.
import { MEOWS_BANDS, PIH_BP, type MeowsKey } from '@/config/maternal-watch';
import type { StatusTone } from '@/config/status-tone';

export interface VitalSet {
  sbp: number | null;
  dbp: number | null;
  pulse: number | null;
  respiratoryRate: number | null;
  temperature: number | null;
  spo2: number | null;
}

export type VitalFindingKey = 'bp' | Exclude<MeowsKey, 'sbp' | 'dbp'>;

export interface VitalFinding {
  key: VitalFindingKey;
  label: string;
  tone: StatusTone;
}

type Bp = Pick<VitalSet, 'sbp' | 'dbp'>;
const reaches = (v: Bp, limit: { sbp: number; dbp: number }): boolean =>
  (v.sbp ?? 0) >= limit.sbp || (v.dbp ?? 0) >= limit.dbp;

export const isHighBp = (v: Bp): boolean => reaches(v, PIH_BP.high);

const WORDS: ReadonlyArray<
  [key: Exclude<VitalFindingKey, 'bp'>, above: string | null, below: string]
> = [
  ['pulse', 'ชีพจรเร็ว', 'ชีพจรช้า'],
  ['respiratoryRate', 'หายใจเร็ว', 'หายใจช้า'],
  ['temperature', 'ไข้', 'ตัวเย็น'],
  ['spo2', null, 'SpO₂ ต่ำ'],
];

function bpWords(v: Bp): string | null {
  if (reaches(v, PIH_BP.severe)) return 'ความดันสูงมาก';
  if (isHighBp(v)) return 'ความดันสูง';
  return v.sbp !== null && v.sbp < (MEOWS_BANDS.sbp.redBelow ?? 0) ? 'ความดันต่ำ' : null;
}

export function vitalFindings(v: VitalSet): VitalFinding[] {
  const bp = bpWords(v);
  const found: VitalFinding[] = bp ? [{ key: 'bp', label: bp, tone: 'danger' }] : [];
  for (const [key, above, below] of WORDS) {
    const value = v[key];
    if (value === null) continue;
    const { redAbove = Infinity, redBelow = -Infinity } = MEOWS_BANDS[key];
    const label = value > redAbove ? above : value < redBelow ? below : null;
    if (label) found.push({ key, label, tone: 'danger' });
  }
  return found;
}
