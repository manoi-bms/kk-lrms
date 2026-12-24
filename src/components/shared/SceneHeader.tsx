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

/** The sentence, wrapping only between its phrases. */
function Phrases({ text }: { text: string }) {
  return phrases(text).map((p, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <span data-phrase className="inline-block">
        {p}
      </span>
    </Fragment>
  ));
}

export interface SceneHeaderProps {
  scene: SceneName;
  title: string;
  /** Second line of the heading: who or what needs attention, or the all-clear. */
  attention?: string;
  attentionTone?: AttentionTone;
  subtitle?: ReactNode;
  freshness?: { lastSyncAt: string | null; syncStatus?: string; label?: string };
  actions?: ReactNode;
}

export function SceneHeader({
  scene,
  title,
  attention,
  attentionTone = 'urgent',
  subtitle,
  freshness,
  actions,
}: SceneHeaderProps) {
  const art = illustrationsEnabled();
  return (
    <div
      className={cn(
        'relative isolate flex flex-col justify-end overflow-hidden px-4 pb-6 md:px-8',
        art ? 'min-h-60 pt-32 md:min-h-64 md:pt-6' : 'pt-6',
      )}
    >
      {art && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 -z-10 h-40 md:left-auto md:h-full md:w-3/5 xl:w-4/5"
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
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-page text-ink">
            <Phrases text={title} />
            {attention && (
              <>
                {' '}
                <span data-tone={attentionTone} className={cn('block', TONE[attentionTone])}>
                  <Phrases text={attention} />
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
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
