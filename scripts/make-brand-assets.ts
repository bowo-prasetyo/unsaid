/**
 * Draws every Unsaid brand file from src/brand/brand.ts:
 *   public/favicon.svg, favicon.ico, apple-touch-icon.png, icon-192.png, icon-512.png,
 *   icon-maskable-512.png, og-image.png, and docs/brand/{mark,logo,logo-dark}.svg,
 *   and docs/brand/social-preview.png (the GitHub repository's social preview).
 *
 * Usage: node scripts/make-brand-assets.ts   (Node 22.18+, which runs TypeScript directly)
 * Rasterises with the Playwright Chromium the e2e tests use. The social image's headline
 * uses Inter Display from INTER_DIR (default /usr/share/fonts/opentype/inter), else system-ui;
 * the repository preview's code uses DejaVu Sans Mono from MONO_FONT, else the system monospace.
 * The outputs are committed; rerun this after changing the brand.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { BRAND_NAME, COLORS, LOCKUP, TAGLINE, logoSvg, markSvg, type MarkVariant } from '../src/brand/brand.ts';

const root = new URL('../', import.meta.url);
const out = (path: string) => new URL(path, root);
mkdirSync(out('docs/brand/'), { recursive: true });

// Vector files.
writeFileSync(out('public/favicon.svg'), markSvg('small') + '\n');
writeFileSync(out('docs/brand/mark.svg'), markSvg('standard') + '\n');
writeFileSync(out('docs/brand/logo.svg'), logoSvg(COLORS.text) + '\n');
writeFileSync(out('docs/brand/logo-dark.svg'), logoSvg(COLORS.paper) + '\n');

const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }));
const page = await browser.newPage({ deviceScaleFactor: 1 });

/** Render HTML into a PNG of exactly width × height pixels. Transparent unless the HTML paints a background. */
async function png(p: Page, html: string, width: number, height: number): Promise<Buffer> {
  await p.setViewportSize({ width, height });
  await p.setContent(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>${html}</body></html>`);
  await p.evaluate(() => document.fonts.ready);
  return p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height } });
}

const sized = (svg: string, size: number) => svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
const icon = (variant: MarkVariant, size: number) => png(page, sized(markSvg(variant), size), size, size);

writeFileSync(out('public/icon-192.png'), await icon('standard', 192));
writeFileSync(out('public/icon-512.png'), await icon('standard', 512));
writeFileSync(out('public/icon-maskable-512.png'), await icon('maskable', 512));
// iOS rounds the corners itself and shows transparency as black, so the touch icon is full-bleed.
writeFileSync(out('public/apple-touch-icon.png'), await icon('maskable', 180));

// favicon.ico: PNG images inside an ICO container (supported by every current browser).
const icoSizes = [16, 32, 48];
const images = await Promise.all(icoSizes.map((s) => icon('small', s)));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach((img, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(icoSizes[i]! % 256, e);
  header.writeUInt8(icoSizes[i]! % 256, e + 1);
  header.writeUInt16LE(1, e + 4); // colour planes
  header.writeUInt16LE(32, e + 6); // bits per pixel
  header.writeUInt32LE(img.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += img.length;
});
writeFileSync(out('public/favicon.ico'), Buffer.concat([header, ...images]));

// Social image (Open Graph / X), 1200 × 630.
const interDir = process.env.INTER_DIR ?? '/usr/share/fonts/opentype/inter';
const fontFace = (file: string, weight: number) => {
  const path = `${interDir}/${file}`;
  if (!existsSync(path)) return '';
  return `@font-face{font-family:Brand;font-weight:${weight};src:url(data:font/otf;base64,${readFileSync(path).toString('base64')})}`;
};
const faces = fontFace('InterDisplay-Bold.otf', 700) + fontFace('InterDisplay-Medium.otf', 500);
if (!faces) console.warn(`Inter Display not found in ${interDir}; the social image falls back to system-ui.`);
const logoHeight = 88;
const og = `
<style>
  ${faces}
  .og{box-sizing:border-box;width:1200px;height:630px;padding:84px 96px;background:${COLORS.paperDeep};color:${COLORS.text};
      font-family:Brand,system-ui,sans-serif;display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden}
  .og h1{font-size:84px;line-height:1.02;letter-spacing:-0.035em;font-weight:700;margin:0}
  .og h1 span{color:${COLORS.sealText}}
  .og p{font-size:32px;line-height:1.35;font-weight:500;color:${COLORS.muted};margin:22px 0 0;max-width:820px}
  .og .bar{position:absolute;left:0;right:0;bottom:0;height:14px;background:${COLORS.ink}}
</style>
<div class="og">
  ${logoSvg(COLORS.text).replace('<svg ', `<svg height="${logoHeight}" width="${(LOCKUP.width * logoHeight) / LOCKUP.height}" aria-label="${BRAND_NAME}" `)}
  <div>
    <h1>Every quick task.<br><span>Nothing said.</span></h1>
    <p>${TAGLINE}: text, data, developer and colour tools that run on your device.</p>
  </div>
  <div class="bar"></div>
</div>`;
writeFileSync(out('public/og-image.png'), await png(page, og, 1200, 630));

// GitHub repository social preview, 1280 × 640 (GitHub's recommended size; 2:1).
// Developers see it when the repository's link is shared, often only about 400 px wide, and some
// sites crop it to 1.91:1, so the type is large and nothing sits within 40 px of the left or right
// edge. The left half carries the promise; the right half shows what is particular to Unsaid:
// tools chained into a workflow (JSON → table → CSV), with "00123" kept exact at every step.
const monoPath = process.env.MONO_FONT ?? '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf';
const monoFace = existsSync(monoPath) ? `@font-face{font-family:Code;src:url(data:font/ttf;base64,${readFileSync(monoPath).toString('base64')})}` : '';
if (!monoFace) console.warn(`${monoPath} not found; the repository preview's code falls back to the system monospace.`);
const semibold = fontFace('InterDisplay-SemiBold.otf', 600);
const arrow = `<svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true"><path d="M9 1v18M2 12l7 8 7-8" fill="none" stroke="${COLORS.paper}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const kept = (s: string) => `<span class="kept">${s}</span>`;
const previewLogo = 72;
const preview = `
<style>
  ${faces}${semibold}${monoFace}
  .sp{box-sizing:border-box;width:1280px;height:640px;display:flex;background:${COLORS.paperDeep};color:${COLORS.text};font-family:Brand,system-ui,sans-serif;overflow:hidden}
  .sp *{box-sizing:border-box}
  .sp .say{flex:1;padding:72px 0 72px 88px;display:flex;flex-direction:column;justify-content:space-between}
  .sp h1{font-size:72px;line-height:1.02;letter-spacing:-0.035em;font-weight:700;margin:0}
  .sp h1 span{color:${COLORS.sealText}}
  .sp .tag{font-size:31px;font-weight:500;color:${COLORS.muted};margin:20px 0 0;letter-spacing:-0.01em}
  .sp ul{display:flex;gap:12px;list-style:none;margin:0;padding:0}
  .sp li{font-size:22px;font-weight:600;color:${COLORS.ink};background:${COLORS.inkSoft};border-radius:999px;padding:9px 18px}
  .sp .flow{width:486px;background:${COLORS.ink};padding:52px 56px;display:flex;flex-direction:column;justify-content:center}
  .sp .card{background:${COLORS.paper};border-radius:16px;padding:16px 22px 18px;box-shadow:0 6px 18px rgb(0 0 0 / 0.18)}
  .sp .kind{font-size:16px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${COLORS.muted};margin-bottom:6px}
  .sp pre,.sp table{margin:0;font:24px/1.42 Code,ui-monospace,monospace;color:${COLORS.text};white-space:pre;border-collapse:collapse}
  .sp th{text-align:left;font-weight:400;color:${COLORS.muted};padding:0 26px 2px 0;border-bottom:1.5px solid rgb(0 0 0 / 0.1)}
  .sp td{padding:3px 26px 0 0}
  .sp .kept{background:${COLORS.inkSoft};color:${COLORS.ink};border-radius:5px;padding:0 3px;margin:0 -3px}
  .sp .step{display:flex;align-items:center;gap:12px;color:${COLORS.paper};font-size:21px;font-weight:600;padding:11px 0 11px 22px}
</style>
<div class="sp">
  <div class="say">
    ${logoSvg(COLORS.text).replace('<svg ', `<svg height="${previewLogo}" width="${(LOCKUP.width * previewLogo) / LOCKUP.height}" aria-label="${BRAND_NAME}" `)}
    <div>
      <h1>Every quick task.<br><span>Nothing said.</span></h1>
      <p class="tag">${TAGLINE}.</p>
    </div>
    <ul><li>Instant</li><li>Exact</li><li>Composable</li><li>Private</li></ul>
  </div>
  <div class="flow">
    <div class="card"><div class="kind">JSON</div><pre>[{"id": "${kept('00123')}",
  "name": "Ada"}]</pre></div>
    <div class="step">${arrow}JSON to table</div>
    <div class="card"><div class="kind">Table</div><table><tr><th>id</th><th>name</th></tr><tr><td>${kept('00123')}</td><td>Ada</td></tr></table></div>
    <div class="step">${arrow}Table to CSV</div>
    <div class="card"><div class="kind">CSV</div><pre>id,name
${kept('00123')},Ada</pre></div>
  </div>
</div>`;
writeFileSync(out('docs/brand/social-preview.png'), await png(page, preview, 1280, 640));

await browser.close();
console.log('Brand assets written.');
