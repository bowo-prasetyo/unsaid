// The home page and the tool pages in each language, for search engines (docs/i18n-family.md §7):
// each is served pre-rendered in its language from its folder (/unsaid/ja/json-formatter), the
// folder decides the page's language, its links stay in it, and the language menu goes to the
// page's copy in the language chosen. Reviewed languages' copies (INDEXED_LANGUAGES in
// src/i18n/pageLanguages.ts: Indonesian and Japanese) are put before search engines.
import { expect, test, type Page } from '@playwright/test';

const FAMILY_LANGUAGE = 'family.language';
const SITE = 'http://localhost:4173/unsaid/';
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), FAMILY_LANGUAGE);
const ready = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-ready', 'true');

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('a copy is served pre-rendered in its language and names every copy', async ({ request }) => {
  const response = await request.get('ja/json-formatter');
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain('<html lang="ja">');
  expect(html).toContain('<title>JSON 整形：無料でプライベート · Unsaid</title>');
  expect(html).toMatch(/<h1[^>]*>JSON 整形<\/h1>/);
  expect(html).toContain('<meta property="og:locale" content="ja_JP" />');
  expect(html).toContain('"name":"JSON 整形"');
  expect(html).not.toContain('noindex');
  expect(html).toContain(`<link rel="canonical" href="${SITE}ja/json-formatter" />`);
  expect(html).toContain(`<link rel="alternate" hreflang="en" href="${SITE}json-formatter" />`);
  expect(html).toContain(`<link rel="alternate" hreflang="id" href="${SITE}id/json-formatter" />`);
  expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${SITE}json-formatter" />`);
  expect(html).toContain('<meta property="og:locale:alternate" content="en_US" />');
  // Its links stay in its folder.
  expect(html).toContain('href="/unsaid/ja/"');

  const home = await (await request.get('id/')).text();
  expect(home).toContain('<html lang="id">');
  expect(home).toContain('data-route="/unsaid/id/"');
  expect(home).toContain('href="/unsaid/id/json-formatter"');

  const english = await (await request.get('json-formatter')).text();
  expect(english).toContain('<html lang="en">');
  expect(english).toContain(`<link rel="alternate" hreflang="ja" href="${SITE}ja/json-formatter" />`);
  // Pages without copies name none.
  expect(await (await request.get('workflow')).text()).not.toContain('hreflang');

  const sitemap = await (await request.get('sitemap.xml')).text();
  expect(sitemap).toContain(`<loc>${SITE}json-formatter</loc>`);
  expect(sitemap).toContain(`<loc>${SITE}ja/json-formatter</loc>`);
  expect(sitemap).toContain(`<loc>${SITE}id/</loc>`);
  expect(sitemap).toContain(`<xhtml:link rel="alternate" hreflang="id" href="${SITE}id/json-formatter" />`);
  expect(sitemap).not.toContain('/ja/workflow');
});

test('the folder decides: a Japanese page stays Japanese whatever the family chose, and hydrates without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript((key) => localStorage.getItem(key) ?? localStorage.setItem(key, 'id'), FAMILY_LANGUAGE);
  await page.goto('ja/json-formatter');
  await ready(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON 整形');
  await expect(page.locator('.language-menu select')).toHaveValue('ja');
  // The family's choice is left as it was.
  expect(await stored(page)).toBe('id');
  // The home link keeps the folder, and its language.
  await page.locator('.site-header .brand').click();
  await expect(page).toHaveURL(/\/unsaid\/ja\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  // The pages without copies have one address: there, the family's choice decides.
  await page.locator('.site-header nav a').nth(2).click();
  await expect(page).toHaveURL(/\/unsaid\/library$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  expect(errors).toEqual([]);
});

test('the language menu goes to the page’s copy in that language, and what was typed stays', async ({ page }) => {
  await page.goto('json-formatter');
  await ready(page);
  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  await input.fill('{"a":1}');
  const menu = page.locator('.language-menu select');
  await menu.selectOption('ja');
  await expect(page).toHaveURL(/\/unsaid\/ja\/json-formatter$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON 整形');
  await expect(page.locator('textarea').first()).toHaveValue('{"a":1}');
  expect(await stored(page)).toBe('ja');
  await menu.selectOption('en');
  await expect(page).toHaveURL(/\/unsaid\/json-formatter$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON formatter');
  await expect(input).toHaveValue('{"a":1}');
  expect(await stored(page)).toBe('en');
});

test('pages without copies have none in a folder; offline, a copy opens in its language', async ({ page, context }) => {
  expect((await page.goto('ja/library'))?.status()).toBe(404);
  expect((await page.goto('ja/workflow'))?.status()).toBe(404);

  await page.goto('ja/');
  await ready(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  // The copies are not kept offline (§7.8): the cached home page stands in, rendered in the copy's language.
  await page.goto('ja/json-formatter');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('JSON 整形');
  await context.setOffline(false);
});
