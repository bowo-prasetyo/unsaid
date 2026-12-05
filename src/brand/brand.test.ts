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

  it('the repository social preview is the size GitHub asks for (1280 × 640 PNG, under 1 MB)', () => {
    const png = readFileSync(new URL('../../docs/brand/social-preview.png', import.meta.url));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 640]);
    expect(png.length).toBeLessThan(1024 * 1024);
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
    // The artwork's soft plum is the light theme's, so highlights look the same in the app and in images.
    expect(css).toContain(`--accent-soft: ${COLORS.inkSoft};`);
  });
});

// --- Colour maths for the checks below (sRGB, WCAG 2.x, OKLCH) ---------------
const channels = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const hue = (hex: string) => {
  const [r, g, b] = channels(hex);
  const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt) as [number, number, number];
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
};
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
};

describe('the family’s colours (docs/BRAND.md)', () => {
  it('keep Unsaid’s ink at least 45° of OKLCH hue from the other inks, the seal and the error red', () => {
    const others = { 'Unsent indigo': '#3542b5', 'Intact Teal': '#0e6467', seal: COLORS.seal, 'error red': '#b42318' };
    for (const [name, hex] of Object.entries(others)) expect(hueGap(COLORS.ink, hex), name).toBeGreaterThanOrEqual(45);
  });

  it('meet WCAG AA contrast in the social images', () => {
    const pairs: [string, string, string, number][] = [
      ['text on paper', COLORS.text, COLORS.paperDeep, 4.5],
      ['muted on paper', COLORS.muted, COLORS.paperDeep, 4.5],
      ['seal text on paper (large text)', COLORS.sealText, COLORS.paperDeep, 3],
      ['ink on soft plum (chips, kept values)', COLORS.ink, COLORS.inkSoft, 4.5],
      ['text in the cards', COLORS.text, COLORS.paper, 4.5],
      ['muted in the cards', COLORS.muted, COLORS.paper, 4.5],
      ['paper on ink (step names)', COLORS.paper, COLORS.ink, 4.5],
    ];
    for (const [name, fg, bg, min] of pairs) expect(contrast(fg, bg), name).toBeGreaterThanOrEqual(min);
  });

  it('meet WCAG AA contrast in both themes', () => {
    const css = file('src/ui/styles.css');
    const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
    const light = tokens(css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)')));
    const dark = { ...light, ...tokens(css.slice(css.indexOf('@media (prefers-color-scheme: dark)')).split(/\n}\n/)[0]!) };
    expect([light.accent, dark.accent]).toEqual([COLORS.ink, '#e6a4e0']);
    for (const [theme, t] of Object.entries({ light, dark })) {
      const pairs: [string, string, number][] = [
        ['accent-text', 'accent', 4.5],
        ['accent-text', 'accent-hover', 4.5],
        ['accent', 'bg', 4.5],
        ['accent', 'surface', 4.5],
        ['accent', 'surface-2', 4.5],
        ['accent', 'accent-soft', 4.5],
        ['text', 'accent-soft', 4.5],
        ['muted', 'accent-soft', 4.5],
        ['border-strong', 'surface', 3],
      ];
      for (const [fg, bg, min] of pairs) expect(contrast(t[fg]!, t[bg]!), `${theme}: --${fg} on --${bg}`).toBeGreaterThanOrEqual(min);
    }
  });
});
