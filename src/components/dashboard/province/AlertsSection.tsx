// งานค้าง: the overdue work, each row a link to its pre-filtered board. Women
// due soon are upcoming work, so they sit in the care strip (ContinuumSection)
// instead. The kiosk keeps AlertBar.
'use client';

import Link from 'next/link';
import { CircleCheck } from 'lucide-react';
import type { DashboardAlerts } from '@/types/api';
import { SectionCard } from '@/components/shared/SectionCard';
import { HintButton } from '@/components/shared/HintButton';
import { ALERT_DEFINITIONS } from './alert-definitions';

const TASKS = ALERT_DEFINITIONS.filter((d) => d.kind === 'alarm');

export function AlertsSection({ alerts }: { alerts: DashboardAlerts }) {
  return (
    <SectionCard title="งานค้าง">
      <ul className="-mx-5 -mb-5 border-t border-border">
        {TASKS.map((def) => {
          const value = alerts[def.key];
          return (
            <li
              key={def.key}
              data-testid={def.testId}
              className="relative flex items-center gap-4 border-b border-border px-5 py-3 transition-colors last:border-b-0 hover:bg-brand-soft/60"
            >
              {value > 0 ? (
                <span className="min-w-14 text-kpi tabular-nums text-danger-text">{value.toLocaleString('en-US')}</span>
              ) : (
                <CircleCheck aria-hidden="true" className="h-6 w-14 shrink-0 text-ink-subtle" />
              )}
              <Link
                href={def.href}
                className="min-w-0 flex-1 text-body text-ink outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand"
              >
                {value > 0 ? def.label : def.zeroLabelTh}
              </Link>
              <HintButton
                label={def.label}
                title={def.tooltipTitle}
                body={def.tooltipBodyTh}
                className="text-ink-muted"
              />
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
