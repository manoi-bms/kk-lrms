// tests/unit/config/illustrations.test.ts
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  HERO_ILLUSTRATION_SRC,
  ILLUSTRATION_SRC,
  PATIENT_PLACEHOLDER_SRC,
  SCENE_SRC,
} from '@/config/illustrations';

const root = path.resolve(__dirname, '../../..');
const manifest = JSON.parse(
  readFileSync(path.join(root, 'scripts/illustrations/manifest.json'), 'utf8'),
) as {
  model: string;
  style: string;
  items: Array<{ file: string; prompt: string; seed: number }>;
};

const ALL = [
  ...Object.values(ILLUSTRATION_SRC),
  ...Object.values(SCENE_SRC),
  ...Object.values(HERO_ILLUSTRATION_SRC),
  PATIENT_PLACEHOLDER_SRC,
];

const size = (src: string) => sharp(path.join(root, 'public', src)).metadata();

describe('illustration set', () => {
  it.each(ALL)('%s exists, ≤150 KB, and is in the manifest', (src) => {
    const file = path.join(root, 'public', src);
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThanOrEqual(150 * 1024);
    expect(manifest.items.some((i) => `/illustrations/${i.file}` === src)).toBe(true);
  });

  it('ships no picture that nothing uses', () => {
    const files = readdirSync(path.join(root, 'public/illustrations'));
    expect(files.map((f) => `/illustrations/${f}`).sort()).toEqual([...ALL].sort());
  });

  // The October login picture was 900 px stretched over half a desktop screen.
  it.each(Object.values(SCENE_SRC))('%s is wide enough to stay sharp', async (src) => {
    const { width = 0, height = 1 } = await size(src);
    expect(width).toBeGreaterThanOrEqual(1500);
    expect(width / height).toBeGreaterThan(2);
  });

  it('the login picture is portrait and tall enough to stay sharp', async () => {
    const { width = 0, height = 0 } = await size(HERO_ILLUSTRATION_SRC.loginHero);
    expect(height).toBeGreaterThanOrEqual(1300);
    expect(height).toBeGreaterThan(width);
  });

  it('every manifest item records a fixed seed and forbids the red-cross emblem', () => {
    for (const i of manifest.items) {
      expect(Number.isInteger(i.seed) && i.seed > 0).toBe(true);
      expect(`${manifest.style} ${i.prompt}`).toMatch(/no red cross/i);
    }
  });
});
