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

test('each labelled result has its own Copy button, and Copy all copies the list', async ({ page }) => {
  await open(page, 'length-converter');
  const result = page.getByLabel('Length converter result');
  await expect(result).toContainText('39.3700787402 in');

  await page.getByRole('button', { name: 'Copy Inches' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('39.3700787402 in');
  await expect(page.getByRole('button', { name: 'Copied Inches' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Copied Inches: 39.3700787402 in' })).toBeAttached();
  // The button returns to "Copy" after a moment.
  await expect(page.getByRole('button', { name: 'Copy Inches' })).toBeVisible({ timeout: 4000 });

  await page.getByRole('button', { name: 'Copy all' }).click();
  const all = await page.evaluate(() => navigator.clipboard.readText());
  expect(all).toContain('Inches: 39.3700787402 in');
  expect(all).toContain('Miles: ');

  // Code values (a JWT's payload) copy as the whole block.
  await open(page, 'jwt-decoder');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await page.getByRole('button', { name: 'Copy Payload' }).click();
  expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toMatchObject({ name: 'Ada Lovelace' });
});

test('errors wait until typing pauses, are announced once, and keep the last result', async ({ page }) => {
  await open(page, 'json-formatter');
  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  const panel = page.getByRole('region', { name: 'Result' });
  await input.fill('{"a": 1}');
  await expect(panel).toContainText('"a": 1');

  // Typing through invalid states: the last result stays, no error flashes.
  await input.press('End');
  await input.press('ArrowLeft');
  await input.pressSequentially(', "b', { delay: 60 });
  await expect(panel.locator('.error')).toHaveCount(0);
  await expect(panel).toContainText('"a": 1');

  // After a pause the error shows, with the last result below it, marked as such.
  await expect(panel.locator('.error')).toContainText('Invalid JSON');
  const stale = page.getByRole('group', { name: 'JSON formatter result, before this error' });
  await expect(stale).toContainText('"a": 1');
  await expect(stale).toContainText('The last result, from before this error:');
  // The error is announced by one polite status, not by an alert per keystroke.
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect(panel.getByRole('status').filter({ hasText: /^Error: Invalid JSON/ })).toBeAttached();

  // Fixing the input brings a fresh result and clears both.
  await input.pressSequentially('": 2');
  await expect(panel).toContainText('"b": 2');
  await expect(panel.locator('.error')).toHaveCount(0);
  await expect(stale).toHaveCount(0);

  // With no earlier result, the error shows on its own.
  await input.fill('');
  await expect(panel).toContainText('The result appears here as you type.');
  await input.fill('{');
  await expect(panel.locator('.error')).toContainText('Invalid JSON');
  await expect(stale).toHaveCount(0);
});

test('a failing workflow step shows its error with its last good result', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  await expect(page.getByLabel('Result of step 2')).toContainText('00123,Ada');

  await page.getByLabel('Workflow input').fill('[{"id": "00123",');
  const step1 = page.locator('ol.steps > li').first();
  await expect(step1.locator('.error')).toContainText('Invalid JSON');
  await expect(page.getByRole('group', { name: 'Result of step 1, before this error' })).toContainText('Ada');
  await expect(page.getByText('Waiting for the steps above.')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^Error in step 1: Invalid JSON/ })).toBeAttached();
  await expect(page.locator('ol.steps').getByRole('alert')).toHaveCount(0);

  // A step that changes tool never shows another tool's last result.
  await page.getByLabel('Tool for step 1').selectOption('data.csv-to-table');
  await page.getByLabel('Workflow input').fill('a,"b');
  await expect(step1.locator('.error')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Result of step 1, before this error' })).toHaveCount(0);
});

test('a recipe shows the failing step with the last good result', async ({ page }) => {
  await open(page, 'json-to-csv');
  const input = page.locator('textarea');
  await input.fill('[{"name": "Ada"}]');
  await expect(page.getByLabel('JSON to CSV result')).toContainText('Ada');
  await input.fill('[{"name": "Ada"},');
  await expect(page.locator('.error')).toContainText(/^Step 1 \(/);
  await expect(page.getByRole('group', { name: 'JSON to CSV result, before this error' })).toContainText('Ada');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`copy buttons and the last result under an error meet WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, 'color-converter');
    await page.getByRole('button', { name: 'Copy HEX' }).click();
    await expectAccessible(page);
    await open(page, 'json-formatter');
    const input = page.getByRole('textbox', { name: 'Input', exact: true });
    await input.fill('{"a": 1}');
    await expect(page.getByRole('region', { name: 'Result' })).toContainText('"a": 1');
    await input.fill('{"a": 1,');
    await expect(page.getByRole('group', { name: 'JSON formatter result, before this error' })).toBeVisible();
    await expectAccessible(page);
  });
}
