/**
 * Performance budget (docs/SPEC.md §8). Run after `npm run build`:
 *
 *   node scripts/check-bundle-size.mjs [dist]
 *
 * Budgets are per kind of page, for the JavaScript a page loads before it is
 * interactive, gzipped: its entry script and everything that must load
 * before it hydrates (src/main.tsx), following the static imports between
 * chunks. Most visitors arrive from a search on a tool page, so that is the
 * page that matters most.
 *
 * - Home page: the entry script and the modules it preloads.
 * - Tool page: those, the tool page's code and the tool's category
 *   definitions. Checked for every category; the largest must stay within
 *   the budget.
 * - Recipe page: those, the recipe page's code and the categories of the
 *   recipe's steps. Checked for every recipe.
 * - Every other chunk (tool implementations, libraries, other pages, loaded
 *   when needed) must stay within CHUNK_BUDGET on its own.
 *
 * What a tool runs (its implementation, src/tools/impl/) loads the first
 * time it runs, after the page is interactive, so it is not counted here;
 * the chunk budget bounds it.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

// Home and tool pages share one budget: the home page is not special, and tool pages are where most visitors arrive. Recipe pages
// load the definitions of every category their steps use (up to three), so they get more.
export const BUDGETS = { home: 110 * 1024, tool: 110 * 1024, recipe: 120 * 1024 };
export const CHUNK_BUDGET = 60 * 1024;

const dir = process.argv[2] ?? 'dist';
const gz = (file) => gzipSync(readFileSync(join(dir, file)), { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

const files = readdirSync(join(dir, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => `assets/${f}`);
const code = new Map(files.map((f) => [f, readFileSync(join(dir, f), 'utf8')]));

/** The chunks a chunk imports statically (`import … from "./x.js"`, `import "./x.js"`). */
const imports = (file) => [...code.get(file).matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([\w.-]+\.js)["']/g)].map((m) => `assets/${m[1]}`);

/** A set of chunks with everything they import, directly or not. */
function closure(start) {
  const seen = new Set();
  const todo = [...start];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || !code.has(f)) continue;
    seen.add(f);
    todo.push(...imports(f));
  }
  return seen;
}

const html = readFileSync(join(dir, 'index.html'), 'utf8');
const entry = [...html.matchAll(/<(?:script[^>]+src|link[^>]+rel="modulepreload"[^>]+href)="[^"]*?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
if (entry.length === 0) throw new Error('No scripts found in index.html');
const home = closure(entry);

/** The page's chunk that holds a source module, found through the source maps: of the chunks that hold it, the one the page's own code imports (not the isolated worker's copy). */
const sourcesOf = new Map(
  files.filter((f) => existsSync(join(dir, `${f}.map`))).map((f) => [f, JSON.parse(readFileSync(join(dir, `${f}.map`), 'utf8')).sources.map((s) => s.replace(/^(\.\.\/)+/, ''))]),
);
function chunkOf(source) {
  const found = files.filter((f) => sourcesOf.get(f)?.includes(source) && [...closure([f])].some((c) => home.has(c)));
  if (found.length !== 1) throw new Error(`Expected one page chunk with ${source}, found ${found.length}: ${found.join(', ')}`);
  return found[0];
}

const size = (set) => [...set].reduce((n, f) => n + gz(f), 0);
const catalogue = JSON.parse(readFileSync('src/tools/catalogue.json', 'utf8'));
const categoryOf = new Map(catalogue.map((e) => [e.id, e.category]));
const categories = [...new Set(catalogue.filter((e) => !e.recipe).map((e) => e.category))];
const definitions = (category) => chunkOf(`src/tools/${category}.ts`);

const toolPage = chunkOf('src/ui/ToolPage.tsx');
const recipePage = chunkOf('src/ui/RecipePage.tsx');
const pages = {
  home: [{ name: 'home', size: size(home) }],
  tool: categories.map((c) => ({ name: c, size: size(closure([...entry, toolPage, definitions(c)])) })),
  recipe: catalogue
    .filter((e) => e.recipe)
    .map((e) => ({ name: e.slug, size: size(closure([...entry, recipePage, ...new Set(e.recipe.steps.map((s) => definitions(categoryOf.get(s.tool))))])) })),
};

const failures = [];
const titles = { home: 'Home page', tool: 'Tool pages, by category', recipe: 'Recipe pages' };
for (const [kind, list] of Object.entries(pages)) {
  const worst = list.reduce((a, b) => (b.size > a.size ? b : a));
  console.log(`${titles[kind]}: up to ${kb(worst.size)} gzipped before interactive (budget ${kb(BUDGETS[kind])})`);
  if (list.length > 1) for (const p of [...list].sort((a, b) => b.size - a.size)) console.log(`  ${p.name}  ${kb(p.size)}`);
  for (const p of list) if (p.size > BUDGETS[kind]) failures.push(`${kind === 'home' ? 'the home page' : `the ${p.name} ${kind} page`} loads ${kb(p.size)} before it is interactive, over the ${kb(BUDGETS[kind])} budget`);
}

const chunks = files
  .filter((f) => !home.has(f))
  .map((f) => ({ file: f, size: gz(f) }))
  .sort((a, b) => b.size - a.size);
console.log(`Chunks loaded when needed (budget ${kb(CHUNK_BUDGET)} each), largest first:`);
for (const c of chunks.slice(0, 12)) console.log(`  ${c.file}  ${kb(c.size)}`);
if (chunks.length > 12) console.log(`  … and ${chunks.length - 12} more`);
for (const c of chunks) if (c.size > CHUNK_BUDGET) failures.push(`${c.file} is ${kb(c.size)}, over the ${kb(CHUNK_BUDGET)} budget`);

if (failures.length) {
  console.error(`\nOver budget:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
