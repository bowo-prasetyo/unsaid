/**
 * The Unsaid brand in one place: name, tagline, colours, the mark and the wordmark.
 * Used by the header logo (src/ui/Logo.tsx) and by scripts/make-brand-assets.ts,
 * which draws the favicon, app icons, logo files and the social image from it.
 * See docs/BRAND.md for how to use them.
 */

export const BRAND_NAME = 'Unsaid';
export const TAGLINE = 'Everyday tools for what you type';

/** Fixed brand colours, for artwork. The UI's light and dark themes live in src/ui/styles.css. */
export const COLORS = {
  /**
   * Plum ink: the tile, links and primary buttons. Unsaid's own colour, clear of the family's
   * others in hue: Unsent's indigo, Intact's teal, and the seal (docs/BRAND.md).
   */
  ink: '#802d7c',
  /** Paper: the speech bubble, and the light theme's background family (shared with Unsent). */
  paper: '#fffdf8',
  paperDeep: '#f7f5f0',
  /** Seal: the one warm accent, shared with Unsent. */
  seal: '#e0522b',
  sealLight: '#ffb59c',
  /** Night: the dark theme's background, and text on paper (shared with Unsent). */
  night: '#0f111a',
  text: '#1b1d26',
  /** Text colours for the social image, as in the light theme. */
  muted: '#5c6070',
  sealText: '#b93c19',
  /** Soft plum, the light theme's --accent-soft: highlights and chips on paper in artwork. */
  inkSoft: '#f9e9f7',
} as const;

export type MarkVariant = 'standard' | 'small' | 'maskable';

/** The speech bubble: a rounded box with its tail at the lower left. */
const BUBBLE = 'M19 15H45A7 7 0 0 1 52 22V37A7 7 0 0 1 45 44H31L21.4 51.2C20.4 52 19 51.3 19 50V44A7 7 0 0 1 12 37V22A7 7 0 0 1 19 15Z';
const BUBBLE_SMALL = 'M17 12H47A8 8 0 0 1 55 20V38A8 8 0 0 1 47 46H31L19.6 54.6C18.3 55.6 16.5 54.7 16.5 53V46A8 8 0 0 1 9 38V20A8 8 0 0 1 17 12Z';

/**
 * The mark, drawn on a 64×64 grid: a speech bubble sealed with wax, on a plum ink tile.
 * Words kept to yourself, as Unsent's sealed envelope is a letter kept at home.
 * - standard: 48 px and up; the seal shows its pressed ring.
 * - small: favicons (16–32 px); larger bubble and seal, no ring.
 * - maskable: full-bleed square for Android adaptive icons; the bubble sits inside the safe zone.
 */
export function markShapes(variant: MarkVariant = 'standard'): string {
  const c = COLORS;
  if (variant === 'small') {
    return [`<rect width="64" height="64" rx="13" fill="${c.ink}"/>`, `<path d="${BUBBLE_SMALL}" fill="${c.paper}"/>`, `<circle cx="32" cy="29" r="10" fill="${c.seal}"/>`].join('');
  }
  const bubble = [
    `<path d="${BUBBLE}" fill="${c.paper}"/>`,
    `<circle cx="32" cy="29.5" r="7.5" fill="${c.seal}"/>`,
    `<circle cx="32" cy="29.5" r="3.8" fill="none" stroke="${c.sealLight}" stroke-width="1.6"/>`,
  ].join('');
  if (variant === 'maskable') {
    return `<rect width="64" height="64" fill="${c.ink}"/><g transform="translate(32 33) scale(0.82) translate(-32 -33)">${bubble}</g>`;
  }
  return `<rect width="64" height="64" rx="14" fill="${c.ink}"/>${bubble}`;
}

/** A complete SVG file of the mark. */
export function markSvg(variant: MarkVariant = 'standard'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${markShapes(variant)}</svg>`;
}

/**
 * The wordmark "unsaid", outlined from Inter Display SemiBold by scripts/outline-wordmark.py.
 * Units: the x-height is 100; `baseline` is measured from the top of the ink box (the top of the "d").
 */
export const WORDMARK = {
  width: 548.1,
  height: 144.4,
  baseline: 142.0,
  d: 'M35.6 144C49.4 144 59.6 138 66.4 126.7V142H89.9V42H65.9V98.6C65.9 115.6 56.6 123.1 44 123.1C31.3 123.1 23.9 115.4 23.9 100.8V42H0V104.5C0 130.2 14.7 144 35.6 144ZM132 85.5C132 68.5 141.4 61 153.9 61C166.7 61 174.1 68.7 174.1 83.3V142H198V79.5C198 53.9 183.3 40.1 162.3 40.1C148.6 40.1 138.5 46.1 131.7 57.4V42H108.2V142H132ZM255.5 144.4C280.3 144.4 298 132.1 298 112.6C298 97.9 288.8 89.2 269 85L251 81.3C242.7 79.5 237.7 75.9 237.7 69.9C237.7 63.1 244.2 57.8 254.7 57.8C265.6 57.8 272.9 64.3 273.1 73.2H295.5C294.9 52.7 278.4 39.9 254.1 39.9C229.7 39.9 213.9 52.3 213.9 70.6C213.9 85.8 223.9 95.5 243 99.5L260.1 103C268.5 104.8 273.7 108.3 273.7 114.4C273.7 121.5 266.7 126.5 255.2 126.5C243.2 126.5 236.2 120.9 235.2 111.2H211.6C213.1 132.7 231.2 144.4 255.5 144.4ZM341.8 143.7C358.1 143.7 366.6 136.8 371.3 127.9H371.7V142H395.2V73.9C395.2 53 379.7 40.1 353.7 40.1C327.5 40.1 311.3 53.2 310.1 73.1H333.1C333.8 64.7 341.6 58.6 353.2 58.6C364.7 58.6 371.5 64.7 371.5 73.2V74C371.5 80.8 365.1 81.1 346.6 83.1C325.9 85.3 307.3 90.9 307.3 113.6C307.3 133.6 322 143.7 341.8 143.7ZM347.7 125.9C337.3 125.9 330.6 121.3 330.6 113.4C330.6 104.4 339.3 100.7 349.5 99.1C359.4 97.6 368.6 96.1 371.6 94.2V105C371.6 116.7 363.3 125.9 347.7 125.9ZM413.4 142H437.2V42H413.4ZM425.3 27.2C433.4 27.2 439.6 21.3 439.6 13.5C439.6 5.9 433.4 0 425.3 0C417.2 0 411 5.9 411 13.5C411 21.3 417.2 27.2 425.3 27.2ZM494.2 144C507.2 144 518.2 138.4 524.5 126.8H524.7V142H548.1V0.9H524.3V56.2H524.1C517.7 45.3 507 40.1 494 40.1C468.3 40.1 450.9 61.2 450.9 92C450.9 123.1 468 144 494.2 144ZM499.8 124.1C485 124.1 475 112.7 475 92C475 71.3 485 59.8 499.8 59.8C515.4 59.8 525.6 72.5 525.6 92C525.6 111.5 515.4 124.1 499.8 124.1Z',
} as const;

/**
 * The horizontal lockup (mark + wordmark) on a grid 64 units tall. The wordmark's
 * x-height is centred on the seal, and the gap equals a quarter of the mark.
 */
export const LOCKUP = (() => {
  const scale = 0.25; // x-height = 25 units
  const gap = 16;
  const baseline = 29.5 + 12.5; // x-height centred on the seal's centre line
  const top = baseline - WORDMARK.baseline * scale;
  return {
    width: Math.round((64 + gap + WORDMARK.width * scale) * 10) / 10,
    height: 64,
    wordmarkTransform: `translate(${64 + gap} ${Math.round(top * 100) / 100}) scale(${scale})`,
  };
})();

/** The lockup as an SVG file. `wordmarkColor` defaults to text-on-paper; use "currentColor" inline. */
export function logoSvg(wordmarkColor: string = COLORS.text): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LOCKUP.width} ${LOCKUP.height}">` +
    markShapes('standard') +
    `<path transform="${LOCKUP.wordmarkTransform}" fill="${wordmarkColor}" d="${WORDMARK.d}"/>` +
    `</svg>`
  );
}
