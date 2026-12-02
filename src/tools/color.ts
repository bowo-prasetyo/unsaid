import { defineTool, ToolError, type SummaryItem } from '../core/types';

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const validateHex = (v: string) => (HEX.test(v.trim()) ? null : 'Enter a hex color such as #1a73e8 or #fff');

export function parseHex(value: string): [number, number, number] {
  const m = HEX.exec(value.trim());
  if (!m) throw new ToolError(`"${value}" is not a hex color.`);
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG 2.x relative luminance of an sRGB color. */
export function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export const contrastChecker = defineTool({
  id: 'color.contrast',
  slug: 'contrast-checker',
  category: 'color',
  title: 'Contrast checker',
  summary: 'Check the contrast ratio of two colors against the WCAG 2.2 AA and AAA requirements.',
  about:
    'Uses the WCAG 2.x contrast ratio. The ratio is truncated, never rounded up, so 4.499 shows as 4.49 and fails the 4.5 : 1 requirement as it should. Large text means at least 24 px, or 18.66 px bold.',
  keywords: ['wcag', 'accessibility', 'color contrast', 'a11y'],
  input: null,
  output: 'summary',
  params: [
    { key: 'foreground', type: 'text', label: 'Text color', default: '#767676', code: true, validate: validateHex },
    { key: 'background', type: 'text', label: 'Background color', default: '#ffffff', code: true, validate: validateHex },
  ],
  run: (_input, params): SummaryItem[] => {
    const ratio = contrastRatio(parseHex(String(params.foreground)), parseHex(String(params.background)));
    const check = (label: string, min: number): SummaryItem => ({ label, value: `${min} : 1 needed`, note: ratio >= min ? 'Pass' : 'Fail' });
    return [
      { label: 'Contrast ratio', value: `${(Math.floor(ratio * 100) / 100).toFixed(2)} : 1` },
      check('AA, normal text', 4.5),
      check('AA, large text', 3),
      check('AA, interface components and graphics', 3),
      check('AAA, normal text', 7),
      check('AAA, large text', 4.5),
    ];
  },
});
