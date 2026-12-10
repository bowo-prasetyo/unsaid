import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Fail on any console error or CSP violation. */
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

test('home lists tools and search filters them', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: 'Every quick task. Nothing said.' })).toBeVisible();
  await expect(page.getByRole('link', { name: /JSON formatter/ })).toBeVisible();
  await page.getByLabel('Find a tool').fill('md5');
  await expect(page.getByRole('heading', { name: '1 tool' })).toBeVisible();
  await page.getByRole('link', { name: /Hash generator/ }).click();
  await expect(page).toHaveURL(/\/unsaid\/hash-generator$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Hash generator' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('every tool page is pre-rendered and served directly', async ({ request }) => {
  const res = await request.get('json-formatter');
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain('<title>JSON formatter: free and private · Unsaid</title>');
  expect(html).toContain('rel="canonical" href="http://localhost:4173/unsaid/json-formatter"');
  expect(html).toContain('Content-Security-Policy');
  expect((await request.get('no-such-tool')).status()).toBe(404);
});

test('JSON formatter formats as you type and reports errors with position', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('json-formatter');
  const input = page.getByRole('textbox', { name: 'Input', exact: true });
  await input.fill('{"id":12345678901234567890,"a":[1,2]}');
  await expect(page.getByLabel('JSON formatter result')).toHaveText('{\n  "id": 12345678901234567890,\n  "a": [\n    1,\n    2\n  ]\n}');
  await page.getByLabel('Indentation').selectOption('minify');
  await expect(page.getByLabel('JSON formatter result')).toHaveText('{"id":12345678901234567890,"a":[1,2]}');
  await input.fill('{"a": 1,}');
  await expect(page.locator('p.error')).toContainText('trailing comma before "}" at line 1, column 9');
  expect(errors).toEqual([]);
});

test('XML formatter says the XML is well-formed, and keeps text as written', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('xml-formatter');
  const input = page.getByRole('textbox', { name: 'XML', exact: true });
  await input.fill('<a><!-- c --><p>a <b>b</b> c</p><e/></a>');
  await expect(page.getByLabel('XML formatter result')).toHaveText('<a>\n  <!-- c -->\n  <p>a <b>b</b> c</p>\n  <e/>\n</a>');
  await expect(page.locator('p.verdict')).toHaveText('✓ Well-formed XML.');
  await expect(page.getByRole('status').filter({ hasText: 'Well-formed XML.' })).toHaveCount(1);
  await input.fill('<x/><y/>');
  await expect(page.locator('p.error')).toContainText('XML has one root element, and <y> is a second one (line 1, column 5)');
  await expect(page.locator('p.verdict')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('YAML validator keeps values as written, and can make them mean the same to YAML 1.1', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('yaml-validator');
  const input = page.getByRole('textbox', { name: 'YAML', exact: true });
  await input.fill('country:   NO  # Norway\nversion: 010\nlist:\n- a\n');
  const result = page.getByLabel('YAML validator and formatter result');
  await expect(result).toHaveText('country: NO # Norway\nversion: 010\nlist:\n  - a\n');
  await expect(page.locator('p.verdict')).toHaveText('✓ Valid YAML.');
  await page.getByLabel('Make it mean the same to YAML 1.1 parsers').check();
  await expect(result).toHaveText('country: "NO" # Norway\nversion: 10\nlist:\n  - a\n');
  await input.fill('a: 1\na: 2\n');
  await expect(page.locator('p.error')).toContainText('Map keys must be unique (line 2, column 1)');
  expect(errors).toEqual([]);
});

test('CSV validator lists every problem by line, and says the CSV is not valid', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('csv-validator');
  const input = page.getByRole('textbox', { name: 'CSV', exact: true });
  await input.fill('id,name\n1,Ada\n2,"Grace\n3\n');
  await expect(page.locator('p.verdict.fail')).toHaveText('✗ Not valid CSV: see the problems below.');
  await expect(page.getByRole('status').filter({ hasText: 'Not valid CSV' })).toHaveCount(1);
  const result = page.getByLabel('CSV validator result');
  await expect(result).toContainText('Line 3');
  await expect(result).toContainText('A quoted field starts at column 3 and is never closed');
  await input.fill('id,name\n1,Ada\n');
  await expect(page.locator('p.verdict')).toHaveText('✓ Valid CSV.');
  await expect(result).toContainText('Data rows1');
  expect(errors).toEqual([]);
});

test('JSON validator warns about what parsers read differently, and points to syntax errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('json-validator');
  const input = page.getByRole('textbox', { name: 'JSON', exact: true });
  await input.fill('{"id": 12345678901234567890, "a": 1, "a": 2}');
  await expect(page.locator('p.verdict')).toHaveText('✓ Valid JSON, with warnings below.');
  const result = page.getByLabel('JSON validator result');
  await expect(result).toContainText('“a” 2 times in $');
  await expect(result).toContainText('12345678901234567890 at $.id is read as 12345678901234567000');
  await input.fill('{"a": 1,}');
  await expect(page.locator('p.error')).toContainText('trailing comma before "}" at line 1, column 9');
  await expect(page.locator('p.verdict')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('JSON Schema validator lists each error with its place in the JSON and the schema', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('json-schema-validator');
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.locator('p.verdict')).toHaveText('✗ Not valid against the schema.');
  const result = page.getByLabel('JSON Schema validator result');
  await expect(result).toContainText('1.005 is not a multiple of 0.01.');
  await expect(result).toContainText('#/$defs/item/properties/price/multipleOf');
  await page.getByRole('textbox', { name: 'JSON', exact: true }).fill('{"id": 1, "email": "ada@example.com", "items": [{"sku": "ABC-123", "qty": 1}]}');
  await expect(page.locator('p.verdict')).toHaveText('✓ Valid against the schema.');
  await page.getByRole('textbox', { name: 'JSON Schema' }).fill('{"type": "objct"}');
  await expect(page.locator('p.verdict')).toHaveText('✗ The schema has errors, so the JSON was not checked.');
  await expect(result).toContainText('“objct” is not a JSON Schema type.');
  expect(errors).toEqual([]);
});

test('SQL formatter formats in the chosen dialect and refuses to change more than whitespace', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('sql-formatter');
  const input = page.getByRole('textbox', { name: 'SQL', exact: true });
  await input.fill("select a, 'x  y' from t where b>=1");
  const result = page.getByLabel('SQL formatter result', { exact: true });
  await expect(result).toHaveText("select\n  a,\n  'x  y'\nfrom\n  t\nwhere\n  b >= 1\n");
  await page.getByLabel('Keywords').selectOption('upper');
  await expect(result).toContainText('SELECT');
  await page.getByLabel('Dialect').selectOption('transactsql');
  await input.fill("select j->>'k' from t");
  await expect(page.locator('p.error')).toContainText('Formatting would have changed more than whitespace at line 1, column 10');
  await page.getByLabel('Dialect').selectOption('postgresql');
  await expect(result).toContainText("j ->> 'k'");
  expect(errors).toEqual([]);
});

test('CSS formatter pretty-prints, minifies and keeps meaningful spaces', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('css-formatter');
  const input = page.getByRole('textbox', { name: 'CSS', exact: true });
  await input.fill('a .b,c>d{width:calc(100% - 2rem);color:red}');
  const result = page.getByLabel('CSS formatter result', { exact: true });
  await expect(result).toHaveText('a .b,\nc > d {\n  width: calc(100% - 2rem);\n  color: red;\n}');
  await page.getByLabel('Indentation').selectOption('minify');
  await expect(result).toHaveText('a .b,c>d{width:calc(100% - 2rem);color:red}');
  await input.fill('a{color:rgb(1,2;}');
  await expect(page.locator('p.error')).toContainText('Invalid CSS: “rgb(” is never closed (line 1, column 9).');
  expect(errors).toEqual([]);
});

test('IBAN validator shows the parts of an IBAN and checks a list', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('iban-validator');
  const input = page.getByRole('textbox', { name: 'IBAN', exact: true });
  await input.fill('gb29 nwbk 6016 1331 9268 19');
  await expect(page.locator('p.verdict')).toHaveText('✓ Valid IBAN, with a warning below.');
  const result = page.getByLabel('IBAN validator result', { exact: true });
  await expect(result).toContainText('United Kingdom (GB)');
  await expect(result).toContainText('NWBK');
  await input.fill('GB29 NWBK 6016 1331 9268 19\nGB29 NWBK 6016 1331 9268 18\nJE29 NWBK 6016 1331 9268 19');
  await expect(page.locator('p.verdict.fail')).toHaveText('✗ 2 of 3 IBANs are not valid.');
  await expect(result).toContainText('IBANs for Jersey start with GB, not JE.');
  expect(errors).toEqual([]);
});

test('regex tester runs in a worker and stops catastrophic patterns', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('regex-tester');
  await page.getByRole('button', { name: 'Try an example' }).click();
  const result = page.getByRole('region', { name: 'Regex tester result' });
  await expect(result.getByRole('cell', { name: 'ada@example.com' })).toBeVisible();
  await expect(result.getByRole('columnheader', { name: 'domain' })).toBeVisible();

  await page.getByLabel('Pattern').fill('^(a+)+$');
  await page.getByLabel('Test text').fill('a'.repeat(40) + 'b');
  await expect(page.locator('p.error')).toContainText('Stopped after 2 s', { timeout: 10_000 });
  // The page stayed responsive while the worker was stuck.
  await page.getByLabel('Pattern').fill('a+');
  await expect(result.getByRole('cell', { name: 'a'.repeat(40), exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('password generator regenerates and never puts the password in a link', async ({ page }) => {
  await page.goto('password-generator');
  const output = page.getByLabel('Password generator result');
  await expect(output).toHaveText(/^.{20}$/);
  const first = await output.textContent();
  await page.getByRole('button', { name: 'Generate again' }).click();
  await expect(output).not.toHaveText(first!);
  await expect(page.getByText(/bits of entropy/)).toBeVisible();
  const link = await page.getByRole('link', { name: 'Use this tool in a workflow' }).getAttribute('href');
  expect(decodeURIComponent(link!)).not.toContain(first!);
});

test('workflow: JSON → table → CSV, shared by link', async ({ page, context }) => {
  const errors = watchErrors(page);
  await page.goto('workflow');
  await page.getByRole('button', { name: 'JSON → CSV' }).click();
  const step2 = page.getByLabel('Result of step 2');
  await expect(step2).toContainText('id,name,score');
  await expect(step2).toContainText('00124,Grace; Hopper,12345678901234567890');
  await expect(page.getByRole('region', { name: 'Result of step 1' }).getByRole('cell', { name: '00123' })).toBeVisible();

  // Only compatible tools are offered after a table.
  const add = page.getByLabel('Tools that accept text');
  await expect(add).toBeVisible();

  await page.getByLabel('Tool for step 2').selectOption('data.table-to-json');
  await expect(page.getByLabel('Result of step 2')).toContainText('"score": 98.50');

  await page.getByLabel('Include the input in the link and the file').check();
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/\/unsaid\/workflow#w=/);

  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByLabel('Result of step 2')).toContainText('"name": "Grace; Hopper"');
  expect(errors).toEqual([]);
});

test('workflow: a validator checks the input, passes it on, or stops the workflow', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('workflow');
  await page.getByRole('button', { name: 'Check CSV, then JSON' }).click();
  const steps = page.locator('li.step');
  await expect(steps.nth(0).locator('p.verdict')).toHaveText('✓ Valid CSV.');
  await expect(steps.nth(0)).toContainText('A check: the next step gets this step’s input unchanged if it is valid');
  await expect(page.getByLabel('Result of step 3')).toContainText('"city": "London, UK"');
  // Tools that take text fit after the check, which passes on the CSV text.
  await expect(page.getByLabel('Tool for step 2')).toHaveValue('data.csv-to-table');

  await page.getByLabel('Workflow input').fill('id,name\n1,Ada,extra');
  await expect(steps.nth(0).locator('p.verdict.fail')).toHaveText('✗ Not valid CSV: see the problems below. The workflow stops here.');
  await expect(steps.nth(0)).toContainText('Line 2');
  await expect(steps.nth(2)).toContainText('Waiting for the steps above.');
  expect(errors).toEqual([]);
});

test('a tool opens in the workflow builder with its settings', async ({ page }) => {
  await page.goto('case-converter');
  await page.getByLabel('Convert to').selectOption('snake');
  await page.getByRole('link', { name: 'Use this tool in a workflow' }).click();
  await expect(page.getByLabel('Tool for step 1')).toHaveValue('text.case');
  await expect(page.getByLabel('Convert to')).toHaveValue('snake');
  await page.getByLabel('Workflow input').fill('Hello World');
  await expect(page.getByLabel('Result of step 1')).toHaveText('hello_world');
});

test('generators and converters update from their settings', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('uuid-generator');
  await page.getByLabel('Version').selectOption('v7');
  await page.getByLabel('How many').fill('5');
  const ids = page.getByLabel('UUID generator result');
  await expect(ids).toHaveText(/^([0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\n?){5}$/);

  await page.goto('temperature-converter');
  await page.getByLabel('Value').fill('100');
  await expect(page.getByLabel('Temperature converter result')).toContainText('212 °F');
  await page.getByLabel('Value').fill('-300');
  await expect(page.locator('p.error')).toContainText('below absolute zero');

  await page.goto('sort-lines');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('item 10\nbanana\nitem 2\nbanana');
  await page.getByLabel('Remove duplicate lines').check();
  await expect(page.getByLabel('Sort lines result')).toHaveText('banana\nitem 2\nitem 10');
  expect(errors).toEqual([]);
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto('word-counter');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('one two three');
  await expect(page.getByLabel('Word counter result')).toContainText('Words3');
  await context.setOffline(false);
});

for (const path of ['./', 'json-formatter', 'xml-formatter', 'csv-validator', 'json-validator', 'json-schema-validator', 'sql-formatter', 'css-formatter', 'iban-validator', 'contrast-checker', 'percentage-calculator', 'workflow', 'licences']) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${path} meets WCAG 2.2 AA (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      if (['json-formatter', 'xml-formatter', 'csv-validator', 'json-validator', 'json-schema-validator', 'sql-formatter', 'css-formatter', 'iban-validator'].includes(path)) await page.getByRole('button', { name: 'Try an example' }).click();
      if (path === 'workflow') await page.getByRole('button', { name: 'CSV → JSON' }).click();
      await page.waitForTimeout(300);
      await expectAccessible(page);
    });
  }
}
