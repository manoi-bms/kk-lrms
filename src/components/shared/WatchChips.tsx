// What the maternal watch found for one woman. A chip appears only for a
// finding; "no data" and "nothing found" are never drawn as a good sign.
import { FlagChip } from '@/components/shared/FlagChip';
import {
  WATCH_HINT_TH,
  WATCH_LEVEL_TONE,
  WATCH_NAME_TH,
  type WatchKey,
} from '@/config/maternal-watch';
import { watchFindings, type MaternalWatch, type ShockWatch } from '@/services/maternal-watch';

/** What a condition counts, for a HintButton or a KpiTile. */
export const watchHint = (key: WatchKey) => ({
  title: WATCH_NAME_TH[key],
  body: (
    <ul className="flex flex-col gap-1">
      {WATCH_HINT_TH[key].map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  ),
});

export function WatchChips({ watch }: { watch: Partial<MaternalWatch> }) {
  return watchFindings(watch).map(({ key, item }) => (
    <FlagChip
      key={key}
      tone={WATCH_LEVEL_TONE[item.level]}
      title={item.reasons.length > 0 ? item.reasons.join(', ') : undefined}
    >
      {item.label}
    </FlagChip>
  ));
}

/** Her shock index, whatever it is: a missing one is said to be missing. */
export function ShockIndexText({ shock }: { shock: ShockWatch | undefined }) {
  // An abnormal value is already a chip; saying it twice would add nothing.
  if (shock?.level === 'danger' || shock?.level === 'warn') return null;
  return <div className="font-normal tabular-nums text-ink-muted">{shockText(shock)}</div>;
}

function shockText(shock: ShockWatch | undefined): string {
  if (!shock) return 'ยังคำนวณ shock index ไม่ได้';
  if (shock.value === null) return 'ไม่มีค่า shock index';
  return `Shock index ${shock.value.toFixed(2)}${shock.stale ? ' (เกิน 24 ชม.)' : ''}`;
}
