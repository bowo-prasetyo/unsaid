import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORS, LOCKUP, WORDMARK, logoSvg, markSvg } from './brand';

const file = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').trim();

describe('brand assets', () => {
  it('committed vector files match src/brand/brand.ts (rerun scripts/make-brand-assets.ts)', () => {
    expect(file('public/favicon.svg')).toBe(markSvg('small'));
    expect(file('docs/brand/mark.svg')).toBe(markSvg('standard'));
    expect(file('docs/brand/logo.svg')).toBe(logoSvg(COLORS.text));
    expect(file('docs/brand/logo-dark.svg')).toBe(logoSvg(COLORS.paper));
  });

  it('the manifest names the app and lists icons that exist', () => {
    const manifest = JSON.parse(file('public/manifest.webmanifest'));
    expect(manifest.short_name).toBe('Unsaid');
    for (const icon of manifest.icons) expect(() => file(`public/${icon.src}`)).not.toThrow();
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  });

  it('the wordmark fits inside the lockup', () => {
    const [, ty, s] = LOCKUP.wordmarkTransform.match(/translate\([\d.]+ ([\d.]+)\) scale\(([\d.]+)\)/)!.map(Number);
    expect(ty).toBeGreaterThan(0);
    expect(ty! + WORDMARK.height * s!).toBeLessThan(LOCKUP.height);
  });
});

describe('brand colours', () => {
  it('the theme in styles.css uses the brand ink, paper and night', () => {
    const css = file('src/ui/styles.css');
    expect(css).toContain(`--accent: ${COLORS.ink};`);
    expect(css).toContain(`--bg: ${COLORS.paperDeep};`);
    expect(css).toContain(`--bg: ${COLORS.night};`);
    expect(JSON.parse(file('public/manifest.webmanifest')).theme_color).toBe(COLORS.ink);
  });
});
