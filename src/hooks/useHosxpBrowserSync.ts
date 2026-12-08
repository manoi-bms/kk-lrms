// The one HOSxP → KK-LRMS sync pipeline for every page a hospital can land on.
//
// Production runs browser-only sync (server-side polling is disabled): data
// reaches the central cache only while a signed-in tab runs this hook. Some
// hospitals open /hospital-maternity-ward straight from HOSxP and never visit
// `/`, so both pages mount this same hook — same onboarding, same poll
// cadence and skip gates, same status rules — instead of wiring the pieces
// separately and drifting apart.
'use client';

import { useBrowserPoll } from '@/hooks/useBrowserPoll';
import {
  useOnboardHosxpSync,
  type OnboardHosxpSyncState,
} from '@/hooks/useOnboardHosxpSync';
import { useOnboardHosxpWebhook } from '@/hooks/useOnboardHosxpWebhook';
import {
  deriveHosxpSyncStatus,
  describeHosxpSyncDetail,
  describeHosxpSyncHelp,
} from '@/lib/hosxp-sync-status';

export function useHosxpBrowserSync() {
  // Auto-provisions HOSxP's webhook_setting row on first onboarding; no-op
  // without a BMS session / marketplace_token.
  const { state: onboardingState } = useOnboardHosxpWebhook();
  const { state: rawSyncState } = useOnboardHosxpSync();
  // Every 60s while the tab is open; its SSE fan-out refreshes everyone else.
  const { state: pollState, runNow } = useBrowserPoll();

  // Overlay live browser-poll progress/errors once the browser poller has
  // started or errored so the header chip and diagnostics reflect real cycles
  // instead of a dead server-side "scheduled · 0/0 cycles". Preserve the raw
  // onboarding state reference before any browser poll activity occurs.
  const hasLivePollActivity =
    rawSyncState?.ran !== false &&
    (pollState.isRunning ||
      (pollState.cycleCount ?? 0) > 0 ||
      Boolean(pollState.lastError) ||
      Boolean(pollState.permanentlyBlocked));

  const hosxpSyncState: OnboardHosxpSyncState | null = hasLivePollActivity
    ? {
        ...(rawSyncState ?? { ran: true }),
        started: rawSyncState?.started ?? true,
        running: pollState.isRunning,
        phase: pollState.isRunning
          ? 'querying_hosxp'
          : pollState.lastError
            ? 'failed'
            : 'complete',
        lastRunAt: pollState.lastRunAt ?? rawSyncState?.lastRunAt ?? null,
        lastSuccessAt:
          !pollState.lastError && pollState.lastRunAt
            ? pollState.lastRunAt
            : rawSyncState?.lastSuccessAt ?? null,
        lastError: pollState.lastError ?? null,
        cycleCount: pollState.cycleCount ?? rawSyncState?.cycleCount ?? 0,
        successCount:
          pollState.cycleCount != null
            ? Math.max(0, pollState.cycleCount - (pollState.lastError ? 1 : 0))
            : rawSyncState?.successCount ?? 0,
      }
    : rawSyncState;

  const hosxpStatus = deriveHosxpSyncStatus(hosxpSyncState);

  return {
    hosxpSyncState,
    hosxpStatus,
    hosxpDetail: describeHosxpSyncDetail(hosxpSyncState, hosxpStatus),
    hosxpHelp: describeHosxpSyncHelp(hosxpSyncState, hosxpStatus),
    onboardingError: onboardingState?.error ?? null,
    syncing: pollState.isRunning,
    /** Run one poll cycle now; ref-guarded, so it is a no-op while one is in flight. */
    syncNow: runNow,
  };
}

export type HosxpBrowserSync = ReturnType<typeof useHosxpBrowserSync>;
