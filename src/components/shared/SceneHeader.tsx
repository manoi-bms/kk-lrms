// The top of every page: one sentence that says how things stand, over a quiet
// picture. The picture is decoration; everything it hints at is in the words.
import Image from 'next/image';
import { Fragment, type ReactNode } from 'react';
import { FreshnessBadge } from '@/components/shared/FreshnessBadge';
import { SCENE_SRC, illustrationsEnabled, type SceneName } from '@/config/illustrations';
import type { AttentionTone } from '@/config/page-headlines';
import { phrases } from '@/lib/phrases';
import { cn } from '@/lib/utils';

const TONE: Record<AttentionTone, string> = {
  urgent: 'text-danger-text',
  warn: 'text-warn-text',
  calm: 'text-ink-muted',
};

/** The sentence, wrapping only between its phrases; a list keeps each entry whole. */
function Phrases({ text, gap = false }: { text: string | readonly string[]; gap?: boolean }) {
  const parts = typeof text === 'string' ? phrases(text) : text;
  return parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <span data-phrase className={cn('inline-block', gap && 'mr-4')}>
        {p}
      </span>
    </Fragment>
  ));
}

export interface SceneHeaderProps {
  /** Without a picture the heading stands alone. */
  scene?: SceneName;
  title: string;
  /** Second line of the heading: who or what needs attention, or the all-clear. */
  attention?: string | readonly string[];
  attentionTone?: AttentionTone;
  subtitle?: ReactNode;
  freshness?: { lastSyncAt: string | null; syncStatus?: string; label?: string };
  actions?: ReactNode;
  /** A live picture, beside the words instead of behind them. */
  visual?: ReactNode;
  /** Pages about one person: a shorter picture, so her figures start higher. */
  compact?: boolean;
}

export function SceneHeader({
  scene,
  title,
  attention,
  attentionTone = 'urgent',
  subtitle,
  freshness,
  actions,
  visual,
  compact = false,
}: SceneHeaderProps) {
  const art = scene !== undefined && illustrationsEnabled();
  const words = (
    <>
      <h1 className="text-page text-ink">
        <Phrases text={title} />
        {attention && (
          <>
            {' '}
            <span data-tone={attentionTone} className={cn('block', TONE[attentionTone])}>
              <Phrases text={attention} gap={typeof attention !== 'string'} />
            </span>
          </>
        )}
      </h1>
      {subtitle && <p className="mt-1 text-body text-ink-muted">{subtitle}</p>}
      {freshness && (
        <FreshnessBadge
          className="mt-2"
          lastSyncAt={freshness.lastSyncAt}
          syncStatus={freshness.syncStatus}
          label={freshness.label}
        />
      )}
    </>
  );
  const buttons = actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>;
  if (visual) {
    return (
      <div className="grid gap-6 px-4 py-6 md:px-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex min-w-0 flex-col justify-center gap-5">
          <div>{words}</div>
          {buttons}
        </div>
        <div className="min-w-0">{visual}</div>
      </div>
    );
  }
  return (
    <div
      className={cn(
        'relative isolate flex flex-col justify-end overflow-hidden px-4 pb-6 md:px-8',
        !art && 'pt-6',
        art && (compact ? 'pt-24 md:min-h-52 md:pt-6' : 'min-h-60 pt-32 md:min-h-64 md:pt-6'),
      )}
    >
      {art && (
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-x-0 top-0 -z-10 md:left-auto md:h-full md:w-3/5 xl:w-4/5',
            compact ? 'h-32' : 'h-40',
          )}
        >
          <Image
            src={SCENE_SRC[scene]}
            alt=""
            fill
            priority
            sizes="(min-width: 1280px) 80vw, (min-width: 768px) 60vw, 100vw"
            className="object-cover object-right"
          />
          <div className="scene-fade absolute inset-0" />
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        {/* The picture grows with the page, so the words stop where its people
            begin: a warning must not run across them. */}
        <div className={cn('min-w-0 max-w-2xl', art && 'md:max-w-[55%] xl:max-w-[42%]')}>
          {words}
        </div>
        {buttons}
      </div>
    </div>
  );
}
