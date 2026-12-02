import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('html[data-ready="true"]').waitFor();
}

test('the shortcut hint says Ctrl K, and ⌘ K on Apple devices', async ({ page, context }) => {
  await open(page, './');
  await expect(page.getByRole('button', { name: /Search/ }).locator('kbd')).toHaveText('Ctrl K');

  const mac = await context.newPage();
  // Chrome on a Mac reports userAgentData.platform "macOS"; Safari has no userAgentData and says "MacIntel".
  await mac.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { get: () => ({ platform: 'macOS' }) });
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });
  });
  await open(mac, './');
  await expect(mac.getByRole('button', { name: /Search/ }).locator('kbd')).toHaveText('⌘ K');
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the shortcut hint is hidden, and the palette has a Close button and touch help', async ({ page }) => {
    await open(page, './');
    const button = page.getByRole('button', { name: /Search/ });
    await expect(button.locator('kbd')).toBeHidden();
    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Go to a tool' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Tap a result to open it.')).toBeVisible();
    await expect(dialog.getByText('↑ ↓ to choose, Enter to open, Esc to close')).toBeHidden();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  });
});

test('the palette closes with its Close button on a desktop too', async ({ page }) => {
  await open(page, './');
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Go to a tool' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('↑ ↓ to choose, Enter to open, Esc to close')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});

test('Enter in the home page search opens the first result', async ({ page }) => {
  await open(page, './');
  const search = page.getByLabel('Find a tool');
  await expect(search).toHaveAccessibleDescription('Results show as you type. Enter opens the first one.');
  await search.fill('md5');
  await expect(page.getByRole('heading', { name: '1 tool' })).toBeVisible();
  await search.press('Enter');
  await expect(page).toHaveURL(/\/hash-generator$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hash generator');

  // With nothing found, Enter does nothing.
  await open(page, './');
  await search.fill('zzzz');
  await expect(page.getByRole('heading', { name: 'No tools match' })).toBeVisible();
  await search.press('Enter');
  await expect(page).toHaveURL(/\/unsaid\/$/);
});

test('saving the input and sharing it are separate choices', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  const saveInput = page.getByLabel('Save the input with it');
  const shareInput = page.getByLabel('Include the input in the link and the file');
  await expect(saveInput).not.toBeChecked();
  await expect(shareInput).not.toBeChecked();

  await saveInput.check();
  await page.getByRole('button', { name: 'Save to library' }).click();
  await expect(page.getByText('Saved “JSON → CSV”')).toBeVisible();
  // The share link leaves the input out, although the saved workflow keeps it.
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const doc = JSON.parse(Buffer.from(link.split('#w=')[1]!.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  expect(doc.input).toBeUndefined();

  // Reopened from the library: the input is back, and sharing it is still off.
  await open(page, 'library');
  await page.getByRole('link', { name: 'JSON → CSV' }).click();
  await expect(page.getByLabel('Workflow input')).toHaveValue(/Grace; Hopper/);
  await expect(page.getByLabel('Save the input with it')).toBeChecked();
  await expect(page.getByLabel('Include the input in the link and the file')).not.toBeChecked();

  // Ticked, the link carries it.
  await page.getByLabel('Include the input in the link and the file').check();
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const withInput = await page.evaluate(() => navigator.clipboard.readText());
  const doc2 = JSON.parse(Buffer.from(withInput.split('#w=')[1]!.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  expect(doc2.input).toContain('Grace; Hopper');
});

test('a long table says that Copy and Download include every row', async ({ page }) => {
  await open(page, 'csv-viewer');
  const csv = ['n', ...Array.from({ length: 600 }, (_, i) => String(i + 1))].join('\n');
  await page.locator('textarea').fill(csv);
  await expect(page.getByText('600 rows, showing the first 500. Copy and Download include every row.')).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the palette with its Close button and the workflow's share choices meet WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    };
    await open(page, './');
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Go to a tool' })).toBeVisible();
    await check();
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'JSON → CSV' }).click();
    await check();
  });
}
