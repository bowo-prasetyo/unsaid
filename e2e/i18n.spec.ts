// The interface's languages (docs/i18n-family.md): the family's rules for choosing one, and the
// pseudo-language check. In the pseudo-language "en-XA" every message comes out accented, a third
// longer and in ⟦brackets⟧ (src/i18n/i18n.ts), so visible text outside brackets was never made
// translatable. Every screen is checked: the frame, the home page, tool and workflow pages with
// their results and errors (also from a tool run in a worker), the library, the licences and the
// command palette. What a tool outputs as data (text, JSON, tables) is the same in every language
// and isn't checked, nor are names marked translate="no".
import { expect, test, type Page } from '@playwright/test';

const FAMILY_LANGUAGE = 'family.language';
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), FAMILY_LANGUAGE);

// Words that are rightly the same in every language: the family's names (and Instruments', the page
// of all the apps), keys and the licence.
const NAMES = ['Unsaid', 'Unsent', 'Intact', 'Plumb', 'Instruments', 'Ctrl', 'MPL', 'JSON'];

/** Text and labels inside `root` with letters outside ⟦…⟧, apart from the names above. */
async function untranslated(page: Page, root: string): Promise<string[]> {
  return page.evaluate(
    ([names, root]) => {
      const allowed = new Set(names);
      const bad = (text: string) => (text.replace(/⟦[^⟧]*⟧/g, ' ').match(/[A-Za-z]{2,}/g) ?? []).some((w) => !allowed.has(w));
      const out: string[] = [];
      for (const scope of document.querySelectorAll(root)) {
        const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          // translate="no" marks data and names; the nearest translate attribute decides.
          if (!el || el.closest('script, style, svg, textarea, .language-menu option') || el.closest('[translate]')?.getAttribute('translate') === 'no' || el.getClientRects().length === 0) continue;
          if (bad(n.textContent ?? '')) out.push((n.textContent ?? '').trim());
        }
        for (const el of scope.querySelectorAll('[title], [aria-label], [placeholder]')) {
          for (const attr of ['title', 'aria-label', 'placeholder']) {
            const v = el.getAttribute(attr);
            if (v && bad(v)) out.push(`${attr}: ${v}`);
          }
        }
      }
      return [...new Set(out)];
    },
    [NAMES, root] as const,
  );
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

test('the header, the footer and the skip link are all translatable; a pre-rendered page turns to the language without errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./json-formatter?lang=en-XA');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
  await expect(page.getByRole('navigation').getByRole('link').first()).toHaveText(/^⟦/);
  expect(await untranslated(page, '.site-header, .site-footer, a.skip')).toEqual([]);
  expect(errors).toEqual([]);
});

test('the page-not-found page is all translatable', async ({ page }) => {
  await page.goto('./no-such-tool?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  expect(await untranslated(page, 'main')).toEqual([]);
});

test('the home page is all translatable, tools and categories included', async ({ page }) => {
  await page.goto('./?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  expect(await untranslated(page, 'main')).toEqual([]);
});

test('a tool page is all translatable: its settings, its result and its errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./json-formatter?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  await page.locator('.tool .actions button').first().click(); // Try an example
  await expect(page.locator('.output-text')).toBeVisible();
  expect(await untranslated(page, 'main')).toEqual([]);
  await page.locator('textarea.input').fill('{"a": ');
  await expect(page.locator('p.error')).toHaveText(/^⟦/);
  expect(await untranslated(page, 'main')).toEqual([]);
  expect(errors).toEqual([]);
});

test('a result made of labelled values, and a tool run in a worker, speak the language too', async ({ page }) => {
  await page.goto('./contrast-checker?lang=en-XA');
  await expect(page.locator('dl.summary dt').first()).toHaveText(/^⟦/);
  await expect(page.locator('dl.summary .note').first()).toHaveText(/^⟦/);
  expect(await untranslated(page, 'main')).toEqual([]);
  // The regular expression tester runs in a worker: its errors come back in the language.
  await page.goto('./regex-tester?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  await page.locator('.params input[type="text"]').first().fill('(');
  await page.locator('textarea.input').fill('abc');
  await expect(page.locator('p.error')).toHaveText(/^⟦/);
});

test('a workflow page and the workflow builder are all translatable', async ({ page }) => {
  await page.goto('./csv-to-json?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  await page.locator('.tool .actions button').first().click();
  await expect(page.locator('.output-text')).toBeVisible();
  expect(await untranslated(page, 'main')).toEqual([]);
  await page.goto('./workflow?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  await page.locator('.workflow > .actions button').first().click(); // the first example
  await expect(page.locator('.step-result').first()).toBeVisible();
  expect(await untranslated(page, 'main')).toEqual([]);
});

test('the library, the licences and the command palette are all translatable', async ({ page }) => {
  await page.goto('./library?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  expect(await untranslated(page, 'main')).toEqual([]);
  await page.goto('./licences?lang=en-XA');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^⟦/);
  expect(await untranslated(page, 'main')).toEqual([]);
  await page.locator('.search-button').click();
  await expect(page.locator('dialog.palette')).toBeVisible();
  await page.locator('dialog.palette input').fill('json');
  await expect(page.locator('dialog.palette li').first()).toHaveText(/^⟦/);
  expect(await untranslated(page, 'dialog.palette')).toEqual([]);
});

test('?lang= in the address is for that page only, and never saved', async ({ page }) => {
  await page.goto('./?lang=en-XA');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
  expect(await stored(page)).toBeNull();
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('link', { name: 'Tools', exact: true })).toBeVisible();
});

test('the language another family app chose applies here; a language Unsaid has no translation for shows English', async ({ page }) => {
  await page.addInitScript((key) => localStorage.getItem(key) ?? localStorage.setItem(key, 'ja'), FAMILY_LANGUAGE);
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'ツール', exact: true })).toBeVisible();
  expect(await stored(page)).toBe('ja');
  // A language no family app translates yet (here French) falls back to English, and the choice is kept.
  await page.evaluate((key) => localStorage.setItem(key, 'fr'), FAMILY_LANGUAGE);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('link', { name: 'Tools', exact: true })).toBeVisible();
  expect(await stored(page)).toBe('fr');
});

test('a choice made in another tab, by any family app, applies at once', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  const other = await context.newPage();
  await other.goto('./licences');
  await other.evaluate((key) => localStorage.setItem(key, 'en-XA'), FAMILY_LANGUAGE);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
  await expect(page.getByRole('navigation').getByRole('link').first()).toHaveText(/^⟦/);
});

test('the language menu chooses for the family', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  const menu = page.locator('.language-menu select');
  await expect(menu).toHaveValue('');
  await expect(menu.locator('option')).toHaveText([/English/, 'English', 'Bahasa Indonesia', '日本語']);
  await menu.selectOption('id');
  await expect(page.locator('html')).toHaveAttribute('lang', 'id');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Pustaka' })).toBeVisible();
  expect(await stored(page)).toBe('id');
  await menu.selectOption('');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(await stored(page)).toBe('');
  // The pseudo-language is offered only once something has chosen it.
  await page.evaluate((key) => localStorage.setItem(key, 'en-XA'), FAMILY_LANGUAGE);
  await page.reload();
  await expect(menu).toHaveValue('en-XA');
  await expect(menu.locator('option').first()).toHaveText(/^⟦/);
  await expect(menu.locator('option').last()).toHaveText('Pseudo (testing)');
});
