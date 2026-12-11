/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import { stripToolTexts } from './src/build/stripToolTexts';
import { PAGE_LANGUAGES } from './src/i18n/pageLanguages';

/**
 * Public path the app is served from. "/" by default; set BASE_PATH=/unsaid/
 * for GitHub Pages project sites (https://<user>.github.io/<repo>/).
 */
const BASE = `/${(process.env.BASE_PATH ?? '/').replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');

/** Absolute public URL of the site, e.g. https://user.github.io/unsaid/ (for canonical links and the sitemap). */
const SITE_URL = process.env.SITE_URL?.replace(/\/?$/, '/') ?? '';

/**
 * Content-Security-Policy for production builds: the page may not contact
 * any other origin, so what users type cannot leave the device even if a
 * dependency tried. Not applied in development, where Vite's client needs
 * inline scripts. 'wasm-unsafe-eval' is there for the WebAssembly password
 * hashing; it allows compiling WebAssembly, not eval() (docs/SPEC.md §6).
 */
const CSP = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the page compile WebAssembly (the password hash tool). It does not allow eval().
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "worker-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Serves THIRD_PARTY_NOTICES.md with the site as third-party-notices.txt, linked from the Licences page. */
function thirdPartyNotices(): Plugin {
  return {
    name: 'third-party-notices',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'third-party-notices.txt', source: readFileSync(new URL('./THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8') });
    },
  };
}

/**
 * Leaves the tools' about and example out of the category definitions the browser loads: each
 * tool page loads its own (src/build/stripToolTexts.ts). In the browser build and the dev server
 * only: pre-rendering and the scripts load the definitions without this config, and tests skip it,
 * so they all see the whole definitions.
 */
function stripToolTextsPlugin(): Plugin {
  const categories = [...readFileSync(new URL('./src/tools/load.ts', import.meta.url), 'utf8').matchAll(/import\('\.\/(\w+)'\)/g)].map((m) => m[1]);
  const file = new RegExp(`/src/tools/(${categories.join('|')})\\.ts$`);
  return {
    name: 'strip-tool-texts',
    enforce: 'pre',
    transform(code, id, options) {
      if (process.env.VITEST || options?.ssr || !file.test(id)) return;
      const out = stripToolTexts(code, id);
      // The same length and lines: the source map stays as it was.
      return out === undefined ? undefined : { code: out, map: null };
    },
  };
}

/**
 * Serves each tool's about and example (src/tools/texts/<slug>.json, written by
 * scripts/make-catalogue.mjs) at assets/texts-<hash>/<slug>.json, for its page to fetch
 * (src/ui/registry.ts). The folder is named after their content, so a new version has new URLs.
 * The service worker caches them with the rest of the build.
 */
function toolTexts(): Plugin {
  const dir = new URL('./src/tools/texts/', import.meta.url);
  const read = () =>
    readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => [f, readFileSync(new URL(f, dir), 'utf8')] as const);
  const hash = createHash('sha256').update(JSON.stringify(read())).digest('hex').slice(0, 10);
  const path = `assets/texts-${hash}/`;
  return {
    name: 'tool-texts',
    config: () => ({ define: { __TOOL_TEXTS__: JSON.stringify(BASE + path) } }),
    configureServer(server) {
      // In development, read them afresh: make-catalogue may have changed them since the server started.
      server.middlewares.use((req, res, next) => {
        const slug = req.url?.startsWith(BASE + path) ? /^([\w-]+)\.json$/.exec(req.url.slice((BASE + path).length))?.[1] : undefined;
        const text = slug && read().find(([f]) => f === `${slug}.json`)?.[1];
        if (!text) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(text);
      });
    },
    generateBundle() {
      for (const [f, text] of read()) this.emitFile({ type: 'asset', fileName: path + f, source: JSON.stringify(JSON.parse(text)) });
    },
  };
}

/**
 * Pre-render every route to static HTML (home, workflow builder, licences,
 * one page per tool, 404.html), so GitHub Pages serves a real page for every URL and
 * the app hydrates it; and the home page and tool pages again in each other
 * language, in its folder (/ja/json-formatter: docs/i18n-family.md §7). Also
 * writes robots.txt and, with SITE_URL, sitemap.xml.
 */
function prerenderPages(): Plugin {
  return {
    name: 'prerender-pages',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      const index = bundle['index.html'];
      if (!index || index.type !== 'asset') throw new Error('index.html missing from bundle');
      const shell = String(index.source);
      const { module } = await runnerImport<typeof import('./src/entry-prerender')>('./src/entry-prerender.tsx', { configFile: false, base: BASE, logLevel: 'error' });
      const pages = await module.prerender(SITE_URL);
      for (const page of pages) {
        const html = shell
          .replace(/<html lang="[^"]*">/, `<html lang="${page.lang}">`)
          // Replacement functions, not strings: in a replacement string "$$" means "$", and page text can hold $$ (PostgreSQL's quotes).
          .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(page.title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, (_, open: string, close: string) => `${open}${escapeHtml(page.description)}${close}`)
          .replace('</head>', () => `${page.head}\n  </head>`)
          .replace('<div id="root"></div>', () => `<div id="root" data-route="${escapeHtml(BASE + page.path.replace(/^\//, ''))}">${page.html}</div>`);
        if (page.file === 'index.html') index.source = html;
        else this.emitFile({ type: 'asset', fileName: page.file, source: html });
      }
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n${SITE_URL ? `Sitemap: ${SITE_URL}sitemap.xml\n` : ''}` });
      if (SITE_URL) {
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: module.sitemapXml(pages, SITE_URL) });
      } else {
        this.warn('SITE_URL is not set: no canonical links or sitemap.xml were generated.');
      }
    },
  };
}

/**
 * Emits a service worker that precaches every built file and every
 * pre-rendered English page (not their copies in other languages), so the whole app works offline after the first visit.
 * The cache name is derived from the file list, so each deploy gets a fresh
 * cache and old ones are dropped. Runs after prerenderPages, so it sees the pages.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      // Not the pages in other languages (docs/i18n-family.md §7.8): offline, the app renders those in their language.
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== '404.html' && f !== 'robots.txt' && f !== 'sitemap.xml' && !PAGE_LANGUAGES.includes(f.split('/')[0]!));
      // Pages are cached under the URL people visit: "json-formatter.html" is served at /json-formatter.
      const urls = files.map((f) => BASE + (f === 'index.html' ? '' : f.replace(/\.html$/, '')));
      // The icons in public/, so the installed app and its favicon work offline. The social image is only for link previews.
      const icons = ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'].map((f) => BASE + f);
      const precache = [...new Set([...urls, ...icons, BASE + 'manifest.webmanifest'])].sort();
      const version = createHash('sha256').update(precache.join('\n')).update(files.map((f) => {
        const item = bundle[f]!;
        return item.type === 'asset' ? String(item.source).length : item.code.length;
      }).join()).digest('hex').slice(0, 12);
      const source = readFileSync(new URL('./src/sw.template.js', import.meta.url), 'utf8')
        .replace('__CACHE_NAME__', `everyday-tools-${version}`)
        .replace('__CACHE_PREFIX__', 'everyday-tools-')
        .replace('__PRECACHE__', JSON.stringify(precache))
        .replace('__SHELL__', JSON.stringify(BASE));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [react(), stripToolTextsPlugin(), toolTexts(), contentSecurityPolicy(), thirdPartyNotices(), prerenderPages(), offlineServiceWorker()],
  // The isolated worker runs the tools, so it does not need their about and example either.
  worker: { format: 'es', plugins: () => [stripToolTextsPlugin()] },
  build: { target: 'es2022', sourcemap: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
