// src/hooks/usePresenceHeartbeat.ts
'use client';
import { useEffect, useState } from 'react';

const HEARTBEAT_MS = 30_000;

/** Tells the server this page is open, and returns the build the server says it
 *  runs: null until it has said, then the last one it named. */
export function usePresenceHeartbeat(pathname: string, userId: string | undefined): string | null {
  const [servedBuild, setServedBuild] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    const sendHeartbeat = () => {
      if (document.visibilityState === 'hidden') return;
      fetch('/api/presence/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: pathname || '/' }),
        keepalive: true,
      })
        .then(async (res) => {
          if (!res.ok) return;
          const { build } = (await res.json()) as { build?: unknown };
          if (typeof build === 'string') setServedBuild(build);
        })
        .catch(() => {
          // Presence is best-effort and should not interrupt clinical workflows.
        });
    };
    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, HEARTBEAT_MS);
    window.addEventListener('focus', sendHeartbeat);
    document.addEventListener('visibilitychange', sendHeartbeat);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', sendHeartbeat);
      document.removeEventListener('visibilitychange', sendHeartbeat);
    };
  }, [pathname, userId]);
  return servedBuild;
}
