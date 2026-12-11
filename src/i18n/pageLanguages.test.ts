// The pages for search engines in each language (docs/i18n-family.md §7): their addresses, how the
// app reads them, and what their <head> and the sitemap tell search engines.
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { headTags, pageMeta, sitemapXml } from '../ui/meta';
import { catalogue, loadRegistry } from '../ui/registry';
import { languageCopyPath, parseRoute } from '../ui/router';
import { INDEXED_LANGUAGES, PAGE_LANGUAGES, inLanguage, indexedLanguages, isIndexedLanguage, ogLocale, pageLanguage } from './pageLanguages';
import { applyLanguage, registerCatalogs } from './i18n';
import ja from '../locales/ja.json';
import jaTools from '../locales/tools/ja.json';

const site = 'https://example.org/unsaid/';
const B = '/unsaid/';
await loadRegistry();

describe('the languages', () => {
  it('are the translations there are, and only reviewed ones are indexed', () => {
    const translations = readdirSync(new URL('../locales/', import.meta.url))
      .filter((f) => f.endsWith('.json') && f !== 'en.json')
      .map((f) => f.replace(/\.json$/, ''))
      .sort();
    expect([...PAGE_LANGUAGES].sort()).toEqual(translations);
    for (const lang of INDEXED_LANGUAGES) expect(PAGE_LANGUAGES).toContain(lang);
  });

  it('no page has a language code for a name (§7.1)', () => {
    for (const t of catalogue.list()) expect(PAGE_LANGUAGES, t.slug).not.toContain(t.slug);
    for (const page of ['workflow', 'library', 'licences', 'licenses', 'assets']) expect(PAGE_LANGUAGES).not.toContain(page);
  });

  it('name their Open Graph locales', () => {
    expect(ogLocale('')).toBe('en_US');
    expect(ogLocale('ja')).toBe('ja_JP');
    expect(ogLocale('id')).toBe('id_ID');
  });
});

describe('addresses', () => {
  it('a folder after the base names the language; English has none', () => {
    expect(pageLanguage('/unsaid/ja/json-formatter', B)).toBe('ja');
    expect(pageLanguage('/unsaid/id/', B)).toBe('id');
    expect(pageLanguage('/unsaid/id', B)).toBe('id');
    expect(pageLanguage('/unsaid/json-formatter', B)).toBe('');
    expect(pageLanguage('/unsaid/fr/json-formatter', B)).toBe('');
    expect(pageLanguage('/ja/json-formatter', B)).toBe('');
    expect(pageLanguage('/ja/json-formatter', '/')).toBe('ja');
  });

  it('the home page and the tool pages have a copy in each language, with the same English slugs', () => {
    expect(parseRoute('/unsaid/ja/', B)).toEqual({ page: 'home' });
    expect(parseRoute('/unsaid/ja', B)).toEqual({ page: 'home' });
    expect(parseRoute('/unsaid/ja/index.html', B)).toEqual({ page: 'home' });
    expect(parseRoute('/unsaid/ja/json-formatter', B)).toEqual({ page: 'tool', slug: 'json-formatter' });
    expect(parseRoute('/unsaid/id/json-formatter.html', B)).toEqual({ page: 'tool', slug: 'json-formatter' });
  });

  it('the other pages have one address in every language (§7.6)', () => {
    expect(parseRoute('/unsaid/ja/library', B)).toEqual({ page: 'not-found' });
    expect(parseRoute('/unsaid/ja/workflow', B)).toEqual({ page: 'not-found' });
    expect(parseRoute('/unsaid/ja/licences', B)).toEqual({ page: 'not-found' });
    expect(parseRoute('/unsaid/ja/ja/json-formatter', B)).toEqual({ page: 'not-found' });
    expect(parseRoute('/unsaid/ja/id/', B)).toEqual({ page: 'not-found' });
  });

  it('a page in another language is its copy there, where it has one', () => {
    expect(languageCopyPath('/unsaid/json-formatter', 'ja', B)).toBe('/unsaid/ja/json-formatter');
    expect(languageCopyPath('/unsaid/ja/json-formatter', 'en', B)).toBe('/unsaid/json-formatter');
    expect(languageCopyPath('/unsaid/ja/json-formatter', 'id', B)).toBe('/unsaid/id/json-formatter');
    expect(languageCopyPath('/unsaid/ja/', 'en', B)).toBe('/unsaid/');
    expect(languageCopyPath('/unsaid/', 'id', B)).toBe('/unsaid/id/');
    // The pseudo-language has no copies: the English page, which then turns to it.
    expect(languageCopyPath('/unsaid/ja/json-formatter', 'en-XA', B)).toBe('/unsaid/json-formatter');
    expect(languageCopyPath('/unsaid/library', 'ja', B)).toBeNull();
    expect(languageCopyPath('/unsaid/workflow', 'ja', B)).toBeNull();
    expect(inLanguage('/', 'ja')).toBe('/ja/');
    expect(inLanguage('/json-formatter', 'en')).toBe('/json-formatter');
  });
});

describe('the folder decides the language (§2.1, §7.5)', () => {
  registerCatalogs({ ja: async () => ({ ...jaTools, ...ja }) });

  it('before the family’s choice and the browser, after ?lang=', async () => {
    expect(await applyLanguage('', ['en-GB'], '', '/ja/json-formatter')).toBe('ja');
    expect(await applyLanguage('en', ['en-GB'], '', '/ja/json-formatter')).toBe('ja');
    expect(await applyLanguage('ja', ['en-GB'], '', '/json-formatter')).toBe('ja');
    expect(await applyLanguage('', ['en-GB'], '', '/json-formatter')).toBe('en');
    expect(await applyLanguage('', ['en-GB'], '?lang=en-XA', '/ja/json-formatter')).toBe('en-XA');
    await applyLanguage('en', [], '', '');
  });
});

describe('what search engines are told', () => {
  const reviewed = ['ja'];

  it('a copy in a language not yet reviewed is not indexed, and then English names no copies', () => {
    const copy = pageMeta(parseRoute('/ja/json-formatter', '/'), 'ja', []);
    expect(copy.canonicalPath).toBeNull();
    const tags = headTags(copy, site, parseRoute('/ja/json-formatter', '/'));
    expect(tags).toContain('<meta name="robots" content="noindex" />');
    expect(tags).not.toContain('hreflang');
    expect(tags).toContain('<meta property="og:locale" content="ja_JP" />');
    const english = headTags(pageMeta(parseRoute('/json-formatter', '/'), '', []), site);
    expect(english).toContain('<link rel="canonical" href="https://example.org/unsaid/json-formatter" />');
    expect(english).not.toContain('hreflang');
    expect(english).not.toContain('og:locale:alternate');
  });

  it('once reviewed, every copy names itself canonical and all the copies, English as the default (§7.4)', () => {
    expect(indexedLanguages(reviewed)).toEqual(['en', 'ja']);
    expect(isIndexedLanguage('id', reviewed)).toBe(false);
    const route = parseRoute('/ja/json-formatter', '/');
    const meta = pageMeta(route, 'ja', reviewed);
    expect(meta.canonicalPath).toBe('/ja/json-formatter');
    const tags = headTags(meta, site, route);
    expect(tags).toContain('<link rel="canonical" href="https://example.org/unsaid/ja/json-formatter" />');
    expect(tags).toContain('<link rel="alternate" hreflang="en" href="https://example.org/unsaid/json-formatter" />');
    expect(tags).toContain('<link rel="alternate" hreflang="ja" href="https://example.org/unsaid/ja/json-formatter" />');
    expect(tags).toContain('<link rel="alternate" hreflang="x-default" href="https://example.org/unsaid/json-formatter" />');
    expect(tags).not.toContain('hreflang="id"');
    expect(tags).toContain('<meta property="og:locale:alternate" content="en_US" />');
    // The structured data's address is the copy's.
    expect(tags).toContain('"url":"https://example.org/unsaid/ja/json-formatter"');

    const english = headTags(pageMeta(parseRoute('/json-formatter', '/'), '', reviewed), site);
    expect(english).toContain('<link rel="alternate" hreflang="ja" href="https://example.org/unsaid/ja/json-formatter" />');
    expect(english).toContain('<meta property="og:locale:alternate" content="ja_JP" />');

    const home = pageMeta(parseRoute('/ja/', '/'), 'ja', reviewed);
    expect(home.canonicalPath).toBe('/ja/');
    expect(home.alternates).toEqual([
      { lang: 'en', path: '/' },
      { lang: 'ja', path: '/ja/' },
    ]);
  });

  it('pages without copies name none', () => {
    expect(pageMeta(parseRoute('/workflow', '/'), '', reviewed).alternates).toEqual([]);
    expect(pageMeta(parseRoute('/library', '/'), '', reviewed).canonicalPath).toBeNull();
    expect(pageMeta(parseRoute('/no-such-tool', '/'), '', reviewed).canonicalPath).toBeNull();
  });

  it('the sitemap lists indexed pages, with their copies as alternates', () => {
    const page = (path: string, lang: string, indexed: string[]) => ({ path, meta: pageMeta(parseRoute(path, '/'), lang, indexed) });
    const none = sitemapXml([page('/json-formatter', '', []), page('/ja/json-formatter', 'ja', []), page('/library', '', [])], site);
    expect(none).toContain('<url><loc>https://example.org/unsaid/json-formatter</loc></url>');
    expect(none).not.toContain('/ja/');
    expect(none).not.toContain('library');
    expect(none).not.toContain('xhtml');

    const xml = sitemapXml([page('/json-formatter', '', reviewed), page('/ja/json-formatter', 'ja', reviewed), page('/id/json-formatter', 'id', reviewed)], site);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml).toContain('<loc>https://example.org/unsaid/ja/json-formatter</loc>');
    expect(xml).not.toContain('/id/');
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(2);
  });
});
