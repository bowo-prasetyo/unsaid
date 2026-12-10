/**
 * Leaves every tool's about and example out of the tool definitions the page build ships
 * (vite.config.ts). Only a tool's own page shows them, and it loads them on their own
 * (src/tools/texts/<slug>.json, src/ui/registry.ts), so carrying them in a category's definitions
 * made every tool page load the words and samples of all the tools in its category
 * (docs/SPEC.md §5.5).
 *
 * The properties named `about` and `example` of the object literals in a definitions file are
 * blanked out with spaces, line breaks kept, so every other character stays where it was and the
 * source maps need no change. Values only they used (a sample's constant) are then unused, and the
 * minifier drops them.
 */
import { parseSync } from 'vite';

const STRIPPED = new Set(['about', 'example']);

type Node = { type?: string; start: number; end: number; [key: string]: unknown };

const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).start === 'number';

function keyName(property: Node): string | undefined {
  if (property.computed) return undefined;
  const key = property.key as Node & { name?: string; value?: unknown };
  return key.type === 'Identifier' ? key.name : key.type === 'Literal' && typeof key.value === 'string' ? key.value : undefined;
}

/** The [start, end) ranges of the properties to leave out, each with the comma after it. */
export function strippedRanges(code: string, file = 'tools.ts'): [number, number][] {
  const { program, errors } = parseSync(file, code);
  if (errors.length) throw new Error(`${file}: ${errors[0]!.message}`);
  const ranges: [number, number][] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!isNode(node)) return;
    if (node.type === 'ObjectExpression') {
      for (const p of node.properties as Node[]) {
        if (p.type !== 'Property' || p.kind !== 'init' || !STRIPPED.has(keyName(p) ?? '')) continue;
        let end = p.end;
        const after = /^\s*,/.exec(code.slice(end));
        if (after) end += after[0].length;
        ranges.push([p.start, end]);
      }
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'type' && typeof v === 'object') visit(v);
  };
  visit(program);
  return ranges;
}

/** The file with those properties blanked out, the same length and lines; undefined when there is none. */
export function stripToolTexts(code: string, file?: string): string | undefined {
  const ranges = strippedRanges(code, file);
  if (ranges.length === 0) return undefined;
  let out = '';
  let at = 0;
  for (const [start, end] of ranges) {
    out += code.slice(at, start) + code.slice(start, end).replace(/[^\n]/g, ' ');
    at = end;
  }
  return out + code.slice(at);
}
