// The build this code came from; next.config.ts injects both at build time. In
// a browser it is the build the page was loaded from, on the server the one it
// runs: when they differ, the page is out of date.
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev';
export const BUILD_TIME = process.env.NEXT_PUBLIC_BUILD_TIME ?? '';

const numbered = (build: string | null | undefined) => Boolean(build) && build !== 'dev';

export function isOtherBuild(served: string | null | undefined, own: string): boolean {
  return numbered(served) && numbered(own) && served !== own;
}
