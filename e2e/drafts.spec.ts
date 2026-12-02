import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.locator('html[data-ready="true"]').waitFor();
}

const RESTORED = 'What you had here earlier in this tab is back.';

test('a tool keeps its input and settings through Back and reload, in this tab only', async ({ page, context }) => {
  await open(page, 'json-formatter');
  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  await input.fill('{"keep":"me"}');
  await page.getByLabel('Indentation').selectOption('4');
  await expect(page.getByLabel('JSON formatter result')).toContainText('"keep"');

  await page.getByRole('link', { name: 'All tools' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Every quick task/ })).toBeVisible();
  await page.goBack();
  await expect(input).toHaveValue('{"keep":"me"}');
  await expect(page.getByLabel('Indentation')).toHaveValue('4');
  await expect(page.getByText(RESTORED)).toBeVisible();
  await expect(page.getByLabel('JSON formatter result')).toContainText('    "keep": "me"');

  await page.reload();
  await page.locator('html[data-ready="true"]').waitFor();
  await expect(input).toHaveValue('{"keep":"me"}');
  // The note goes once the user changes something.
  await input.fill('{"keep":"changed"}');
  await expect(page.getByText(RESTORED)).toHaveCount(0);

  // Another tab starts empty: drafts belong to the tab.
  const other = await context.newPage();
  await open(other, 'json-formatter');
  await expect(other.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('');

  // Clear empties the input for good; the settings stay, as they do on the page.
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.locator('html[data-ready="true"]').waitFor();
  await expect(input).toHaveValue('');
  await expect(page.getByLabel('Indentation')).toHaveValue('4');

  // With the settings back at their defaults too, nothing is kept at all.
  await page.getByLabel('Indentation').selectOption('2');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('unsaid:draft:tool:')))).toEqual([]);
  await page.reload();
  await page.locator('html[data-ready="true"]').waitFor();
  await expect(page.getByText(RESTORED)).toHaveCount(0);
});

test('passwords, tokens and secret keys are never kept', async ({ page }) => {
  await open(page, 'password-hash-generator');
  await page.getByLabel('Password').fill('correct horse battery staple');
  await open(page, 'jwt-decoder');
  await page.getByLabel('Token').fill('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln');
  await open(page, 'hmac-generator');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('message');
  await page.getByLabel('Secret key').fill('hunter2');
  await page.waitForTimeout(400);

  const kept = await page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)));
  expect(kept).not.toContain('correct horse');
  expect(kept).not.toContain('eyJhbGci');
  expect(kept).not.toContain('hunter2');
  expect(kept).toContain('message');

  await open(page, 'hmac-generator');
  await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('message');
  await expect(page.getByLabel('Secret key')).toHaveValue('');
  await open(page, 'password-hash-generator');
  await expect(page.getByLabel('Password')).toHaveValue('');
});

test('a recipe keeps its input', async ({ page }) => {
  await open(page, 'csv-to-json');
  await page.getByRole('button', { name: 'Try an example' }).click();
  const value = await page.locator('textarea').inputValue();
  await page.getByRole('link', { name: 'Workflows' }).click();
  await page.goBack();
  await expect(page.locator('textarea')).toHaveValue(value);
  await expect(page.getByText(RESTORED)).toBeVisible();
});

test('the workflow builder keeps a draft, and asks before closing the tab only with unsaved changes', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  await expect(page.getByLabel('Result of step 2')).toContainText('id,name,score');

  // An example nobody has changed: closing does not ask.
  let asked = false;
  page.on('dialog', (d) => {
    asked = d.type() === 'beforeunload';
    void d.dismiss();
  });
  await page.getByLabel('Delimiter').selectOption('semicolon');

  // Moving to another page does not ask, and the work is there on return.
  await page.getByRole('link', { name: 'Tools', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Every quick task/ })).toBeVisible();
  await page.getByRole('link', { name: 'Workflows' }).click();
  await expect(page.getByLabel('Delimiter')).toHaveValue('semicolon');
  await expect(page.getByLabel('Result of step 2')).toContainText('id;name;score');
  await expect(page.getByText(RESTORED)).toBeVisible();
  expect(asked).toBe(false);

  // Closing the tab with unsaved changes asks first (dismissing keeps the page open).
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toBe(true);
  expect(page.isClosed()).toBe(false);
});

test('saving clears the unsaved state, so closing no longer asks', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  await page.getByLabel('Delimiter').selectOption('semicolon');
  await page.getByRole('button', { name: 'Save to library' }).click();
  await expect(page.getByText('Saved “JSON → CSV” in your library')).toBeVisible();
  let asked = false;
  page.on('dialog', (d) => {
    asked = true;
    void d.dismiss();
  });
  await page.close({ runBeforeUnload: true });
  expect(asked).toBe(false);
});

test('a shared link opens over a draft with Undo, and later changes survive a reload', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'CSV → JSON' }).click();
  await page.getByLabel('Workflow input').fill('id;name\n1;Mine');
  await expect(page.getByLabel('Result of step 2')).toContainText('"name": "Mine"');

  // Open a tool's workflow link, which replaces the builder's contents.
  await open(page, 'case-converter');
  await page.getByRole('link', { name: 'Use this tool in a workflow' }).click();
  await expect(page.getByLabel('Tool for step 1')).toHaveValue('text.case');
  await expect(page).toHaveURL(/\/workflow$/);
  await expect(page.getByText('Your unsaved changes to “CSV → JSON” were replaced.')).toBeVisible();

  // A change, then a reload: the change is kept rather than the link reopened.
  await page.getByLabel('Convert to').selectOption('upper');
  await page.reload();
  await page.locator('html[data-ready="true"]').waitFor();
  await expect(page.getByLabel('Convert to')).toHaveValue('upper');

  // Undo brings the earlier workflow back, and offers the other one in turn.
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Convert to')).toHaveValue('upper');
});

test('New workflow starts empty, with Undo', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByRole('button', { name: 'New workflow' }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  await page.getByLabel('Delimiter').selectOption('tab');
  await page.getByRole('button', { name: 'New workflow' }).click();
  await expect(page.locator('ol.steps > li')).toHaveCount(0);
  await expect(page.getByLabel('Workflow input')).toHaveValue('');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Delimiter')).toHaveValue('tab');
});

test('"Clear all data" also removes what pages kept in this tab', async ({ page }) => {
  await open(page, 'json-formatter');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('{"a":1}');
  await open(page, 'library');
  await page.getByRole('button', { name: 'Clear all data…' }).click();
  await page.getByRole('button', { name: 'Yes, remove everything' }).click();
  await expect(page.getByText(/including what was kept on its pages in this tab/)).toBeVisible();
  await open(page, 'json-formatter');
  await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`restored and replaced notes meet WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const check = async () => {
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    };
    await open(page, 'json-formatter');
    await page.getByRole('textbox', { name: 'Input', exact: true }).fill('{"a":1}');
    await page.waitForTimeout(400);
    await page.reload();
    await page.locator('html[data-ready="true"]').waitFor();
    await expect(page.getByText(RESTORED)).toBeVisible();
    await check();
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'JSON → CSV' }).click();
    await page.getByLabel('Delimiter').selectOption('tab');
    await page.getByRole('button', { name: 'CSV → JSON' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await check();
  });
}
