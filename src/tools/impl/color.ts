/** Color converter implementation, loaded when it first runs. */
import { tm } from '../../i18n/messages';
import { ToolError, type SummaryItem } from "../../core/types";
import { contrastRatio } from "../color";

export interface Rgba {
  r: number; // 0–255, may be fractional
  g: number;
  b: number;
  a: number; // 0–1
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const toLinear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export const fromLinear = (l: number) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);

/** sRGB to OKLCH (Björn Ottosson's OKLab, 2020). */
export function rgbToOklch({ r, g, b }: Rgba): { l: number; c: number; h: number } {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const c = Math.hypot(A, B);
  const h = c < 1e-4 ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c, h };
}

/** OKLCH to sRGB; `inGamut` is false when the color cannot be shown in sRGB and was clipped. */
export function oklchToRgb(l: number, c: number, h: number): { rgb: [number, number, number]; inGamut: boolean } {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m_ = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s_ = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const lin = [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_];
  const inGamut = lin.every((x) => x >= -1e-4 && x <= 1 + 1e-4);
  return { rgb: lin.map((x) => clamp(fromLinear(clamp(x, 0, 1)), 0, 255)) as [number, number, number], inGamut };
}

export function rgbToHsl({ r, g, b }: Rgba): { h: number; s: number; l: number } {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s: s * 100, l: l * 100 };
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const S = s / 100;
  const L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

export const num = (s: string, what: string) => {
  const n = Number(s);
  if (s.trim() === '' || !Number.isFinite(n)) throw new ToolError(tm('tools.code.color.number', '“{{text}}” is not a number in {{what}}.', { text: s, what }));
  return n;
};
export const alpha = (s: string | undefined) => (s === undefined ? 1 : clamp(s.endsWith('%') ? num(s.slice(0, -1), 'alpha') / 100 : num(s, 'alpha'), 0, 1));
export const hue = (s: string) => {
  const m = /^(-?[\d.]+)(deg|turn|rad|grad)?$/.exec(s);
  if (!m) throw new ToolError(tm('tools.code.color.hue', '“{{text}}” is not a hue.', { text: s }));
  const v = num(m[1]!, 'hue');
  return ((({ turn: v * 360, rad: (v * 180) / Math.PI, grad: v * 0.9 })[m[2] as 'turn'] ?? v) % 360 + 360) % 360;
};

/** Parse #rgb, #rgba, #rrggbb, #rrggbbaa, rgb(), hsl() and oklch(), in modern and comma syntax. */
export function parseColor(input: string): { color: Rgba; gamutNote?: string } {
  const s = input.trim().toLowerCase();
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (hex) {
    const h = hex[1]!.length <= 4 ? [...hex[1]!].map((c) => c + c).join('') : hex[1]!;
    const v = [0, 2, 4, 6].map((i) => parseInt(h.slice(i, i + 2) || 'ff', 16));
    return { color: { r: v[0]!, g: v[1]!, b: v[2]!, a: v[3]! / 255 } };
  }
  const fn = /^(rgba?|hsla?|oklch)\(\s*(.*?)\s*\)$/.exec(s);
  if (!fn) throw new ToolError(tm('tools.code.color.enterColourSuch', 'Enter a colour such as #1a73e8, rgb(26 115 232), hsl(217 82% 51%) or oklch(0.58 0.19 258).'));
  const [body, alphaPart] = fn[2]!.includes('/') ? fn[2]!.split('/').map((x) => x.trim()) : [fn[2]!, undefined];
  const parts = body!.split(/[\s,]+/).filter(Boolean);
  const commaAlpha = !alphaPart && parts.length === 4 ? parts.pop() : undefined;
  if (parts.length !== 3) throw new ToolError(tm('tools.code.color.needsThreeValues', '{{fn}}() needs three values.', { fn: fn[1] }));
  const a = alpha(alphaPart ?? commaAlpha);
  if (fn[1]!.startsWith('rgb')) {
    const [r, g, b] = parts.map((p) => clamp(p.endsWith('%') ? (num(p.slice(0, -1), 'rgb()') / 100) * 255 : num(p, 'rgb()'), 0, 255));
    return { color: { r: r!, g: g!, b: b!, a } };
  }
  if (fn[1]!.startsWith('hsl')) {
    const [r, g, b] = hslToRgb(hue(parts[0]!), clamp(num(parts[1]!.replace('%', ''), 'hsl()'), 0, 100), clamp(num(parts[2]!.replace('%', ''), 'hsl()'), 0, 100));
    return { color: { r, g, b, a } };
  }
  const l = parts[0]!.endsWith('%') ? num(parts[0]!.slice(0, -1), 'oklch()') / 100 : num(parts[0]!, 'oklch()');
  const c = parts[1]!.endsWith('%') ? (num(parts[1]!.slice(0, -1), 'oklch()') / 100) * 0.4 : num(parts[1]!, 'oklch()');
  const { rgb, inGamut } = oklchToRgb(clamp(l, 0, 1), Math.max(0, c), hue(parts[2]!));
  return { color: { r: rgb[0], g: rgb[1], b: rgb[2], a }, ...(inGamut ? {} : { gamutNote: tm('tools.code.color.outsideGamut', 'outside the sRGB range: clipped to the nearest displayable colour') }) };
}

export const round = (x: number, digits = 0) => Number(x.toFixed(digits));

export function describeColor(input: string): SummaryItem[] {
  const { color, gamutNote } = parseColor(input);
  const rgb = [color.r, color.g, color.b].map((x) => Math.round(x)) as [number, number, number];
  const a = round(color.a, 3);
  const hexA = a < 1 ? Math.round(color.a * 255).toString(16).padStart(2, '0') : '';
  const hex = `#${rgb.map((x) => x.toString(16).padStart(2, '0')).join('')}${hexA}`;
  const slashA = a < 1 ? ` / ${a}` : '';
  const hsl = rgbToHsl(color);
  const ok = rgbToOklch(color);
  const swatch = `rgb(${rgb.join(' ')}${slashA})`;
  const vsWhite = contrastRatio(rgb, [255, 255, 255]);
  const vsBlack = contrastRatio(rgb, [0, 0, 0]);
  const ratio = (x: number) => `${(Math.floor(x * 100) / 100).toFixed(2)} : 1`;
  const aa = (x: number) => (x >= 4.5 ? tm('tools.code.color.passText', 'Pass for text (AA)') : x >= 3 ? tm('tools.code.color.largeOnly', 'Large text only (AA)') : tm('tools.code.color.failText', 'Fail for text'));
  return [
    { label: tm('tools.code.color.hex', 'HEX'), value: hex, swatch, ...(gamutNote ? { note: gamutNote } : {}) },
    { label: tm('tools.code.color.rgb', 'RGB'), value: `rgb(${rgb.join(' ')}${slashA})` },
    { label: tm('tools.code.color.hsl', 'HSL'), value: `hsl(${round(hsl.h, 1)} ${round(hsl.s, 1)}% ${round(hsl.l, 1)}%${slashA})` },
    { label: tm('tools.code.color.oklch', 'OKLCH'), value: `oklch(${round(ok.l, 4)} ${round(ok.c, 4)} ${round(ok.h, 2)}${slashA})` },
    { label: tm('tools.code.color.contrastWhite', 'Contrast with white'), value: ratio(vsWhite), note: aa(vsWhite), tone: vsWhite >= 4.5 ? 'pass' : vsWhite >= 3 ? undefined : 'fail' },
    { label: tm('tools.code.color.contrastBlack', 'Contrast with black'), value: ratio(vsBlack), note: aa(vsBlack), tone: vsBlack >= 4.5 ? 'pass' : vsBlack >= 3 ? undefined : 'fail' },
  ];
}

/** The most saturated in-gamut color at this lightness and hue, up to `chroma` (binary search on chroma). */
export function gamutMap(l: number, chroma: number, h: number): [number, number, number] {
  let lo = 0;
  let hi = chroma;
  if (oklchToRgb(l, hi, h).inGamut) return oklchToRgb(l, hi, h).rgb;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (oklchToRgb(l, mid, h).inGamut) lo = mid;
    else hi = mid;
  }
  return oklchToRgb(l, lo, h).rgb;
}

const toHex = (rgb: readonly number[]) => `#${rgb.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;

/** Lightness of each step of a 50–950 scale, evenly spaced in perceived lightness. */
export const SCALE = [
  [50, 0.97],
  [100, 0.93],
  [200, 0.87],
  [300, 0.78],
  [400, 0.69],
  [500, 0.6],
  [600, 0.51],
  [700, 0.43],
  [800, 0.35],
  [900, 0.27],
  [950, 0.2],
] as const;

export function palette(input: string, scheme: string): SummaryItem[] {
  const { color } = parseColor(input);
  const base = rgbToOklch(color);
  const swatch = (label: string, l: number, c: number, h: number): SummaryItem => {
    const rgb = gamutMap(l, c, h);
    const hex = toHex(rgb);
    const ok = rgbToOklch({ r: rgb[0], g: rgb[1], b: rgb[2], a: 1 });
    const white = contrastRatio(rgb.map(Math.round) as [number, number, number], [255, 255, 255]);
    const black = contrastRatio(rgb.map(Math.round) as [number, number, number], [0, 0, 0]);
    const ratio = Math.max(white, black);
    const shown = `${(Math.floor(ratio * 100) / 100).toFixed(2)}\u00a0:\u00a01`;
    const params = { ratio: shown };
    const contrast =
      white >= black
        ? ratio >= 4.5
          ? tm('tools.code.color.whiteText', 'white\u00a0text {{ratio}}', params)
          : ratio >= 3
            ? tm('tools.code.color.whiteLarge', 'white\u00a0text {{ratio}}, large text only', params)
            : tm('tools.code.color.whiteLow', 'white\u00a0text {{ratio}}, too low for text', params)
        : ratio >= 4.5
          ? tm('tools.code.color.blackText', 'black\u00a0text {{ratio}}', params)
          : ratio >= 3
            ? tm('tools.code.color.blackLarge', 'black\u00a0text {{ratio}}, large text only', params)
            : tm('tools.code.color.blackLow', 'black\u00a0text {{ratio}}, too low for text', params);
    return {
      label,
      value: hex,
      swatch: hex,
      note: `oklch(${round(ok.l, 3)} ${round(ok.c, 3)} ${round(ok.h, 1)}) · ${contrast}`,
    };
  };
  if (scheme === 'scale') {
    // Chroma tapers towards white and black, where strong colors cannot exist.
    return SCALE.map(([step, l]) => swatch(String(step), l, base.c * (1 - Math.abs(l - 0.6) * 0.9), base.h));
  }
  const b = tm('tools.code.color.base', 'Base');
  const turns: Record<string, [string, number][]> = {
    complementary: [[b, 0], [tm('tools.code.color.complement', 'Complement'), 180]],
    analogous: [['−30°', -30], [b, 0], ['+30°', 30]],
    triadic: [[b, 0], ['+120°', 120], ['+240°', 240]],
    tetradic: [[b, 0], ['+90°', 90], ['+180°', 180], ['+270°', 270]],
    split: [[b, 0], ['+150°', 150], ['+210°', 210]],
  };
  const t = turns[scheme];
  if (!t) throw new ToolError(tm('tools.code.color.unknownScheme', 'Unknown scheme “{{scheme}}”.', { scheme }));
  return t.map(([label, turn]) => swatch(label, base.l, base.c, (base.h + turn + 360) % 360));
}
