// The pop-up over a hospital on the province map, outside the kiosk: how many
// women are there, how many are at risk, and how old that count is.
import {
  classifyHospitalLink,
  HOSPITAL_LINK_STATUS,
  hospitalLinkText,
} from '@/config/hospital-status';
import { STATUS_TONE } from '@/config/status-tone';
import { describeSyncAge, knownCount } from '@/lib/sync-age';
import { cn } from '@/lib/utils';
import type { DashboardHospital } from '@/types/api';

function Count({
  label,
  count,
  children,
}: {
  label: string;
  /** null = not known. */
  count: number | null;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="text-body-lg font-semibold tabular-nums text-ink">
        {count === null ? (
          <span className="font-normal text-ink-muted">ไม่ทราบ</span>
        ) : (
          `${count.toLocaleString('en-US')} ราย`
        )}
      </dd>
      <dd className="flex flex-wrap gap-x-2 text-caption">{children}</dd>
    </div>
  );
}

export function HospitalMapTooltip({
  name,
  hospital,
}: {
  name: string;
  hospital: DashboardHospital | undefined;
}) {
  const link = classifyHospitalLink(
    hospital?.connectionStatus ?? 'UNKNOWN',
    hospital?.syncStatus ?? 'NEVER_SYNCED',
  );
  const { label, detail } = hospitalLinkText(link, hospital?.syncBlockedReason);
  const lastSyncAt = hospital?.lastSyncAt ?? null;
  const high = hospital?.counts.high ?? 0;
  const medium = hospital?.counts.medium ?? 0;
  const hr3 = hospital?.ancCounts.hr3 ?? 0;

  return (
    <div className="w-60 space-y-2 whitespace-normal p-1 font-sans text-label text-ink">
      <div>
        <p className="text-body font-semibold">{name}</p>
        <p className="flex items-baseline gap-1.5 text-caption text-ink-muted">
          <span
            aria-hidden
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              STATUS_TONE[HOSPITAL_LINK_STATUS[link].tone].dot,
            )}
          />
          <span>
            <span className="font-medium text-ink">{label}</span> {detail}
          </span>
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 border-t border-border pt-2">
        <Count label="ในห้องคลอด" count={knownCount(hospital?.counts.total ?? 0, lastSyncAt)}>
          {high > 0 && <span className="font-medium text-risk-high-text">เสี่ยงสูง {high}</span>}
          {medium > 0 && (
            <span className="font-medium text-risk-medium-text">ปานกลาง {medium}</span>
          )}
        </Count>
        <Count label="ฝากครรภ์" count={knownCount(hospital?.ancCounts.total ?? 0, lastSyncAt)}>
          {hr3 > 0 && <span className="font-medium text-ink">HR3 {hr3}</span>}
        </Count>
      </dl>
      <p className="border-t border-border pt-2 text-caption text-ink-muted">
        {lastSyncAt ? `ข้อมูลเมื่อ ${describeSyncAge(lastSyncAt).relative}` : 'ยังไม่เคยซิงค์'}
        <br />
        กดเพื่อเปิดหน้าโรงพยาบาล
      </p>
    </div>
  );
}
