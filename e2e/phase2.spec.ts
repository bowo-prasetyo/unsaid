import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Go to a page and wait until the app has hydrated, so its handlers are attached. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('html[data-ready="true"]').waitFor();
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('favourites and recently used tools appear on the home page and survive a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'calculator');
  await page.getByRole('button', { name: 'Add to favourites' }).click();
  await expect(page.getByRole('button', { name: 'Favourite', pressed: true })).toBeVisible();
  await open(page, 'hash-generator');
  await page.waitForTimeout(200); // the visit is recorded after the page becomes interactive
  await open(page, './');
  await expect(page.getByRole('region', { name: 'Your favourites' }).getByRole('link', { name: /Calculator/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Recently used' }).getByRole('link', { name: /Hash generator/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Your favourites' }).getByRole('link', { name: /Calculator/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('workflows are saved to the library, reopened, updated and exported', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'CSV → JSON' }).click();
  await page.getByLabel('Name').fill('Contacts to JSON');
  await page.getByRole('button', { name: 'Save to library' }).click();
  await expect(page.getByText('Saved “Contacts to JSON” in your library')).toBeVisible();

  await page.getByRole('link', { name: 'Library', exact: true }).click();
  await expect(page).toHaveURL(/\/unsaid\/library$/);
  const saved = page.getByRole('link', { name: 'Contacts to JSON' });
  await expect(saved).toBeVisible();
  await expect(page.getByText('CSV viewer → Table to JSON')).toBeVisible();

  await saved.click();
  await expect(page.getByLabel('Tool for step 2')).toHaveValue('data.table-to-json');
  await page.getByLabel('Detect numbers, true/false and empty cells').uncheck();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved “Contacts to JSON” in your library')).toBeVisible();
  await open(page, 'library');
  await expect(page.getByRole('link', { name: 'Contacts to JSON' })).toHaveCount(1);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export library' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('unsaid-library.json');
  const exported = JSON.parse(await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8')));
  expect(exported).toMatchObject({ format: 'everyday-tools/library', version: 1, workflows: [{ name: 'Contacts to JSON' }] });
  expect(exported.workflows[0].document.steps[1].params).toEqual({ detectTypes: false });

  await page.getByRole('button', { name: 'Clear all data…' }).click();
  await page.getByRole('button', { name: 'Yes, remove everything' }).click();
  await expect(page.getByText('None yet. Build one')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the command palette opens with Ctrl+K and goes to a tool', async ({ page }) => {
  await open(page, './');
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Go to a tool' });
  await expect(dialog).toBeVisible();
  const box = dialog.getByRole('combobox');
  await expect(box).toBeFocused();
  await box.fill('yaml');
  await expect(dialog.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box.press('ArrowDown');
  await expect(dialog.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await box.press('ArrowUp');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/unsaid\/yaml-validator$/);
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /Search/ }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('search finds tools by their keywords, which load with the first search', async ({ page }) => {
  const errors = watchErrors(page);
  const scripts: string[] = [];
  page.on('request', (r) => r.resourceType() === 'script' && scripts.push(new URL(r.url()).pathname));
  await open(page, './');
  expect(scripts.some((s) => /\/keywords-[\w-]+\.js$/.test(s))).toBe(false);
  // "jsonpath" is only a keyword of JSON query, not in its title or summary.
  await page.getByRole('searchbox').fill('jsonpath');
  await expect(page.getByRole('link', { name: /JSON query/ })).toBeVisible();
  await page.getByRole('searchbox').fill('');
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Go to a tool' });
  await dialog.getByRole('combobox').fill('jsonpath');
  await expect(dialog.getByRole('option').first()).toContainText('JSON query');
  expect(errors).toEqual([]);
});

test('text compare shows changes with a second input', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('text-compare');
  await page.getByRole('textbox', { name: 'Original text' }).fill('The quick brown fox');
  await page.getByLabel('Changed text').fill('The quick red fox');
  const result = page.getByRole('region', { name: 'Text compare result' });
  await expect(result.locator('del')).toHaveText('brown');
  await expect(result.locator('ins')).toHaveText('red');
  await expect(result).toContainText('1 change');
  expect(errors).toEqual([]);
});

test('lazily loaded tools work offline once visited, and in the worker', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto('yaml-to-json');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('YAML to JSON result')).toContainText('"id": 12345678901234567890');
  await page.goto('calculator');
  await page.getByRole('textbox', { name: 'Calculations' }).fill('2^10\nsqrt(2)^2');
  await expect(page.getByLabel('Calculator result')).toHaveText('2^10 = 1024\nsqrt(2)^2 = 2');
  await page.goto('find-and-replace');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('Find and replace result')).toHaveText('colour, colour and more colour. colourful!');
  await context.setOffline(false);
});

test('time zone converter suggests zones and handles daylight saving', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('time-zone-converter');
  await page.getByLabel('Date').fill('2026-03-29');
  await page.getByLabel('Time', { exact: true }).fill('02:30');
  await page.getByLabel('From time zone').fill('Paris');
  await page.getByLabel('To time zone').fill('Tokyo');
  const result = page.getByLabel('Time zone converter result');
  await expect(result).toContainText('does not exist in Europe/Paris');
  await expect(result).toContainText('Asia/Tokyo');
  // Each zone field suggests every time zone the browser knows.
  await expect(page.locator(`datalist#${await page.getByLabel('To time zone').getAttribute('list')} option[value="America/New_York"]`)).toHaveCount(1);
  await page.getByLabel('To time zone').fill('Atlantis');
  await expect(page.getByText('Unknown time zone “Atlantis”')).toBeVisible();
  expect(errors).toEqual([]);
});

test('HMAC: the example fills the key, and the key never goes into a link', async ({ page }) => {
  await page.goto('hmac-generator');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('HMAC generator result')).toHaveText('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  const href = await page.getByRole('link', { name: 'Use this tool in a workflow' }).getAttribute('href');
  const json = Buffer.from(href!.split('#w=')[1]!.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  expect(json).not.toContain('Jefe');
});

test('tool pages carry structured data', async ({ request }) => {
  const html = await (await request.get('statistics-calculator')).text();
  const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]!);
  expect(data).toMatchObject({ '@type': 'WebApplication', name: 'Statistics calculator', url: 'http://localhost:4173/unsaid/statistics-calculator' });
});

for (const path of ['library', 'text-compare', 'color-converter', 'time-zone-converter', 'jwt-decoder']) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${path} meets WCAG 2.2 AA (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      const example = page.getByRole('button', { name: 'Try an example' });
      if (await example.count()) await example.click();
      await page.waitForTimeout(400);
      await expectAccessible(page);
    });
  }
}

test('the command palette meets WCAG 2.2 AA', async ({ page }) => {
  await open(page, './');
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('combobox').fill('con');
  await expectAccessible(page);
});
