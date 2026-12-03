import { describe, expect, it } from 'vitest';
import LIST from './family-pages.json';

// family-pages.json lists the family pages Unsaid links or hands files to, for
// scripts/check-family-links.mjs (here and in the other three apps' CI).
describe('family-pages.json', () => {
  it('is a valid list for this app', () => {
    expect(LIST.self).toBe('unsaid');
    expect(LIST.page).toContain('{slug}');
    for (const [app, pages] of Object.entries(LIST.links)) {
      expect(['unsent', 'intact', 'plumb'], app).toContain(app);
      for (const page of pages) expect(page, app).toMatch(/^(|[a-z0-9]+(?:-[a-z0-9]+)*)$/);
    }
  });

  it('lists the home of every app the footer and the handoffs open ("Open in Unsent", "Open in Plumb")', () => {
    for (const app of ['unsent', 'intact', 'plumb'] as const) expect(LIST.links[app], app).toContain('');
  });
});
