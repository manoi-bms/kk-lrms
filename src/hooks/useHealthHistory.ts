'use client';

import useSWR from 'swr';
import type { HealthHistory } from '@/services/health-history';

/** Past visits change slowly; the current admission has its own faster feeds. */
const REFRESH_INTERVAL_MS = 5 * 60_000;

export function useHealthHistory(journeyId: string | null) {
  const { data, error, isLoading, mutate } = useSWR<HealthHistory>(
    journeyId ? `/api/journeys/${journeyId}/history` : null,
    { refreshInterval: REFRESH_INTERVAL_MS },
  );
  return { history: data ?? null, error: error as Error | undefined, isLoading, mutate };
}
