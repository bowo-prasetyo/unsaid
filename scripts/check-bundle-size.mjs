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
 * - Tool page: those, the tool page's code, the tool's category
 *   definitions and the tool's own about and example (assets/texts-…/<slug>.json).
 *   Checked for every tool, shown by category; the largest must stay within
 *   the budget.
 * - Recipe page: those and the recipe page's code. The definitions of the
 *   recipe's tools load after it is interactive, to run it. Checked for every recipe.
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

// Every kind of page has the same budget: the home page is not special, and tool pages are where most visitors arrive. Recipe pages
// had more while they waited for the definitions of every category their steps use; they no longer do.
export const BUDGETS = { home: 110 * 1024, tool: 110 * 1024, recipe: 110 * 1024 };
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
const categories = [...new Set(catalogue.filter((e) => !e.recipe).map((e) => e.category))];
const definitions = (category) => chunkOf(`src/tools/${category}.ts`);

const toolPage = chunkOf('src/ui/ToolPage.tsx');
const recipePage = chunkOf('src/ui/RecipePage.tsx');

// Each tool's about and example, which its page fetches (vite.config.ts). None of them may be left in the code.
const textDir = readdirSync(join(dir, 'assets')).find((f) => /^texts-\w+$/.test(f));
if (!textDir) throw new Error('No assets/texts-…/ folder in the build');
const toolText = (slug) => (existsSync(join(dir, 'assets', textDir, `${slug}.json`)) ? gz(`assets/${textDir}/${slug}.json`) : 0);
// The chunks with tool definitions: the pages' and the isolated worker's (a recipe's words may repeat a tool's, so not every chunk).
const definitionChunks = files.filter((f) => sourcesOf.get(f)?.some((src) => categories.some((c) => src === `src/tools/${c}.ts`)));
const textCopies = [];
for (const f of readdirSync(join(dir, 'assets', textDir))) {
  const { about } = JSON.parse(readFileSync(join(dir, 'assets', textDir, f), 'utf8'));
  // A stretch of plain words, which minifying leaves as it is.
  const words = about?.match(/[\w ,]{24,}/)?.[0];
  for (const file of definitionChunks) if (words && code.get(file).includes(words)) textCopies.push(`${file} still has the about of ${f.replace(/\.json$/, '')}`);
}

const tools = catalogue.filter((e) => !e.recipe);
const largest = (list) => list.reduce((a, b) => (b.size > a.size ? b : a));
const pages = {
  home: [{ name: 'home', size: size(home) }],
  tool: categories.map((c) => {
    const base = size(closure([...entry, toolPage, definitions(c)]));
    const worst = largest(tools.filter((e) => e.category === c).map((e) => ({ name: e.slug, size: base + toolText(e.slug) })));
    return { name: `${c} (${worst.name})`, size: worst.size };
  }),
  recipe: catalogue.filter((e) => e.recipe).map((e) => ({ name: e.slug, size: size(closure([...entry, recipePage])) })),
};

const failures = [...textCopies];
const titles = { home: 'Home page', tool: 'Tool pages, by category', recipe: 'Recipe pages' };
for (const [kind, list] of Object.entries(pages)) {
  const worst = largest(list);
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
