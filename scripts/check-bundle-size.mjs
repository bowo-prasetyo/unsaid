/**
 * Performance budget (docs/SPEC.md §8). Run after `npm run build`:
 *
 *   node scripts/check-bundle-size.mjs [dist]
 *
 * - Initial JavaScript: what every page loads before it is interactive (the
 *   entry script and the modules it preloads), gzipped, must stay within
 *   INITIAL_BUDGET. Tool code that is not needed by every page belongs in a
 *   lazily loaded chunk (a dynamic import in the tool's run function).
 * - Every other chunk, gzipped, must stay within CHUNK_BUDGET.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

export const INITIAL_BUDGET = 100 * 1024;
export const CHUNK_BUDGET = 60 * 1024;

const dir = process.argv[2] ?? 'dist';
const gz = (file) => gzipSync(readFileSync(join(dir, file)), { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;

const html = readFileSync(join(dir, 'index.html'), 'utf8');
const initial = [...html.matchAll(/<(?:script[^>]+src|link[^>]+rel="modulepreload"[^>]+href)="[^"]*?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
if (initial.length === 0) throw new Error('No scripts found in index.html');
const initialSize = initial.reduce((sum, f) => sum + gz(f), 0);

const chunks = readdirSync(join(dir, 'assets'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => `assets/${f}`)
  .filter((f) => !initial.includes(f))
  .map((f) => ({ file: f, size: gz(f) }))
  .sort((a, b) => b.size - a.size);

console.log(`Initial JavaScript: ${kb(initialSize)} gzipped (budget ${kb(INITIAL_BUDGET)})`);
for (const f of initial) console.log(`  ${f}  ${kb(gz(f))}`);
console.log(`Lazy chunks (budget ${kb(CHUNK_BUDGET)} each):`);
for (const c of chunks) console.log(`  ${c.file}  ${kb(c.size)}`);

const failures = [];
if (initialSize > INITIAL_BUDGET) failures.push(`initial JavaScript is ${kb(initialSize)}, over the ${kb(INITIAL_BUDGET)} budget`);
for (const c of chunks) if (c.size > CHUNK_BUDGET) failures.push(`${c.file} is ${kb(c.size)}, over the ${kb(CHUNK_BUDGET)} budget`);
if (failures.length) {
  console.error(`\nOver budget:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
