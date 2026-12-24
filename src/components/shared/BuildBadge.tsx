// The deployed build's git SHA, so "did the new build actually go out?" can be
// answered from the screen. Sits at the foot of the menu and of the login page;
// it used to float over the bottom-right corner and cover content.
// next.config.ts injects both values at build time.
import { cn } from '@/lib/utils';

const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev';
const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? '';

export function BuildBadge({ className }: { className?: string }) {
  return (
    <p
      title={BUILD_TIME ? `Built ${BUILD_TIME}` : 'Build time unknown'}
      className={cn('select-all break-all text-caption', className)}
    >
      {BUILD_ID}
    </p>
  );
}
