import { expect, test, type Page } from '@playwright/test';

// Handoffs between the family's apps (src/family/handoff.ts). The test build sets the family's origin
// to this server, so the buttons show; Unsent's side is played by a page of the same origin.

/** In `page`, ask on `channel` for the file handed over under `token`, as the receiving app does. */
const askFor = (page: Page, channel: string, token: string) =>
  page.evaluate(
    ([channel, token]: [string, string]) =>
      new Promise<{ name: string; type: string; text: string } | null>((resolve) => {
        const ch = new BroadcastChannel(channel);
        const timer = setTimeout(() => resolve(null), 5000);
        ch.onmessage = async ({ data }) => {
          if (data?.token !== token) return;
          clearTimeout(timer);
          resolve({ name: data.name ?? data.file.name, type: data.file.type, text: await data.file.text() });
        };
        ch.postMessage({ want: token });
      }),
    [channel, token] as [string, string],
  );

test('a file handed over by Unsent fills the text box, and the address forgets the token', async ({ page, context }) => {
  const unsent = await context.newPage();
  await unsent.goto('./');
  await unsent.evaluate(() => {
    const ch = new BroadcastChannel('unsaid-tabs');
    ch.onmessage = ({ data }) => {
      if (data?.want === 'token-123456') ch.postMessage({ token: 'token-123456', file: new File(['{"id":"00123"}'], 'people.json', { type: 'application/json' }), name: 'people.json' });
    };
  });
  await page.goto('json-formatter#receive=token-123456');
  await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveValue('{"id":"00123"}');
  await expect(page.getByLabel('JSON formatter result')).toContainText('"id": "00123"');
  expect(new URL(page.url()).hash).toBe('');
});

test('a handoff that never arrives says so', async ({ page }) => {
  await page.goto('csv-viewer#receive=token-nobody-sends');
  await expect(page.getByText('The file couldn’t be brought over from Unsent')).toBeVisible({ timeout: 10_000 });
});

test('a workflow’s JSON opens in Unsent as a .json file', async ({ page, context }) => {
  await page.goto('csv-to-json');
  await page.getByRole('textbox', { name: 'CSV', exact: true }).fill('id,name\n00123,Ada');
  const send = page.getByRole('button', { name: 'Open in Unsent' });
  await expect(send).toBeVisible();
  const [tab] = await Promise.all([context.waitForEvent('page'), send.click()]);
  const token = /^http:\/\/localhost:4173\/unsent\/#receive=([\w-]+)$/.exec(tab.url())?.[1];
  expect(token).toBeTruthy();
  const got = await askFor(tab, 'unsent-tabs', token!);
  expect(got?.name).toBe('csv-to-json.json');
  expect(got?.type).toBe('application/json');
  expect(JSON.parse(got!.text)).toEqual([{ id: '00123', name: 'Ada' }]);
});

test('a summary offers no handoff; a text tool offers Plumb but not Unsent', async ({ page }) => {
  await page.goto('word-counter');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('one two three');
  await expect(page.getByRole('button', { name: 'Copy all' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Open in / })).toHaveCount(0);
  await page.goto('case-converter');
  await page.getByRole('textbox', { name: 'Input', exact: true }).fill('Hello world');
  await expect(page.getByRole('button', { name: 'Open in Plumb' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open in Unsent' })).toHaveCount(0);
});

test('a result opens in Plumb, to keep and save as a file', async ({ page, context }) => {
  await page.goto('csv-to-json');
  await page.getByRole('textbox', { name: 'CSV', exact: true }).fill('id,name\n00123,Ada');
  const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open in Plumb' }).click()]);
  const token = /^http:\/\/localhost:4173\/plumb\/#\/\?receive=([\w-]+)$/.exec(tab.url())?.[1];
  expect(token).toBeTruthy();
  const got = await askFor(tab, 'plumb-tabs', token!);
  expect(got?.name).toBe('csv-to-json.json');
  expect(JSON.parse(got!.text)).toEqual([{ id: '00123', name: 'Ada' }]);
});

test('the library says clearing the shared site’s data removes what all four apps keep', async ({ page }) => {
  await page.goto('library');
  await expect(page.getByTestId('shared-site-note')).toContainText('Unsaid shares its web address with Unsent, Intact and Plumb');
});

test('the footer links to Instruments, the page of all the apps', async ({ page }) => {
  await page.goto('./');
  const link = page.locator('.site-footer').getByRole('link', { name: 'Instruments, all apps by Bowo Prasetyo' });
  await expect(link).toHaveAttribute('href', 'https://bowo-prasetyo.github.io/projects/');
  await expect(link.locator('svg')).toHaveAttribute('aria-hidden', 'true');
});

test('the link to Instruments follows the reader\'s language', async ({ page }) => {
  const link = page.locator('.site-footer a.instruments');
  for (const [path, href] of [
    ['./', 'https://bowo-prasetyo.github.io/projects/'],
    ['id/', 'https://bowo-prasetyo.github.io/projects/id/'],
    ['ja/', 'https://bowo-prasetyo.github.io/projects/ja/'],
  ] as const) {
    await page.goto(path);
    await expect(link, path).toHaveAttribute('href', href);
  }
  // Choosing a language on an English page changes it without a reload.
  await page.goto('./');
  await page.locator('.language-menu select').selectOption('ja');
  await expect(link).toHaveAttribute('href', 'https://bowo-prasetyo.github.io/projects/ja/');
});
