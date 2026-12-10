/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, runnerImport, type Plugin } from 'vite';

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
 * Pre-render every route to static HTML (home, workflow builder, licences,
 * one page per tool, 404.html), so GitHub Pages serves a real page for every URL and
 * the app hydrates it. Also writes robots.txt and, with SITE_URL, sitemap.xml.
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
      const pages = module.prerender(SITE_URL);
      for (const page of pages) {
        const html = shell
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
        const urls = pages
          .filter((p) => p.indexable)
          .map((p) => `  <url><loc>${escapeHtml(SITE_URL + p.path.replace(/^\//, ''))}</loc></url>`)
          .join('\n');
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` });
      } else {
        this.warn('SITE_URL is not set: no canonical links or sitemap.xml were generated.');
      }
    },
  };
}

/**
 * Emits a service worker that precaches every built file and every
 * pre-rendered page, so the whole app works offline after the first visit.
 * The cache name is derived from the file list, so each deploy gets a fresh
 * cache and old ones are dropped. Runs after prerenderPages, so it sees the pages.
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'offline-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== '404.html' && f !== 'robots.txt' && f !== 'sitemap.xml');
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
  plugins: [react(), contentSecurityPolicy(), thirdPartyNotices(), prerenderPages(), offlineServiceWorker()],
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
