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

/** Drop a file on an element, as a person dragging it from their desktop would. */
async function dropFile(page: Page, selector: string, name: string, content: string | number[], type = 'text/plain') {
  const transfer = await page.evaluateHandle(
    ({ name, content, type }) => {
      const t = new DataTransfer();
      t.items.add(new File([typeof content === 'string' ? content : new Uint8Array(content)], name, { type }));
      return t;
    },
    { name, content, type },
  );
  await page.dispatchEvent(selector, 'dragover', { dataTransfer: transfer });
  await page.dispatchEvent(selector, 'drop', { dataTransfer: transfer });
}

test.describe('unit converters read values typed with their units', () => {
  test('a unit converts into the From unit, and says how it was read', async ({ page }) => {
    await open(page, 'length-converter');
    const value = page.getByLabel('Value');
    await expect(value).toHaveAttribute('inputmode', 'text');
    await expect(value).toHaveAccessibleDescription(/a value with its own unit, such as 5 ft 3 in/);

    await value.fill("5'3\"");
    await expect(page.getByText('Read as 5 ft 3 in = 1.6002 m.')).toBeVisible();
    await expect(page.getByLabel('Length converter result')).toContainText('63 in');

    // Changing From reads the same text into the new unit.
    await page.getByLabel('From').selectOption('cm');
    await expect(page.getByText('Read as 5 ft 3 in = 160.02 cm.')).toBeVisible();
    await expect(page.getByLabel('Length converter result')).toContainText('63 in');
    await expect(value).toHaveValue("5'3\"");
  });

  test('an unknown unit says which units the converter knows', async ({ page }) => {
    await open(page, 'length-converter');
    await page.getByLabel('Value').fill('5 furlongs');
    await expect(page.getByText('Unknown unit “furlongs”. Units here: mm, cm, m, km, in, ft, yd, mi, nmi.')).toBeVisible();
    // The specific message replaces the generic one.
    await expect(page.getByText('Value must be a number')).toHaveCount(0);
    await expect(page.getByLabel('Value')).toHaveAccessibleDescription(/Unknown unit “furlongs”/);
  });

  test('temperatures convert through their zero points', async ({ page }) => {
    await open(page, 'temperature-converter');
    await page.getByLabel('Value').fill('98.6 °F');
    await expect(page.getByText('Read as 98.6 °F = 37 °C.')).toBeVisible();
    await expect(page.getByLabel('Temperature converter result')).toContainText('310.15 K');
  });
});

test.describe('text files', () => {
  test('a text file dropped on the input fills it, with Undo', async ({ page }) => {
    await open(page, 'json-formatter');
    const input = page.getByRole('textbox', { name: 'Input', exact: true });
    await input.fill('{"mine": true}');
    await dropFile(page, 'textarea.input', 'data.json', '{"dropped":1}', 'application/json');
    await expect(input).toHaveValue('{"dropped":1}');
    await expect(page.getByLabel('JSON formatter result')).toContainText('"dropped": 1');
    await expect(page.getByRole('status').filter({ hasText: 'Opened data.json.' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(input).toHaveValue('{"mine": true}');
    expect(page.url()).toMatch(/\/json-formatter$/);
  });

  test('"Open file…" reads a file chosen from the device', async ({ page }) => {
    await open(page, 'csv-to-json');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open file…' }).click();
    await (await chooser).setFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from('name,city\nAda,London\n') });
    await expect(page.locator('textarea')).toHaveValue('name,city\nAda,London\n');
    await expect(page.getByLabel('CSV to JSON result')).toContainText('"city": "London"');
  });

  test('a file that is not text is refused with a pointer to Unsent', async ({ page }) => {
    await open(page, 'json-formatter');
    await dropFile(page, 'textarea.input', 'photo.png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0xfe, 0x00, 0xc3], 'image/png');
    await expect(page.getByRole('alert')).toContainText('photo.png is not UTF-8 text');
    await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('');
  });

  test('a file dropped elsewhere on the page does not open in place of it', async ({ page }) => {
    await open(page, 'json-formatter');
    await page.getByRole('textbox', { name: 'Input', exact: true }).fill('{"keep": 1}');
    await dropFile(page, 'h1', 'other.txt', 'x');
    expect(page.url()).toMatch(/\/json-formatter$/);
    const prevented = await page.evaluate(() => {
      const t = new DataTransfer();
      t.items.add(new File(['x'], 'x.txt'));
      const e = new DragEvent('drop', { dataTransfer: t, bubbles: true, cancelable: true });
      document.querySelector('h1')!.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect(prevented).toBe(true);
    await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('{"keep": 1}');
  });

  test('the workflow builder takes dropped files too', async ({ page }) => {
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'CSV → JSON' }).click();
    await dropFile(page, 'textarea.input', 'list.csv', 'id;name\n7;Lin');
    await expect(page.getByLabel('Workflow input')).toHaveValue('id;name\n7;Lin');
    await expect(page.getByLabel('Result of step 2')).toContainText('"name": "Lin"');
  });
});

test.describe('Undo', () => {
  test('Clear and Try an example can be undone, until the input changes again', async ({ page }) => {
    await open(page, 'json-formatter');
    const input = page.getByRole('textbox', { name: 'Input', exact: true });
    await input.fill('{"mine": true}');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'Input cleared.' })).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(input).toHaveValue('{"mine": true}');

    await page.getByRole('button', { name: 'Try an example' }).click();
    await expect(page.getByText('Replaced with the example.')).toBeVisible();
    // Typing withdraws the offer: Undo never throws away what was typed after it.
    await input.press('End');
    await input.type(' ');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);

    // Nothing lost, nothing offered: an example into an empty box.
    await input.fill('');
    await page.getByRole('button', { name: 'Try an example' }).click();
    await expect(input).not.toHaveValue('');
    await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);
  });

  test('deleting a saved workflow or removing a favourite can be undone exactly', async ({ page }) => {
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'JSON → CSV' }).click();
    await page.getByRole('button', { name: 'Save to library' }).click();
    await expect(page.getByText('Saved “JSON → CSV”')).toBeVisible();
    await open(page, 'hash-generator');
    await page.getByRole('button', { name: 'Add to favourites' }).click();
    await expect(page.getByRole('button', { name: 'Favourite' })).toBeVisible();
    // The star shows at once and the library is written to IndexedDB just after (storage.ts, commit):
    // wait until it is kept, or leaving the page can cut the write short on a slow machine.
    await expect.poll(() => page.evaluate(() => new Promise<string[]>((resolve) => {
      const req = indexedDB.open('everyday-tools');
      req.onsuccess = () => {
        const get = req.result.transaction('settings').objectStore('settings').get('favourites');
        get.onsuccess = () => { resolve(get.result ?? []); req.result.close(); };
        get.onerror = () => resolve([]);
      };
      req.onerror = () => resolve([]);
    }))).toHaveLength(1);

    await open(page, 'library');
    const saved = page.getByRole('region', { name: 'Saved workflows' });
    await expect(saved.getByRole('link', { name: 'JSON → CSV' })).toBeVisible();
    const savedText = await saved.innerText();
    await page.getByRole('button', { name: 'Delete JSON → CSV' }).click();
    await expect(saved).toContainText('None yet');
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeFocused();
    await undo.click();
    // The same record, down to its saved time.
    await expect.poll(() => saved.innerText()).toBe(savedText);

    await page.getByRole('button', { name: 'Remove Hash generator from favourites' }).click();
    await expect(page.getByText('Removed Hash generator from favourites.')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('region', { name: 'Favourite tools' }).getByRole('link', { name: 'Hash generator' })).toBeVisible();

    // Undo really put it back: it survives a reload.
    await page.reload();
    await expect(page.getByRole('link', { name: 'JSON → CSV' })).toBeVisible();
  });
});

test.describe('inserting a workflow step between others', () => {
  test('a step goes where chosen, and only tools that fit there are offered', async ({ page }) => {
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'JSON → CSV' }).click();
    const where = page.getByLabel('Where');
    await expect(where.locator('option')).toHaveText(['At the end', 'At the start, before step 1', 'Between step 1 and step 2']);

    // Between JSON to table and Table to CSV: it must take a table and give a table.
    await where.selectOption({ label: 'Between step 1 and step 2' });
    const tools = page.getByLabel('Tools that accept a table');
    const offered = await tools.locator('option').allTextContents();
    expect(offered).toContain('Filter and sort a table');
    expect(offered).not.toContain('Table to CSV');
    await tools.selectOption({ label: 'Filter and sort a table' });
    await page.getByRole('button', { name: 'Add step' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Added step 2: Filter and sort a table. The steps after it moved down one.' })).toBeVisible();
    await expect(page.getByLabel('Tool for step 2')).toHaveValue('data.table-query');
    await expect(page.getByLabel('Tool for step 3')).toHaveValue('data.table-to-csv');
    await expect(page.getByLabel('Result of step 3')).toContainText('id,name,score');
    // Back to the end for the next step.
    await expect(where).toHaveValue('end');
  });

  test('says so when nothing fits: nothing can go before a generator', async ({ page }) => {
    await open(page, 'workflow');
    await page.getByLabel('Tools that accept text').selectOption({ label: 'UUID generator' });
    await page.getByRole('button', { name: 'Add step' }).click();
    await page.getByLabel('Where').selectOption({ label: 'At the start, before step 1' });
    await expect(page.getByText('No tool fits before step 1.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add step' })).toHaveCount(0);
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the Undo offer, unit notes and the Where choice meet WCAG 2.2 AA (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, 'json-formatter');
    await page.getByRole('textbox', { name: 'Input', exact: true }).fill('{"a": 1}');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
    await expectAccessible(page);
    await open(page, 'length-converter');
    await page.getByLabel('Value').fill('5 furlongs');
    await expectAccessible(page);
    await open(page, 'workflow');
    await page.getByRole('button', { name: 'JSON → CSV' }).click();
    await expectAccessible(page);
  });
}
