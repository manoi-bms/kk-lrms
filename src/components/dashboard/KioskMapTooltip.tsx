import { COLOR } from '@/config/design-tokens';
import {
  classifyHospitalLink,
  HOSPITAL_LINK_STATUS,
  kioskLinkText,
  type HospitalStatusTone,
} from '@/config/hospital-status';
import { mapPalette } from '@/config/map-palette';
import type { DashboardHospital } from '@/types/api';

const TONE_DOT: Partial<Record<HospitalStatusTone, string>> = {
  ok: COLOR.riskLow,
  warn: COLOR.riskMedium,
  danger: COLOR.riskHigh,
};

// The kiosk's hover tooltip (frozen look). Surfaces
// the operational state operators usually need next: connection + sync
// verdict, labor floor breakdown, ANC registry, last-sync freshness.
// Keeps Thai-first copy for the floor staff while leaving structural
// labels (LABOR / ANC / SYNC) in mono caps for at-a-glance scanning.
export function KioskMapTooltip({
  pin,
}: {
  pin: { live: DashboardHospital | undefined; name: string; level: string; hcode: string };
}) {
  const { live, name, level, hcode } = pin;
  const ink = mapPalette('kiosk').tooltipInk;
  const muted = 'rgba(255,255,255,0.65)';
  const ruleColor = 'rgba(255,255,255,0.18)';
  // The kiosk palette's lighter red: the light one fails AA on navy.
  const highInk = mapPalette('kiosk').high;

  // Connection + sync state — same precedence as the corner dot so the
  // tooltip and the dot tell a consistent story.
  const conn = live?.connectionStatus ?? 'UNKNOWN';
  const syncStatus = live?.syncStatus ?? 'NEVER_SYNCED';
  const link = classifyHospitalLink(conn, syncStatus);
  const text = kioskLinkText(conn, syncStatus, live?.syncBlockedReason);
  const statusLabel = text.label;
  const statusDetail = text.detail;
  const statusColor = TONE_DOT[HOSPITAL_LINK_STATUS[link].tone] ?? muted;

  // Labor + ANC breakdown — fall back to "—" cells when no data so the
  // grid layout doesn't shift between hospitals with vs without data.
  const labor = live?.counts ?? { low: 0, medium: 0, high: 0, total: 0 };
  const anc = live?.ancCounts ?? { total: 0, hr3: 0 };
  const lastSync = live?.lastSyncAt ?? null;
  const lastSyncRel = formatRelativeAgeShort(lastSync);
  const lastSyncAbs = lastSync ? new Date(lastSync).toLocaleString('th-TH') : null;

  return (
    <div
      style={{
        color: ink,
        fontSize: 12,
        lineHeight: 1.35,
        minWidth: 220,
        maxWidth: 280,
        fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      }}
    >
      {/* Title block */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
        <strong style={{ fontSize: 13 }}>{name}</strong>
      </div>
      <div style={{ color: muted, fontSize: 10, marginTop: 1 }}>
        <span
          style={{
            border: `1px solid ${ruleColor}`,
            padding: '0 4px',
            marginRight: 6,
            fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
          }}
        >
          {level}
        </span>
        <span style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>{hcode}</span>
      </div>

      {/* Status row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          marginTop: 6,
          paddingTop: 6,
          borderTop: `1px solid ${ruleColor}`,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: statusColor,
            border: '1.5px solid rgba(255,255,255,0.3)',
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontWeight: 600,
            fontSize: 11,
            letterSpacing: '0.04em',
          }}
        >
          {statusLabel}
        </span>
        <span style={{ color: muted, fontSize: 11 }}>· {statusDetail}</span>
      </div>

      {/* LABOR + ANC two-column grid */}
      <div
        style={{
          marginTop: 6,
          paddingTop: 6,
          borderTop: `1px solid ${ruleColor}`,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 8,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 9,
              color: muted,
              letterSpacing: '0.12em',
              fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
            }}
          >
            LABOR FLOOR
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.1 }}>
            {labor.total}
            <span style={{ fontSize: 10, color: muted, marginLeft: 3 }}>ราย</span>
          </div>
          <div
            style={{
              fontSize: 10,
              fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
              marginTop: 2,
            }}
          >
            <span style={{ color: highInk }}>H {labor.high}</span>
            <span style={{ color: muted }}> · </span>
            <span style={{ color: COLOR.riskMedium }}>M {labor.medium}</span>
            <span style={{ color: muted }}> · </span>
            <span style={{ color: COLOR.riskLow }}>L {labor.low}</span>
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 9,
              color: muted,
              letterSpacing: '0.12em',
              fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
            }}
          >
            ANC REGISTRY
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.1 }}>
            {anc.total}
            <span style={{ fontSize: 10, color: muted, marginLeft: 3 }}>ราย</span>
          </div>
          {anc.hr3 > 0 ? (
            <div
              style={{
                fontSize: 10,
                fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
                marginTop: 2,
                color: highInk,
                fontWeight: 700,
              }}
            >
              HR3 {anc.hr3}
            </div>
          ) : (
            <div style={{ fontSize: 10, color: muted, marginTop: 2 }}>—</div>
          )}
        </div>
      </div>

      {/* Sync freshness footer */}
      <div
        style={{
          marginTop: 6,
          paddingTop: 6,
          borderTop: `1px solid ${ruleColor}`,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          fontSize: 10,
          color: muted,
          fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
        }}
      >
        <span>SYNC · {lastSyncRel}</span>
        {lastSyncAbs && <span style={{ fontSize: 9, opacity: 0.8 }}>{lastSyncAbs}</span>}
      </div>

      {/* Click hint */}
      <div
        style={{
          marginTop: 4,
          fontSize: 9,
          color: muted,
          fontFamily: 'ui-monospace, Menlo, Consolas, monospace',
          letterSpacing: '0.08em',
        }}
      >
        คลิกเพื่อเปิดหน้าโรงพยาบาล →
      </div>
    </div>
  );
}

function formatRelativeAgeShort(iso: string | null): string {
  if (!iso) return 'ยังไม่ sync';
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (mins < 60) return `${Math.max(1, mins)} นาทีที่แล้ว`;
  if (hrs < 24) return `${hrs} ชม.ที่แล้ว`;
  return `${days} วันที่แล้ว`;
}
