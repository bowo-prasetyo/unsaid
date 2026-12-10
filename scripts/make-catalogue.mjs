/**
 * Writes src/tools/catalogue.json: every tool's catalogue entry (id, slug,
 * category, title, summary, input and output types), in catalogue
 * order, followed by the recipes (ready-made workflows). The page bundle carries this instead of every tool's full
 * definition (docs/SPEC.md §5.5). Also writes src/tools/keywords.json, the
 * search keywords by id, which load the first time someone searches, and
 * src/tools/recipe-texts.json, each recipe's about, example and input label by
 * id, which load with the recipe page.
 *
 *   node scripts/make-catalogue.mjs          write it
 *   node scripts/make-catalogue.mjs --check  fail if it is out of date
 *
 * src/core/catalogue.test.ts fails while the file is out of date.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const PATH = new URL('../src/tools/catalogue.json', import.meta.url);
const KEYWORDS = new URL('../src/tools/keywords.json', import.meta.url);
const RECIPE_TEXTS = new URL('../src/tools/recipe-texts.json', import.meta.url);
const { module: tools } = await runnerImport('./src/tools/index.ts', { configFile: false, logLevel: 'error' });
const { module: recipes } = await runnerImport('./src/tools/recipe-entries.ts', { configFile: false, logLevel: 'error' });
const files = recipes.catalogueFiles();
const json = `${JSON.stringify(files.catalogue, null, 1)}\n`;
const keywords = `${JSON.stringify(files.keywords, null, 1)}\n`;
const recipeTexts = `${JSON.stringify(files.recipeTexts, null, 1)}\n`;
const current = (url, text) => existsSync(url) && readFileSync(url, 'utf8') === text;

if (process.argv.includes('--check')) {
  if (!current(PATH, json) || !current(KEYWORDS, keywords) || !current(RECIPE_TEXTS, recipeTexts)) {
    console.error('src/tools/catalogue.json, keywords.json or recipe-texts.json is out of date. Run: node scripts/make-catalogue.mjs');
    process.exit(1);
  }
  console.log('The catalogue is up to date.');
} else {
  writeFileSync(PATH, json);
  writeFileSync(KEYWORDS, keywords);
  writeFileSync(RECIPE_TEXTS, recipeTexts);
  console.log(`Wrote src/tools/catalogue.json (${tools.TOOLS.length} tools and ${recipes.RECIPES_COUNT} recipes).`);
}
