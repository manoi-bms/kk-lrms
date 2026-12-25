// The sync runs in the hospital's browser. One import of a server module there
// pulls Node's crypto into every page: half a megabyte nobody uses.
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const file = (name: string) =>
  [`${name}.ts`, `${name}.tsx`, `${name}/index.ts`].find((path) => existsSync(path));

function importsOf(path: string): string[] {
  const source = readFileSync(path, 'utf8');
  return [...source.matchAll(/^(?:import|export)\s(?!type\b)[^'";]*?from\s+'([^']+)'/gm)].map(([, name]) => name);
}

it('the browser sync reaches no Node module', () => {
  const seen = new Set<string>();
  const nodeModules: string[] = [];
  const queue = ['src/lib/browser-poll.ts'];
  for (let path = queue.pop(); path; path = queue.pop()) {
    if (seen.has(path)) continue;
    seen.add(path);
    for (const name of importsOf(path)) {
      if (/^(node:|crypto$|fs$|path$|pg$)/.test(name)) nodeModules.push(`${path} -> ${name}`);
      const next = name.startsWith('@/') ? file(name.replace('@/', 'src/')) : undefined;
      if (next) queue.push(next);
    }
  }
  expect(seen.size).toBeGreaterThan(5);
  expect(nodeModules).toEqual([]);
});
