import { describe, expect, it } from 'vitest';
import { catalogue, loadKeywords } from './registry';

describe('search keywords', () => {
  it('are not in the page bundle’s catalogue, and search finds tools by them once loaded', async () => {
    // "jsonpath" is only a keyword of JSON query: not in its title, summary or slug.
    expect(catalogue.get('data.json-query')!.keywords).toBeUndefined();
    expect(catalogue.search('jsonpath')).toEqual([]);
    await loadKeywords();
    expect(catalogue.search('jsonpath').map((e) => e.id)).toEqual(['data.json-query']);
    // Loading again changes nothing.
    await loadKeywords();
    expect(catalogue.get('data.json-query')!.keywords).toContain('jsonpath');
  });
});
