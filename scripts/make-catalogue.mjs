/**
 * Writes src/tools/catalogue.json: every tool's catalogue entry (id, slug,
 * category, title, summary, keywords, input and output types), in catalogue
 * order, followed by the recipes (ready-made workflows). The page bundle carries this instead of every tool's full
 * definition (docs/SPEC.md §5.5).
 *
 *   node scripts/make-catalogue.mjs          write it
 *   node scripts/make-catalogue.mjs --check  fail if it is out of date
 *
 * src/core/catalogue.test.ts fails while the file is out of date.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const PATH = new URL('../src/tools/catalogue.json', import.meta.url);
const { module: tools } = await runnerImport('./src/tools/index.ts', { configFile: false, logLevel: 'error' });
const { module: recipes } = await runnerImport('./src/tools/recipe-entries.ts', { configFile: false, logLevel: 'error' });
const json = `${JSON.stringify(recipes.catalogueEntries(), null, 1)}\n`;

if (process.argv.includes('--check')) {
  if (!existsSync(PATH) || readFileSync(PATH, 'utf8') !== json) {
    console.error('src/tools/catalogue.json is out of date. Run: node scripts/make-catalogue.mjs');
    process.exit(1);
  }
  console.log('The catalogue is up to date.');
} else {
  writeFileSync(PATH, json);
  console.log(`Wrote src/tools/catalogue.json (${tools.TOOLS.length} tools and ${recipes.RECIPES_COUNT} recipes).`);
}
