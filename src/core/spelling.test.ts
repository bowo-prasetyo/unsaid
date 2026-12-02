/**
 * British spelling in everything people read, as in Unsent (docs/BRAND.md,
 * "Spelling"). Slugs and search keywords keep the American forms people
 * search for (/color-converter, "color picker"), examples and defaults are
 * data, and code is not copy, so those are not checked.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOOLS } from '../tools';
import { RECIPES } from '../tools/recipes';
import { CATEGORIES } from './registry';

/** American forms with a British counterpart in the copy. `catalog[` and `<catalog>` are XML, not words. */
const AMERICAN = new RegExp(
  '\\b(' +
    [
      'color(?:s|ed|ing|ful)?',
      'favor(?:s|ed|ite|ites|able)?',
      'behavior(?:s|al)?',
      'cent(?:er|ers|ered)',
      'grays?',
      '(?:kilo|centi|milli)?meters?',
      '(?:milli)?liters?',
      'catalogs?(?![[\\]<>])',
      'cancel(?:ed|ing)',
      'label(?:ed|ing)',
      'model(?:ed|ing)',
      'analyz(?:e|es|ed|ing)',
      '(?:alphabet|apolog|author|capital|categor|custom|emphas|initial|maxim|minim|normal|optim|organ|prior|real|recogn|sanit|serial|special|standard|summar|synchron|util|visual)iz(?:e|es|ed|ing|ation|ations)',
    ].join('|') +
    ')\\b',
  'i',
);

const americanIn = (texts: Iterable<string>) => [...texts].filter((t) => AMERICAN.test(t)).map((t) => `${t.match(AMERICAN)![0]}: ${t.slice(0, 120)}`);

/** Every string in a definition, except the fields that are data or search terms. */
const DATA_KEYS = new Set(['id', 'slug', 'key', 'keywords', 'example', 'default', 'value', 'steps', 'tool', 'category']);
function* copyOf(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value;
  else if (Array.isArray(value)) for (const v of value) yield* copyOf(v);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) if (!DATA_KEYS.has(k)) yield* copyOf(v);
}

const ROOT = join(import.meta.dirname, '../..');
const filesIn = (dir: string, ext: RegExp): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name), ext) : ext.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []));

/** Text people read in UI source: JSX text, and string literals with a space in them (sentences, not identifiers). */
function* uiCopy(source: string): Generator<string> {
  for (const m of source.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) yield m[1]!;
  for (const m of source.matchAll(/'([^'\n]* [^'\n]*)'|"([^"\n]* [^"\n]*)"|`([^`]* [^`]*)`/g)) yield (m[1] ?? m[2] ?? m[3])!;
}

/** Prose in a Markdown file: no code, URLs or link targets. */
const prose = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/<[^>]+>/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .split('\n');

describe('spelling', () => {
  it('is British in tool and workflow definitions and category names', () => {
    expect(americanIn(copyOf([...TOOLS, ...RECIPES, ...CATEGORIES]))).toEqual([]);
  });

  it('is British in the UI, the page description and the social image', () => {
    const files = [...filesIn('src/ui', /\.tsx?$/), 'index.html'];
    const found = files.flatMap((f) => americanIn(uiCopy(readFileSync(join(ROOT, f), 'utf8'))).map((t) => `${f}: ${t}`));
    // The social image's words are the HTML text in the script that draws it; the rest of the script is code.
    const script = 'scripts/make-brand-assets.ts';
    const imageText = [...readFileSync(join(ROOT, script), 'utf8').matchAll(/<(?:h\d|p|span|div|strong|em)\b[^<>]*>([^<>]+)</g)].map((m) => m[1]!.replace(/\$\{[^}]*(?:\}|$)/g, ''));
    expect([...found, ...americanIn(imageText).map((t) => `${script}: ${t}`)]).toEqual([]);
  });

  it('is British in the README and docs', () => {
    const files = ['README.md', ...filesIn('docs', /\.md$/)];
    expect(files.flatMap((f) => americanIn(prose(readFileSync(join(ROOT, f), 'utf8'))).map((t) => `${f}: ${t}`))).toEqual([]);
  });

  it('catches what it is meant to catch', () => {
    expect(americanIn(['Color converter', 'Base colors', 'Capitalize each word', 'favorite tools', '5 kilometers', 'is sanitized'])).toHaveLength(6);
    expect(americanIn(['Colour converter', 'resize images', 'parameter', 'catalog[*].book[*]', '<catalog>', 'size', 'citizen'])).toEqual([]);
  });
});
