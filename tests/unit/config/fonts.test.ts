// tests/unit/config/fonts.test.ts
// Owner's rule (2026-12-25): Google Sarabun is the one font of the app, titles
// and numbers included. JetBrains Mono is only for real code (keys, samples).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const css = read('src/app/globals.css');

const SOURCES = readdirSync(path.join(root, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.(tsx?|css)$/.test(f))
  .map((f) => `src/${f.split(path.sep).join('/')}`);

/** API keys, JSON samples, field names and server addresses: 0/O and l/1 must differ. */
const CODE_FONT_FILES = [
  'src/components/about/WebhookApiSection.tsx',
  'src/components/about/about-blocks.tsx',
  'src/components/admin/BmsConfigTab.tsx',
  'src/components/admin/HospitalEditDialog.tsx',
  'src/components/admin/WebhookKeysTab.tsx',
];

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const filesMatching = (re: RegExp) => SOURCES.filter((f) => re.test(stripComments(read(f))));

describe('Sarabun is the default font', () => {
  it('scans the whole app', () => {
    expect(SOURCES.length).toBeGreaterThan(300);
  });

  it('only src/config/fonts.ts loads fonts: Sarabun, and JetBrains Mono for code', () => {
    expect(filesMatching(/next\/font/)).toEqual(['src/config/fonts.ts']);
    const names =
      read('src/config/fonts.ts').match(/import \{([^}]*)\} from 'next\/font\/google'/)?.[1] ?? '';
    expect(
      names
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
        .sort(),
    ).toEqual(['JetBrains_Mono', 'Sarabun']);
  });

  it('no second font for titles', () => {
    expect(css).toContain('--font-sans: var(--font-sarabun);');
    expect(filesMatching(/font-heading|anuphan/i)).toEqual([]);
  });

  it('Thai letters inside code fall back to Sarabun (JetBrains Mono has none)', () => {
    expect(css).toContain('--font-mono: var(--font-jetbrains-mono), var(--font-sarabun);');
  });

  it('nothing names a font by hand', () => {
    expect(filesMatching(/fontFamily/)).toEqual([]);
    const byHand = [...stripComments(css).matchAll(/(?:font-family|\bfont):\s*([^;]+);/g)]
      .map((m) => m[1].trim())
      .filter((v) => !v.includes('var(--font-sans)'));
    expect(byHand).toEqual([]);
  });

  it('the map does not keep the Helvetica its own stylesheet sets', () => {
    expect(css).toMatch(/body \.leaflet-container\s*\{\s*font-family: var\(--font-sans\);/);
  });

  it('the code font is used for code only', () => {
    expect(
      filesMatching(/\bfont-mono\b/)
        .filter((f) => !f.endsWith('.css'))
        .sort(),
    ).toEqual(CODE_FONT_FILES);
  });

  // The crash page replaces the root layout, so it must bring the font itself.
  it.each(['src/app/layout.tsx', 'src/app/global-error.tsx'])(
    '%s puts the fonts on <html>',
    (file) => {
      const src = read(file);
      expect(src).toMatch(/<html[^>]*className=\{fontVariables\}/);
      expect(src).toContain("import './globals.css';");
    },
  );
});
