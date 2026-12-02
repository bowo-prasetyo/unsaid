import { describe, expect, it } from 'vitest';
import catalogue from '../tools/catalogue.json';
import { UNSENT_PAGES, UNSENT_URL, unsentPage } from './sister';
import SISTER from './sister-links.json';

describe('links to Unsent', () => {
  it('come from pages that exist here, and go to Unsent landing pages', () => {
    const slugs = new Set((catalogue as { slug: string }[]).map((e) => e.slug));
    for (const [slug, page] of Object.entries(UNSENT_PAGES)) {
      expect(slugs.has(slug), slug).toBe(true);
      expect(page.slug, slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(page.title.length, slug).toBeGreaterThan(0);
    }
    expect(unsentPage('json-to-csv')).toBe(`${UNSENT_URL}tools/json-to-csv`);
  });

  it('are described well enough for scripts/check-sister-links.mjs to check them in both apps', () => {
    expect(SISTER.sister).toBe('Unsent');
    expect(SISTER.repo).toBe('bowo-prasetyo/unsent');
    expect(SISTER.list).toMatch(/\.json$/);
    expect(SISTER.site).toMatch(/^https:\/\/.+\/$/);
    expect(SISTER.page).toContain('{slug}');
    for (const [slug, page] of Object.entries(UNSENT_PAGES)) {
      expect(Object.keys(page).every((k) => ['slug', 'title', 'does'].includes(k)), slug).toBe(true);
    }
  });

  it('leave no plain-text mention of Unsent in the tools’ own copy', async () => {
    const { TOOLS } = await import('../tools');
    for (const tool of TOOLS) expect(tool.about ?? '', tool.id).not.toMatch(/Unsent/);
  });
});
