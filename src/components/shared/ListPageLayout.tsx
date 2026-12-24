// src/components/shared/ListPageLayout.tsx
// The list-page frame (UI sub-project 4): an @container root (page layouts
// switch on CONTENT width, not viewport — the sidebar takes 232px), the
// cached-data banner, and the PageHeader with the page-data freshness label.
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { SceneHeader } from '@/components/shared/SceneHeader';
import type { SceneName } from '@/config/illustrations';
import type { AttentionTone } from '@/config/page-headlines';
import { ErrorState } from '@/components/shared/ErrorState';
import { PAGE_DATA_FRESHNESS_LABEL } from '@/config/list-page';

export interface ListPageStale {
  message: string;
  onRetry: () => void;
  /** When known, the remedy names the auto-retry cadence. */
  refreshSeconds?: number;
  lastUpdatedAt?: string | null;
}

export function ListPageLayout({
  scene,
  title,
  attention,
  attentionTone,
  subtitle,
  actions,
  updatedAt,
  freshnessLabel = PAGE_DATA_FRESHNESS_LABEL,
  stale,
  children,
}: {
  /** The picture behind the heading; without one the heading stands alone. */
  scene?: SceneName;
  title: string;
  attention?: string;
  attentionTone?: AttentionTone;
  subtitle?: string;
  actions?: ReactNode;
  /** When this page's data was fetched; omitted until the first success. */
  updatedAt?: string | null;
  /** Override when `updatedAt` is a HOSxP sync time (e.g. one hospital's
   *  console: "ซิงค์ล่าสุด"), not the page fetch time. */
  freshnessLabel?: string;
  stale?: ListPageStale | null;
  children: ReactNode;
}) {
  const freshness = updatedAt ? { lastSyncAt: updatedAt, label: freshnessLabel } : undefined;
  return (
    <div className="@container min-h-full bg-surface-page">
      {stale && (
        <ErrorState
          variant="banner"
          message={stale.message}
          lastUpdatedAt={stale.lastUpdatedAt ?? updatedAt ?? null}
          remedy={
            stale.refreshSeconds
              ? `ระบบจะลองใหม่อัตโนมัติทุก ${stale.refreshSeconds} วินาที หรือกด ลองใหม่`
              : 'ระบบจะลองใหม่อัตโนมัติ หรือกด ลองใหม่'
          }
          onRetry={stale.onRetry}
        />
      )}
      {scene ? (
        <SceneHeader
          scene={scene}
          title={title}
          attention={attention}
          attentionTone={attentionTone}
          subtitle={subtitle}
          actions={actions}
          freshness={freshness}
        />
      ) : (
        <div className="px-4 pt-6 md:px-8">
          <PageHeader title={title} subtitle={subtitle} actions={actions} freshness={freshness} />
        </div>
      )}
      <div className="flex flex-col gap-6 px-4 pb-10 md:px-8">{children}</div>
    </div>
  );
}
