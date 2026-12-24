// Tailwind drops a class it does not know without a word: the bar, the tint or
// the text colour is simply not there. Every colour class built on one of our
// token families must name a token that exists.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/app/globals.css', 'utf8');
const TOKENS = new Set([...css.matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const FAMILIES = [...new Set([...TOKENS].map((t) => t.split('-')[0]))];

const CLASS = new RegExp(
  String.raw`(?<![\w-])(?:bg|text|border(?:-[trblxy])?|ring(?:-offset)?|fill|stroke|outline|divide|from|via|to|placeholder|decoration|accent|caret|shadow)-((?:${FAMILIES.join('|')})(?:-[a-z0-9]+)*)(?![\w-])`,
  'g',
);

/** Token classes in `source` that name no token. */
function unknownClasses(source: string): string[] {
  return [...source.matchAll(CLASS)].filter((m) => !TOKENS.has(m[1])).map((m) => m[0]);
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe('design token classes', () => {
  it('finds a class whose token does not exist', () => {
    expect(unknownClasses('bg-brand-soft0 text-ink bg-brand/20 border-b-ink-mutedd')).toEqual([
      'bg-brand-soft0',
      'border-b-ink-mutedd',
    ]);
  });

  it('every token class in the app names a real token', () => {
    const wrong = sources('src').flatMap((file) =>
      unknownClasses(readFileSync(file, 'utf8')).map((name) => `${file}: ${name}`),
    );
    expect(wrong).toEqual([]);
  });
});
