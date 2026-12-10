/**
 * Build-time renderer. vite.config.ts loads this through Vite's module runner
 * and writes one static HTML file per route, so every tool page ships its
 * real content to search engines and to the first paint, and GitHub Pages
 * (which has no single-page-app fallback) serves a real page for every URL.
 */
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './ui/App';
import { headTags, pageMeta } from './ui/meta';
import { preloadAllPages } from './ui/pages';
import { catalogue, loadAllToolTexts, loadedTool, loadRegistry, setToolTextSource } from './ui/registry';
import { parseRoute, withBase } from './ui/router';

export interface PrerenderedPage {
  path: string;
  file: string;
  html: string;
  title: string;
  description: string;
  head: string;
  indexable: boolean;
}

export function routes(): { path: string; file: string }[] {
  return [
    { path: '/', file: 'index.html' },
    { path: '/workflow', file: 'workflow.html' },
    { path: '/licences', file: 'licences.html' },
    { path: '/library', file: 'library.html' },
    // "x.html", not "x/index.html": GitHub Pages serves /x from x.html directly, while a folder would redirect /x to /x/.
    ...catalogue.list().map((t) => ({ path: `/${t.slug}`, file: `${t.slug}.html` })),
    { path: '/404', file: '404.html' },
  ];
}

// Load the on-demand pages now: Vite's module runner closes once this module is imported.
// This runs without the page build's config, so the definitions still have each tool's about and example (vite.config.ts).
setToolTextSource(async (id) => {
  const { about, example } = loadedTool(id)!;
  return { ...(about ? { about } : {}), ...(example ? { example } : {}) };
});
await Promise.all([preloadAllPages(), loadRegistry()]);
await loadAllToolTexts();

export function prerender(siteUrl: string): PrerenderedPage[] {
  return routes().map(({ path, file }) => {
    const urlPath = withBase(path);
    const route = parseRoute(urlPath);
    const meta = pageMeta(route);
    const html = renderToString(
      <StrictMode>
        <App path={urlPath} />
      </StrictMode>,
    );
    return { path, file, html, title: meta.title, description: meta.description, head: headTags(meta, siteUrl, route), indexable: meta.canonicalPath === path };
  });
}
