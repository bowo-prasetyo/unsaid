import { BRAND_NAME, TAGLINE } from '../brand/brand';
import { CATEGORIES } from '../core/registry';
import { catalogue } from './registry';
import type { Route } from './router';

export const APP_NAME = BRAND_NAME;
export const APP_TAGLINE = TAGLINE;
const APP_DESCRIPTION = 'Free text, developer, data, unit, colour and security tools that work offline and never send what you type anywhere. Chain them into workflows.';

export interface PageMeta {
  title: string;
  description: string;
  /** App path of the canonical URL, or null for pages that should not be indexed. */
  canonicalPath: string | null;
}

export function pageMeta(route: Route): PageMeta {
  switch (route.page) {
    case 'home':
      return { title: `${APP_NAME}: ${APP_TAGLINE.toLowerCase()}`, description: APP_DESCRIPTION, canonicalPath: '/' };
    case 'workflow':
      return { title: `Workflow builder · ${APP_NAME}`, description: 'Chain tools into a workflow: paste JSON, convert it to a table, save it as CSV. Every step shows its result as you type.', canonicalPath: '/workflow' };
    case 'library':
      // Personal and empty until the browser fills it: not for search engines.
      return { title: `Your library · ${APP_NAME}`, description: 'Your favourite tools and saved workflows, stored in this browser only.', canonicalPath: null };
    case 'licences':
      return { title: `Licences · ${APP_NAME}`, description: `${APP_NAME} is free software under the Mozilla Public License 2.0. The open-source software it includes, with versions and licences.`, canonicalPath: '/licences' };
    case 'tool': {
      const tool = catalogue.bySlugName(route.slug);
      if (!tool) return { title: `Page not found · ${APP_NAME}`, description: APP_DESCRIPTION, canonicalPath: null };
      return { title: `${tool.title}: free and private · ${APP_NAME}`, description: tool.summary, canonicalPath: `/${tool.slug}` };
    }
    case 'not-found':
      return { title: `Page not found · ${APP_NAME}`, description: APP_DESCRIPTION, canonicalPath: null };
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

export const categoryTitle = (id: string) => CATEGORIES.find((c) => c.id === id)?.title ?? id;
