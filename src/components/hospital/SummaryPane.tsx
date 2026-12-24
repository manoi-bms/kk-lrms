// The frame of the summary beside a roster: who, a way into the full page, and
// parts separated by space rather than boxes.
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export function SummaryPane({
  name,
  chip,
  facts,
  href,
  openLabel,
  children,
}: {
  name: string;
  chip?: ReactNode;
  facts: ReactNode;
  href: string;
  openLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-title text-ink">{name}</h2>
            {chip}
          </div>
          {facts}
        </div>
        <Link
          href={href}
          className="inline-flex h-10 items-center gap-1 rounded-lg bg-brand px-4 text-label text-white outline-none hover:bg-brand-strong focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
        >
          {openLabel}
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
      {children}
    </div>
  );
}

export function SummaryPart({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-body font-semibold text-ink">{title}</h3>
        {aside && <span className="text-caption text-ink-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}
