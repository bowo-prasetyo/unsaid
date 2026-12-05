import { tm } from '../i18n/messages';
import { defineTool, ToolError, type SummaryItem } from '../core/types';

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const validateHex = (v: string) => (HEX.test(v.trim()) ? null : tm('tools.code.color.enterHex', 'Enter a hex colour such as #1a73e8 or #fff'));

export function parseHex(value: string): [number, number, number] {
  const m = HEX.exec(value.trim());
  if (!m) throw new ToolError(tm('tools.code.color.hexColour', '"{{value}}" is not a hex colour.', { value }));
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG 2.x relative luminance of an sRGB color. */
export function luminance([r, g, b]: readonly [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export const contrastChecker = defineTool({
  id: 'color.contrast',
  slug: 'contrast-checker',
  category: 'color',
  title: 'Contrast checker',
  summary: 'Check the contrast ratio of two colours against the WCAG 2.2 AA and AAA requirements.',
  about:
    'Uses the WCAG 2.x contrast ratio. The ratio is truncated, never rounded up, so 4.499 shows as 4.49 and fails the 4.5 : 1 requirement as it should. Large text means at least 24 px, or 18.66 px bold.',
  keywords: ['wcag', 'accessibility', 'colour contrast', 'color contrast', 'a11y'],
  input: null,
  output: 'summary',
  params: [
    { key: 'foreground', type: 'text', label: 'Text colour', default: '#767676', code: true, validate: validateHex },
    { key: 'background', type: 'text', label: 'Background colour', default: '#ffffff', code: true, validate: validateHex },
  ],
  run: (_input, params): SummaryItem[] => {
    const ratio = contrastRatio(parseHex(String(params.foreground)), parseHex(String(params.background)));
    const check = (label: string, min: number): SummaryItem => ({
      label,
      value: tm('tools.code.color.needed', '{{min}} : 1 needed', { min }),
      note: ratio >= min ? tm('tools.code.color.pass', 'Pass') : tm('tools.code.color.fail', 'Fail'),
      tone: ratio >= min ? 'pass' : 'fail',
    });
    return [
      { label: tm('tools.code.color.contrastRatio', 'Contrast ratio'), value: `${(Math.floor(ratio * 100) / 100).toFixed(2)} : 1` },
      check(tm('tools.code.color.aaNormal', 'AA, normal text'), 4.5),
      check(tm('tools.code.color.aaLarge', 'AA, large text'), 3),
      check(tm('tools.code.color.aaGraphics', 'AA, interface components and graphics'), 3),
      check(tm('tools.code.color.aaaNormal', 'AAA, normal text'), 7),
      check(tm('tools.code.color.aaaLarge', 'AAA, large text'), 4.5),
    ];
  },
});

export const colorConverter = defineTool({
  id: 'color.convert',
  slug: 'color-converter',
  category: 'color',
  title: 'Colour converter',
  summary: 'Convert colours between HEX, RGB, HSL and OKLCH, and see their contrast with white and black.',
  about:
    'Accepts the CSS forms: #rgb, #rrggbb (with optional alpha), rgb(), hsl() and oklch(), in both the modern space-separated and the older comma syntax. OKLCH is a perceptual colour space: equal steps in lightness look equal, which makes it good for palettes. Colours outside the sRGB range are clipped and marked. Contrast ratios follow WCAG 2.x and ignore transparency.',
  keywords: ['hex to rgb', 'rgb to hex', 'hsl', 'oklch', 'colour picker', 'color picker', 'color converter'],
  input: null,
  output: 'summary',
  params: [{ key: 'color', type: 'text', label: 'Colour', default: '#802d7c', code: true, placeholder: '#1a73e8, rgb(…), hsl(…) or oklch(…)' }],
  run: async (_input, params) => (await import('./impl/color')).describeColor(String(params.color)),
});

export const paletteGenerator = defineTool({
  id: 'color.palette',
  slug: 'color-palette-generator',
  category: 'color',
  title: 'Colour palette generator',
  summary: 'Build a 50–950 shade scale or a colour harmony (complementary, triadic and more) from one colour, with the text colour each shade needs.',
  about:
    'Works in OKLCH, a perceptual colour space, so steps of the scale look evenly spaced and harmonies keep the same lightness. Where a colour is too vivid for screens (outside sRGB) its chroma is reduced until it fits, keeping its lightness and hue. Each swatch says whether white or black text reads better on it, with the WCAG 2.x contrast ratio, so the scale can go straight into a design system.',
  keywords: ['colour scheme', 'color scheme', 'color palette', 'shades', 'tints', 'tailwind palette', 'complementary colours', 'complementary colors', 'oklch'],
  input: null,
  output: 'summary',
  params: [
    { key: 'color', type: 'text', label: 'Base colour', default: '#802d7c', code: true, placeholder: '#1a73e8, rgb(…), hsl(…) or oklch(…)' },
    {
      key: 'scheme',
      type: 'select',
      label: 'Palette',
      default: 'scale',
      options: [
        { value: 'scale', label: 'Shade scale (50–950)' },
        { value: 'complementary', label: 'Complementary' },
        { value: 'analogous', label: 'Analogous' },
        { value: 'triadic', label: 'Triadic' },
        { value: 'split', label: 'Split complementary' },
        { value: 'tetradic', label: 'Tetradic' },
      ],
    },
  ],
  run: async (_input, params) => (await import('./impl/color')).palette(String(params.color), String(params.scheme)),
});

/** This category's tools, in catalogue order. */
export default [colorConverter, paletteGenerator, contrastChecker];
