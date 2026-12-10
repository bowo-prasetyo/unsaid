import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATEGORY_LOADERS } from '../tools/load';
import { stripToolTexts } from './stripToolTexts';

describe('stripToolTexts', () => {
  it('blanks out about and example, keeping every other character in place', () => {
    const code = "const t = defineTool({\n  id: 'x', // é\n  about:\n    'Long words',\n  example: `a${1}`,\n  exampleParams: { key: 'k' },\n  params: [{ key: 'about', label: 'About' }],\n});";
    const out = stripToolTexts(code)!;
    expect(out).toHaveLength(code.length);
    expect(out.split('\n').length).toBe(code.split('\n').length);
    expect(out).not.toMatch(/about:|example:|Long words/);
    expect(out).toContain("exampleParams: { key: 'k' }");
    expect(out).toContain("{ key: 'about', label: 'About' }");
    expect(out.indexOf('params: [')).toBe(code.indexOf('params: ['));
  });

  it('leaves a valid object when the property is the last, or the only one', () => {
    for (const code of ["f({ a: 1, about: 'x' })", "f({ example: 'x' })", "f({ 'about': 'x', b })"]) {
      const out = stripToolTexts(code)!;
      expect(out.replace(/\s+/g, ' ')).toMatch(/^f\(\{ (a: 1, |b )?\}\)$/);
    }
  });

  it('changes nothing in a file without them', () => {
    expect(stripToolTexts("interface X { about?: string }\nconst x = { id: 1 };")).toBeUndefined();
  });

  it.each(Object.keys(CATEGORY_LOADERS))('takes every about and example out of src/tools/%s.ts', (category) => {
    const out = stripToolTexts(readFileSync(new URL(`../tools/${category}.ts`, import.meta.url), 'utf8'), `${category}.ts`);
    expect(out).toBeDefined();
    // A type's field (`about: string;`) is not a value.
    expect(out).not.toMatch(/^\s*(about|example)\s*[:,](?!\s*string;)/m);
  });
});
