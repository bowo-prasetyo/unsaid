// The English of every message written where it is used (see tm in i18n.ts and toolText.ts), as
// the catalog src/locales/tools/en.json that translators work from: what the tool definitions,
// recipes and categories say, and every tm('key', 'English') and tmn('key', 'one', 'other', n) in
// the code. scripts/make-messages.mjs writes the file; i18n.test.ts fails while it is out of date.
import type { Category } from '../core/registry';
import type { FullCatalogueEntry } from '../tools/recipe-entries';
import type { AnyTool } from '../core/types';
import { optionKey } from './toolText';

type Messages = { [key: string]: string | Messages };

function put(into: Messages, key: string, english: string, where: string) {
  const parts = key.split('.');
  let node = into;
  for (const part of parts.slice(0, -1)) {
    const next = node[part];
    if (typeof next === 'string') throw new Error(`${where}: ${key} is inside the message ${part}`);
    node = (node[part] ??= {}) as Messages;
  }
  const last = parts[parts.length - 1]!;
  const was = node[last];
  if (typeof was === 'object') throw new Error(`${where}: ${key} has messages inside it`);
  if (was !== undefined && was !== english) throw new Error(`${where}: ${key} is “${was}” elsewhere and “${english}” here`);
  node[last] = english;
}

/** The string literals of a call's arguments, from `src` at `at` (just after the "("): [values], or null when one isn't a plain literal. */
function literals(src: string, at: number, count: number): string[] | null {
  const out: string[] = [];
  let i = at;
  while (out.length < count) {
    while (/\s/.test(src[i]!)) i++;
    const q = src[i];
    if (q !== "'" && q !== '"' && q !== '`') return null;
    let s = '';
    for (i++; src[i] !== q; i++) {
      if (src[i] === '\\') {
        i++;
        const c = src[i]!;
        s += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'u' ? String.fromCharCode(parseInt(src.slice(i + 1, (i += 4) + 1), 16)) : c;
      } else if (q === '`' && src[i] === '$' && src[i + 1] === '{') return null;
      else s += src[i];
      if (i >= src.length) return null;
    }
    i++;
    out.push(s);
    while (/\s/.test(src[i]!)) i++;
    if (out.length < count) {
      if (src[i] !== ',') return null;
      i++;
    }
  }
  return out;
}

/** Every tm and tmn call with literal arguments in `sources` ({ file: text }): [key, english, where]. */
export function codeMessages(sources: Record<string, string>): [string, string, string][] {
  const out: [string, string, string][] = [];
  for (const [file, src] of Object.entries(sources)) {
    for (const m of src.matchAll(/(?<![\w.])(tmn?)\(/g)) {
      const where = `${file}:${src.slice(0, m.index).split('\n').length}`;
      // Examples in comments are not messages.
      if (/^\s*(\/\/|\*)/.test(src.slice(src.lastIndexOf('\n', m.index) + 1, m.index))) continue;
      const plural = m[1] === 'tmn';
      const args = literals(src, m.index + m[0].length, plural ? 3 : 2);
      if (!args) {
        // A key made in code (as toolText.ts makes them) is collected from the definitions instead.
        if (/^\s*['"]/.test(src.slice(m.index + m[0].length))) throw new Error(`${where}: ${m[1]}() needs its English as a plain string`);
        continue;
      }
      if (plural) out.push([`${args[0]}_one`, args[1]!, where], [`${args[0]}_other`, args[2]!, where]);
      else out.push([args[0]!, args[1]!, where]);
    }
  }
  return out;
}

/**
 * The catalog: categories, every tool's and recipe's words, the words in data files (`data`: the
 * links to Unsent's pages, the licences page's list, as [key, english, file]), then the code's messages.
 */
export function toolMessages(
  tools: readonly AnyTool[],
  recipes: readonly FullCatalogueEntry[],
  categories: readonly Category[],
  sources: Record<string, string>,
  data: readonly (readonly [string, string, string])[] = [],
): Messages {
  const out: Messages = {};
  for (const c of categories) {
    put(out, `categories.${c.id}.title`, c.title, 'categories');
    put(out, `categories.${c.id}.summary`, c.summary, 'categories');
  }
  for (const t of tools) {
    const k = `tools.${t.id}`;
    put(out, `${k}.title`, t.title, t.id);
    put(out, `${k}.summary`, t.summary, t.id);
    if (t.about) put(out, `${k}.about`, t.about, t.id);
    if (t.inputLabel) put(out, `${k}.inputLabel`, t.inputLabel, t.id);
    for (const [w, english] of Object.entries(t.words ?? {})) put(out, `${k}.words.${w}`, english, t.id);
    for (const p of t.params) {
      put(out, `${k}.params.${p.key}.label`, p.label, t.id);
      if (p.help) put(out, `${k}.params.${p.key}.help`, p.help, t.id);
      if (p.type === 'text' && p.placeholder) put(out, `${k}.params.${p.key}.placeholder`, p.placeholder, t.id);
      if (p.type === 'select') for (const o of p.options) put(out, `${k}.params.${p.key}.options.${optionKey(o.value)}`, o.label, t.id);
    }
  }
  for (const r of recipes) {
    if (!r.recipe) continue;
    const k = `tools.${r.id}`;
    put(out, `${k}.title`, r.title, r.id);
    put(out, `${k}.summary`, r.summary, r.id);
    put(out, `${k}.about`, r.recipe.about, r.id);
    put(out, `${k}.inputLabel`, r.recipe.inputLabel, r.id);
  }
  for (const [key, english, where] of data) put(out, key, english, where);
  for (const [key, english, where] of codeMessages(sources)) put(out, key, english, where);
  return out;
}
