/**
 * Writes src/locales/tools/en.json: the English of every message written where it is used, for
 * translators (src/i18n/toolMessages.ts): the tools' and recipes' names, help and settings, the
 * categories, the words in data files (links to Unsent's pages, the licences list), and every
 * tm() and tmn() in the code. Translations go in src/locales/tools/<lang>.json.
 *
 *   node scripts/make-messages.mjs          write it
 *   node scripts/make-messages.mjs --check  fail if it is out of date
 *
 * src/i18n/i18n.test.ts fails while the file is out of date.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';

const PATH = new URL('../src/locales/tools/en.json', import.meta.url);
const opts = { configFile: false, logLevel: 'error' };
const { module: tools } = await runnerImport('./src/tools/index.ts', opts);
const { module: recipes } = await runnerImport('./src/tools/recipe-entries.ts', opts);
const { module: registry } = await runnerImport('./src/core/registry.ts', opts);
const { module: messages } = await runnerImport('./src/i18n/toolMessages.ts', opts);

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
const sources = Object.fromEntries(files('src').map((f) => [f, readFileSync(f, 'utf8')]));
const { module: toolText } = await runnerImport('./src/i18n/toolText.ts', opts);
const json5 = (path) => JSON.parse(readFileSync(path, 'utf8'));
// Words kept in data files: the links to Unsent's pages (src/ui/sister.tsx) and what each
// component on the licences page is used for (src/ui/LicencesPage.tsx).
const data = [
  ...Object.entries(json5('src/ui/sister-links.json').links).flatMap(([slug, link]) => [
    [`sisterLinks.${slug}.title`, link.title, 'sister-links.json'],
    ...(link.does ? [[`sisterLinks.${slug}.does`, link.does, 'sister-links.json']] : []),
  ]),
  ...json5('src/legal/thirdParty.json').map((c) => [`licenceList.${toolText.optionKey(c.name)}.usedFor`, c.usedFor, 'thirdParty.json']),
];
const catalog = messages.toolMessages(tools.TOOLS, recipes.catalogueEntries(), registry.CATEGORIES, sources, data);
const json = `${JSON.stringify(catalog, null, 2)}\n`;

if (process.argv.includes('--check')) {
  if (!existsSync(PATH) || readFileSync(PATH, 'utf8') !== json) {
    console.error('src/locales/tools/en.json is out of date. Run: node scripts/make-messages.mjs');
    process.exit(1);
  }
  console.log('The tools’ messages are up to date.');
} else {
  writeFileSync(PATH, json);
  const count = (node) => Object.values(node).reduce((n, v) => n + (typeof v === 'string' ? 1 : count(v)), 0);
  console.log(`Wrote src/locales/tools/en.json (${count(catalog)} messages).`);
}
