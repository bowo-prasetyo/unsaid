import { BRAND_NAME, TAGLINE } from '../brand/brand';
import { CATEGORIES } from '../core/registry';
import { tm } from '../i18n/i18n';
import { categoryTitle as catTitle, toolSummary, toolTitle } from '../i18n/toolText';
import { catalogue } from './registry';
import { hasLanguageCopies, type Route } from './router';
import { INDEXED_LANGUAGES, inLanguage, indexedLanguages, isIndexedLanguage, ogLocale } from '../i18n/pageLanguages';

export const APP_NAME = BRAND_NAME;
export const APP_TAGLINE = TAGLINE;
// The pages' titles and descriptions are messages written here (tm): pre-rendered pages carry them
// in the language they are made in (English, or a language folder's: docs/i18n-family.md §7), and
// the open page's title follows the language.
const appDescription = () =>
  tm('meta.description', 'Free text, developer, data, unit, colour and security tools that work offline and never send what you type anywhere. Chain them into workflows.');
const notFound = () => ({ title: tm('meta.notFound', 'Page not found · {{app}}', { app: APP_NAME }), description: appDescription(), canonicalPath: null });

export interface PageMeta {
  title: string;
  description: string;
  /** App path of the canonical URL ("/json-formatter", "/ja/json-formatter"), or null for pages that should not be indexed. */
  canonicalPath: string | null;
  /** The page's language folder ('' for English). */
  lang: string;
  /** The page's copies put before search engines, English first, for hreflang links (docs/i18n-family.md §7.4); none when it has no others. */
  alternates: { lang: string; path: string }[];
}

/**
 * Title, description and canonical URL of a page in a language folder ('' for English), in the
 * language in use. A copy in a language not yet reviewed is not indexed (`indexed`, pageLanguages.ts).
 */
export function pageMeta(route: Route, lang = '', indexed: readonly string[] = INDEXED_LANGUAGES): PageMeta {
  const meta = metaFor(route);
  if (!isIndexedLanguage(lang, indexed)) return { ...meta, lang, canonicalPath: null, alternates: [] };
  const english = meta.canonicalPath;
  const languages = indexedLanguages(indexed);
  const alternates = english && hasLanguageCopies(route) && languages.length > 1 ? languages.map((l) => ({ lang: l, path: inLanguage(english, l) })) : [];
  return { ...meta, lang, canonicalPath: english && inLanguage(english, lang), alternates };
}

function metaFor(route: Route): Omit<PageMeta, 'lang' | 'alternates'> {
  switch (route.page) {
    case 'home':
      return { title: `${APP_NAME}: ${tm('meta.tagline', 'Everyday tools for what you type').toLowerCase()}`, description: appDescription(), canonicalPath: '/' };
    case 'workflow':
      return {
        title: tm('meta.workflowTitle', 'Workflow builder · {{app}}', { app: APP_NAME }),
        description: tm('meta.workflowDescription', 'Chain tools into a workflow: paste JSON, convert it to a table, save it as CSV. Every step shows its result as you type.'),
        canonicalPath: '/workflow',
      };
    case 'library':
      // Personal and empty until the browser fills it: not for search engines.
      return {
        title: tm('meta.libraryTitle', 'Your library · {{app}}', { app: APP_NAME }),
        description: tm('meta.libraryDescription', 'Your favourite tools and saved workflows, stored in this browser only.'),
        canonicalPath: null,
      };
    case 'licences':
      return {
        title: tm('meta.licencesTitle', 'Licences · {{app}}', { app: APP_NAME }),
        description: tm('meta.licencesDescription', '{{app}} is free software under the Mozilla Public License 2.0. The open-source software it includes, with versions and licences.', { app: APP_NAME }),
        canonicalPath: '/licences',
      };
    case 'tool': {
      const tool = catalogue.bySlugName(route.slug);
      if (!tool) return notFound();
      return { title: tm('meta.toolTitle', '{{tool}}: free and private · {{app}}', { tool: toolTitle(tool), app: APP_NAME }), description: toolSummary(tool), canonicalPath: `/${tool.slug}` };
    }
    case 'not-found':
      return notFound();
  }
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Extra <head> tags for a pre-rendered page. `siteUrl` is the absolute site root ending in "/", or "" when unknown. */
export function headTags(meta: PageMeta, siteUrl: string, route?: Route): string {
  const tags = [`<meta property="og:title" content="${escape(meta.title)}" />`, `<meta property="og:description" content="${escape(meta.description)}" />`, `<meta property="og:type" content="website" />`];
  tags.push(`<meta property="og:locale" content="${ogLocale(meta.lang)}" />`);
  if (!meta.canonicalPath) tags.push('<meta name="robots" content="noindex" />');
  else if (siteUrl) {
    const absolute = (path: string) => siteUrl + path.replace(/^\//, '');
    const url = absolute(meta.canonicalPath);
    tags.push(`<link rel="canonical" href="${escape(url)}" />`, `<meta property="og:url" content="${escape(url)}" />`);
    // Every copy names all of them, and English as the default (docs/i18n-family.md §7.4).
    for (const a of meta.alternates) tags.push(`<link rel="alternate" hreflang="${a.lang}" href="${escape(absolute(a.path))}" />`);
    if (meta.alternates.length) tags.push(`<link rel="alternate" hreflang="x-default" href="${escape(absolute(meta.alternates[0]!.path))}" />`);
    for (const a of meta.alternates) if (a.lang !== (meta.lang || 'en')) tags.push(`<meta property="og:locale:alternate" content="${ogLocale(a.lang)}" />`);
    // The social image drawn by scripts/make-brand-assets.ts. Link previews need an absolute URL.
    tags.push(
      `<meta property="og:image" content="${escape(siteUrl)}og-image.png" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      `<meta property="og:image:alt" content="${escape(`${APP_NAME}: every quick task. Nothing said.`)}" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
    );
    const tool = route?.page === 'tool' ? catalogue.bySlugName(route.slug) : undefined;
    if (tool) {
      // Structured data for search engines. A data block, not a script: the CSP does not need to allow it.
      const data = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: toolTitle(tool),
        description: toolSummary(tool),
        url,
        applicationCategory: tool.category === 'developer' ? 'DeveloperApplication' : 'UtilitiesApplication',
        operatingSystem: 'Any (runs in the browser)',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      };
      tags.push(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
    }
  }
  return tags.map((t) => `    ${t}`).join('\n');
}

/** A category's name in the reader's language, from its id. */
export function categoryTitle(id: string): string {
  const c = CATEGORIES.find((c) => c.id === id);
  return c ? catTitle(c) : id;
}

/**
 * sitemap.xml: every indexable page, with its copies in the other languages as alternates
 * (docs/i18n-family.md §7.4). `pages` are app paths with their meta.
 */
export function sitemapXml(pages: { path: string; meta: PageMeta }[], siteUrl: string): string {
  const absolute = (path: string) => escape(siteUrl + path.replace(/^\//, ''));
  const urls = pages
    .filter((p) => p.meta.canonicalPath === p.path)
    .map(({ path, meta }) => {
      if (!meta.alternates.length) return `  <url><loc>${absolute(path)}</loc></url>`;
      const links = [...meta.alternates.map((a) => [a.lang, a.path]), ['x-default', meta.alternates[0]!.path]].map(
        ([hreflang, href]) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${absolute(href!)}" />`,
      );
      return `  <url>\n    <loc>${absolute(path)}</loc>\n${links.join('\n')}\n  </url>`;
    });
  const xhtml = pages.some((p) => p.meta.alternates.length) ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${xhtml}>\n${urls.join('\n')}\n</urlset>\n`;
}
