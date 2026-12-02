import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('html[data-ready="true"]').waitFor();
}

test('number settings read a decimal comma, and say how they read separators', async ({ page }) => {
  await open(page, 'length-converter');
  const value = page.getByLabel('Value');
  const result = page.getByLabel('Length converter result');

  await value.fill('1,5');
  await expect(page.getByText('Read as 1.5.')).toBeVisible();
  await expect(value).toHaveAccessibleDescription(/Read as 1\.5\./);
  await expect(result).toContainText('1,500 mm');
  // What was typed stays as typed.
  await expect(value).toHaveValue('1,5');

  await value.fill('1,234');
  await expect(page.getByText('Read as 1234. For a decimal, type 1.234.')).toBeVisible();
  await expect(result).toContainText('1,234 m');

  await value.fill('2.5');
  await expect(page.getByText(/^Read as/)).toHaveCount(0);
  await expect(result).toContainText('2,500 mm');

  // Text that is not a number at all: refused, and kept as typed.
  await value.fill('five');
  await expect(page.getByText('Value must be a number')).toBeVisible();
  await expect(value).toHaveValue('five');
});

test('arrowing through the add-step list adds nothing until "Add step" is pressed', async ({ page }) => {
  await open(page, 'workflow');
  const add = page.getByLabel('Tools that accept text');
  const button = page.getByRole('button', { name: 'Add step' });
  await expect(button).toBeDisabled();

  await add.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('ol.steps > li')).toHaveCount(0);

  await add.selectOption('data.json-to-table');
  await button.click();
  await expect(page.locator('ol.steps > li')).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: 'Added step 1: JSON to table.' })).toBeVisible();
  // The list resets for the next step, which takes a table.
  await expect(page.getByLabel('Tools that accept a table')).toHaveValue('');
  await expect(button).toBeDisabled();
});

test('changing a step to another tool and back keeps its settings', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  await page.getByLabel('Delimiter').selectOption('semicolon');
  await expect(page.getByLabel('Result of step 2')).toContainText('id;name;score');

  const tool = page.getByLabel('Tool for step 2');
  await tool.selectOption('data.table-to-json');
  await expect(page.getByLabel('Result of step 2')).toContainText('"score": 98.50');
  await tool.selectOption('data.table-to-csv');
  await expect(page.getByLabel('Delimiter')).toHaveValue('semicolon');
  await expect(page.getByLabel('Result of step 2')).toContainText('id;name;score');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the workflow builder and a number note meet WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    };
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'JSON → CSV' }).click();
    await page.getByLabel('Tools that accept text').selectOption('text.case');
    await page.getByRole('button', { name: 'Add step' }).click();
    await check();
    await open(page, 'length-converter');
    await page.getByLabel('Value').fill('1,5');
    await expect(page.getByText('Read as 1.5.')).toBeVisible();
    await check();
  });
}
