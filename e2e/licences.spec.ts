import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { listedPackages } from '../scripts/make-third-party-notices.mjs';

const root = new URL('../', import.meta.url);
const REACT = JSON.parse(readFileSync(new URL('node_modules/react/package.json', root), 'utf8')).version as string;

test('the Licences page lists the bundled software and serves the full texts', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Licences' }).click();
  await expect(page).toHaveURL(/\/unsaid\/licences$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Licences');
  await expect(page.getByRole('row', { name: new RegExp(`^React ${REACT.replace(/\./g, '\\.')} MIT`) })).toBeVisible();

  const notices = await page.request.get('third-party-notices.txt');
  expect(notices.ok()).toBe(true);
  expect(await notices.text()).toBe(readFileSync(new URL('THIRD_PARTY_NOTICES.md', root), 'utf8'));
});

test('the US spelling works too', async ({ page }) => {
  await page.goto('licenses');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Licences');
});

test('every npm package in the build is listed in the notices', () => {
  const bundled = new Set<string>();
  for (const f of readdirSync(new URL('dist/assets/', root)).filter((f) => f.endsWith('.map'))) {
    const map = JSON.parse(readFileSync(new URL(`dist/assets/${f}`, root), 'utf8')) as { sources: string[] };
    for (const s of map.sources) {
      const at = s.lastIndexOf('node_modules/');
      if (at < 0) continue;
      const [a, b] = s.slice(at + 'node_modules/'.length).split('/');
      bundled.add(a!.startsWith('@') ? `${a}/${b}` : a!);
    }
  }
  expect(bundled.size).toBeGreaterThan(0);
  const listed = new Set(listedPackages());
  expect([...bundled].filter((p) => !listed.has(p)), 'missing from scripts/make-third-party-notices.mjs').toEqual([]);
});
