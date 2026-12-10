import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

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

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAYAAAB/qH1jAAAAHElEQVR4nGPgz475H395z38QEJOS/8+AzAFJAgBbdxQZagVWyQAAAABJRU5ErkJggg==';

test('tool pages load only their own category, and table tools read pasted CSV', async ({ page }) => {
  const errors = watchErrors(page);
  const scripts: string[] = [];
  page.on('request', (r) => r.resourceType() === 'script' && scripts.push(new URL(r.url()).pathname));
  await open(page, 'table-to-json');
  expect(scripts.some((s) => /\/data-[\w-]+\.js$/.test(s))).toBe(true);
  expect(scripts.some((s) => /\/(text|security|units|images)-[\w-]+\.js$/.test(s))).toBe(false);
  expect(scripts.some((s) => /WorkflowPage/.test(s))).toBe(false);
  await page.getByLabel('Table as CSV or tab-separated text, with a header row').fill('id;name\n00123;Ada');
  await expect(page.getByLabel('Table to JSON result')).toHaveText('[\n  {"id": "00123", "name": "Ada"}\n]');
  expect(errors).toEqual([]);
});

test('client-side navigation loads a page and a category on demand', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, './');
  await page.getByRole('link', { name: /^Passphrase generator/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Passphrase generator' })).toBeVisible();
  await expect(page.getByLabel('Passphrase generator result')).toHaveText(/^[a-z]+(-[a-z]+){5}$/);
  await page.getByRole('link', { name: 'Workflows', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Workflow builder' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('image tools: drop or choose a file, see facts, convert to and from Base64', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'image-info');
  await page.locator('input[type=file]').setInputFiles({ name: 'tiny.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(PNG_BASE64, 'base64') });
  const info = page.getByLabel('Image info result');
  await expect(info).toContainText('Dimensions4 × 2 px');
  await expect(info).toContainText('the file says image/jpeg');

  await open(page, 'base64-to-image');
  await page.getByRole('textbox', { name: 'Base64 or data URL' }).fill(PNG_BASE64);
  const figure = page.getByRole('figure', { name: 'Base64 to image result' });
  await expect(figure.getByRole('img')).toBeVisible();
  await expect(figure).toContainText('image.png · image/png · 85 bytes');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  expect((await download).suggestedFilename()).toBe('image.png');

  await open(page, 'image-to-base64');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('Image to Base64 result')).toHaveText(`data:image/png;base64,${PNG_BASE64}`);
  expect(errors).toEqual([]);
});

test('JSON query and XML tools chain through the json type', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'json-query');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('JSON query result')).toHaveText('[\n  "Emma",\n  "Dune"\n]');
  await page.getByLabel('Path').fill('store.books[9]');
  await expect(page.locator('p.error')).toContainText('Nothing at store.books[9]');

  await open(page, 'xml-to-json');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByLabel('XML to JSON result')).toContainText('"price": "08.95"');
  await expect(page.getByRole('button', { name: 'Download JSON' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('password hashing runs WebAssembly under the CSP and verifies', async ({ page }) => {
  const errors = watchErrors(page);
  await open(page, 'password-hash-generator');
  await page.getByLabel('Argon2 memory (MiB)').fill('4');
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('hunter2');
  const result = page.getByLabel('Password hash generator result');
  await expect(result).toHaveText(/^\$argon2id\$v=19\$m=4096,t=2,p=1\$/, { timeout: 15_000 });
  const hash = (await result.textContent())!;
  await expect(page.getByLabel('bcrypt cost')).toBeHidden();
  await page.getByLabel('Action').selectOption('verify');
  await page.getByLabel('Hash to check against').fill(hash);
  await expect(result).toHaveText(/^Match/, { timeout: 15_000 });
  await page.getByRole('textbox', { name: 'Password', exact: true }).fill('hunter3');
  await expect(result).toHaveText(/^No match/, { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('recipes are catalogue entries with their own pages', async ({ page, request }) => {
  const errors = watchErrors(page);
  const html = await (await request.get('xml-to-csv')).text();
  expect(html).toContain('<title>XML to CSV: free and private · Unsaid</title>');
  // Its about text comes with the recipe page's chunk (src/tools/recipe-texts.json), and is still pre-rendered.
  expect(html).toContain('Attributes become columns named @name.');
  await open(page, 'xml-to-csv');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByRole('textbox', { name: 'XML' })).toHaveValue(/<title>Emma<\/title>/);
  await expect(page.getByLabel('XML to CSV result')).toContainText('Emma');

  await open(page, './');
  await page.getByLabel('Find a tool').fill('extract');
  await page.getByRole('link', { name: /^Extract email addresses Workflow/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Extract email addresses/ })).toBeVisible();
  await page.getByRole('textbox', { name: 'Text' }).fill('a@x.org, A@X.org and b@y.com');
  await expect(page.getByLabel('Extract email addresses result')).toHaveText('a@x.org\nb@y.com');
  await page.getByRole('button', { name: 'Show each step’s result' }).click();
  await expect(page.getByRole('region', { name: 'Result of step 1' })).toBeVisible();
  await page.getByRole('link', { name: 'Open in the workflow builder to change it' }).click();
  await expect(page.getByLabel('Tool for step 1')).toHaveValue('developer.regex');
  await expect(page.getByLabel('Name')).toHaveValue('Extract email addresses');
  expect(errors).toEqual([]);
});

test('a recipe page is interactive before its tools load, and runs once they have', async ({ page }) => {
  const errors = watchErrors(page);
  // Hold back the data tools' definitions (all this recipe's steps) until the page is interactive.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let asked = false;
  await page.route(/\/assets\/data-[\w-]+\.js$/, async (route) => {
    asked = true;
    await held;
    await route.continue();
  });
  await open(page, 'xml-to-csv');
  expect(asked).toBe(true);
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByRole('textbox', { name: 'XML' })).toHaveValue(/<title>Emma<\/title>/);
  release();
  await expect(page.getByLabel('XML to CSV result')).toContainText('Emma');
  expect(errors).toEqual([]);
});

test('a tool page fetches its own about and example, not those of its whole category', async ({ page }) => {
  const errors = watchErrors(page);
  const texts: string[] = [];
  page.on('request', (r) => {
    const m = /\/assets\/texts-\w+\/([\w-]+)\.json$/.exec(r.url());
    if (m) texts.push(m[1]!);
  });
  await open(page, 'css-formatter');
  await expect(page.getByRole('region', { name: 'About' })).toContainText('Only whitespace that CSS gives no meaning to is changed');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByRole('textbox', { name: 'CSS', exact: true })).toHaveValue(/\/\* Layout \*\//);
  // After a move within the app, the next tool's texts load before its page shows.
  await page.getByRole('link', { name: 'All tools' }).click();
  await page.getByLabel('Find a tool').fill('IBAN');
  await page.getByRole('link', { name: /IBAN validator/ }).click();
  await expect(page.getByRole('region', { name: 'About' })).toBeVisible();
  expect(texts).toEqual(['css-formatter', 'iban-validator']);
  expect(errors).toEqual([]);
});

test('a workflow can start with a table tool and feed JSON into text tools', async ({ page }) => {
  await open(page, 'workflow');
  await page.getByLabel('Tools that accept text').selectOption('data.xml-to-json');
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Workflow input').fill('<a><b>1</b></a>');
  await page.getByLabel('Tools that accept JSON').selectOption('text.case');
  await page.getByRole('button', { name: 'Add step' }).click();
  await page.getByLabel('Convert to').selectOption('upper');
  await expect(page.getByLabel('Result of step 2')).toHaveText('{\n  "A": {\n    "B": "1"\n  }\n}');
});

for (const path of ['image-info', 'color-palette-generator', 'csv-to-json', 'password-hash-generator']) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${path} meets WCAG 2.2 AA (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, path);
      const example = page.getByRole('button', { name: 'Try an example' });
      if (await example.count()) await example.click();
      await page.waitForTimeout(500);
      await expectAccessible(page);
    });
  }
}
