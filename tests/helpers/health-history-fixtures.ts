import type { HealthHistory, HistoryEntry } from '@/services/health-history';

export const historyEntry = (over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: 'e1',
  at: '2026-12-01T02:30:00.000Z',
  hasTime: true,
  kind: 'opd',
  hospitalName: 'รพ.ชุมชน',
  phase: 'during',
  gaWeeks: 28,
  sbp: 118,
  dbp: 74,
  pulse: 82,
  respiratoryRate: 18,
  temperature: 36.8,
  spo2: 98,
  weightKg: 58,
  dischargedOn: null,
  diagnoses: [],
  findings: [],
  ...over,
});

const bp = { at: '2026-08-01T02:00:00.000Z', hospitalName: 'รพ.ชุมชน', phase: 'during' as const };

export const healthHistory = (over: Partial<HealthHistory> = {}): HealthHistory => ({
  entries: [
    historyEntry({
      id: 'e3',
      kind: 'er',
      hospitalName: 'รพ.ศูนย์',
      sbp: 148,
      dbp: 94,
      diagnoses: ['Threatened preterm labour'],
      findings: [{ label: 'ความดันสูง', tone: 'danger' }],
    }),
    historyEntry({ id: 'e2', kind: 'anc', at: '2026-10-01T00:00:00.000Z', hasTime: false, gaWeeks: 20 }),
    historyEntry({ id: 'e1', at: '2025-12-01T02:30:00.000Z', phase: 'before', gaWeeks: null }),
  ],
  highlights: {
    earlyBp: { ...bp, sbp: 116, dbp: 72, gaWeeks: 10 },
    raisedBefore: null,
    highestBp: { ...bp, sbp: 148, dbp: 94, gaWeeks: 28, raised: 1, measured: 4 },
    weight: {
      first: { kg: 52, at: bp.at, gaWeeks: 10 },
      last: { kg: 60.5, at: '2026-12-01T02:30:00.000Z', gaWeeks: 28 },
      believable: true,
    },
    conditions: [],
    diagnosesUnread: [],
  },
  allergies: { items: [], notes: [], unread: [], withheld: [] },
  sources: [{ hospitalName: 'รพ.ชุมชน', syncedAt: '2026-12-25T00:20:00.000Z' }],
  otherPersonAt: [],
  nameDiffers: false,
  ...over,
});
