import { BRAND_NAME, TAGLINE } from '../brand/brand';
import { CATEGORIES } from '../core/registry';
import { tm } from '../i18n/i18n';
import { categoryTitle as catTitle, toolSummary, toolTitle } from '../i18n/toolText';
import { catalogue } from './registry';
import type { Route } from './router';

export const APP_NAME = BRAND_NAME;
export const APP_TAGLINE = TAGLINE;
// The pages' titles and descriptions are messages written here (tm), so pre-rendered pages, made
// in English, carry them without loading a catalogue; the open page's title follows the language.
const appDescription = () =>
  tm('meta.description', 'Free text, developer, data, unit, colour and security tools that work offline and never send what you type anywhere. Chain them into workflows.');
const notFound = () => ({ title: tm('meta.notFound', 'Page not found · {{app}}', { app: APP_NAME }), description: appDescription(), canonicalPath: null });

export interface PageMeta {
  title: string;
  description: string;
  /** App path of the canonical URL, or null for pages that should not be indexed. */
  canonicalPath: string | null;
}

export function pageMeta(route: Route): PageMeta {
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
  if (!meta.canonicalPath) tags.push('<meta name="robots" content="noindex" />');
  else if (siteUrl) {
    const url = siteUrl + meta.canonicalPath.replace(/^\//, '');
    tags.push(`<link rel="canonical" href="${escape(url)}" />`, `<meta property="og:url" content="${escape(url)}" />`);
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
        name: tool.title,
        description: tool.summary,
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
