// The app runs as a user that owns nothing under /app. Without a writable
// .next/cache, next/image resizes the same picture again on every view.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dockerfile = readFileSync(join(process.cwd(), 'Dockerfile'), 'utf8').replace(/\\\n\s*/g, ' ');
const runner = dockerfile.slice(dockerfile.indexOf('AS runner'));
const lines = runner.split('\n');

describe('Dockerfile runner stage', () => {
  it('gives the app user a picture cache it can write to', () => {
    const cache = lines.findIndex(
      (line) =>
        /^RUN\b.*mkdir -p \S*\.next\/cache\b/.test(line) &&
        /chown nextjs:nodejs \S*\.next\/cache\b/.test(line),
    );
    const copyBuild = lines.findIndex((line) => line.includes('.next/standalone'));
    const dropRoot = lines.findIndex((line) => line.startsWith('USER nextjs'));

    expect(cache).toBeGreaterThan(copyBuild);
    expect(cache).toBeLessThan(dropRoot);
  });
});
