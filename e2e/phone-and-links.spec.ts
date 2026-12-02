import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('html[data-ready="true"]').waitFor();
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('"See the result" appears while the result is below the screen, and takes you there', async ({ page }) => {
    await open(page, 'json-formatter');
    const jump = page.getByRole('button', { name: 'See the result' });
    // Nothing to see yet: no button.
    await expect(page.getByText('The result appears here as you type.')).toBeAttached();
    await expect(jump).toHaveCount(0);

    await page.getByRole('button', { name: 'Try an example' }).click();
    await expect(jump).toBeVisible();
    await jump.click();
    const heading = page.getByRole('heading', { level: 2, name: 'Result' });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(jump).toHaveCount(0);

    // Back up at the input, an error is offered the same way.
    await page.getByRole('textbox', { name: 'Input', exact: true }).fill('{"a":');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('button', { name: 'See the error' })).toBeVisible();
  });

  test('a recipe page offers it too', async ({ page }) => {
    await open(page, 'csv-to-json');
    await page.getByRole('button', { name: 'Try an example' }).click();
    await page.getByRole('button', { name: 'See the result' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Result' })).toBeFocused();
  });

  test('the home page jumps to a category', async ({ page }) => {
    await open(page, './');
    const nav = page.getByRole('navigation', { name: 'Categories' });
    await expect(nav.getByRole('link')).toHaveCount(9);
    await nav.getByRole('link', { name: 'Units' }).click();
    await expect(page).toHaveURL(/#cat-units$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Units' })).toBeInViewport();
    // While searching, results replace the categories, and so does the list of them.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByLabel('Find a tool').fill('json');
    await expect(nav).toHaveCount(0);
  });

  test('meets WCAG 2.2 AA with the button and the shortcuts showing', async ({ page }) => {
    await open(page, './');
    await expectAccessible(page);
    await open(page, 'yaml-to-json');
    await page.getByRole('button', { name: 'Try an example' }).click();
    await expect(page.getByRole('button', { name: 'See the result' })).toBeVisible();
    await expectAccessible(page);
  });
});

test('side by side, the result is in view and there is no button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, 'json-formatter');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('JSON formatter result')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: /See the/ })).toHaveCount(0);
});

test('tools and recipes that Unsent does for files link to its page', async ({ page }) => {
  for (const [path, href, name] of [
    ['yaml-to-json', 'https://bowo-prasetyo.github.io/unsent/tools/yaml-to-json', 'Unsent’s YAML to JSON converter'],
    ['csv-to-json', 'https://bowo-prasetyo.github.io/unsent/tools/csv-to-json', 'Unsent’s CSV to JSON converter'],
    ['hash-generator', 'https://bowo-prasetyo.github.io/unsent/tools/checksum-calculator', 'Unsent’s file checksum calculator'],
  ] as const) {
    await open(page, path);
    const note = page.getByRole('complementary', { name: 'For files' });
    await expect(note.getByRole('link', { name })).toHaveAttribute('href', href);
  }
  await open(page, 'word-counter');
  await expect(page.getByRole('complementary', { name: 'For files' })).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the link to Unsent meets WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, 'hash-generator');
    await expect(page.getByRole('complementary', { name: 'For files' })).toBeVisible();
    await expectAccessible(page);
  });
}
