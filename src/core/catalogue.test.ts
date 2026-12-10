import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import catalogue from '../tools/catalogue.json';
import keywords from '../tools/keywords.json';
import recipeTexts from '../tools/recipe-texts.json';
import { createRegistry, TOOLS_BY_CATEGORY } from '../tools';
import { fromText, jsonAsText } from '../tools/adapters';
import { catalogueFiles } from '../tools/recipe-entries';
import { RECIPES } from '../tools/recipes';
import { runSteps } from './pipeline';
import { CATEGORY_LOADERS } from '../tools/load';
import { Catalogue } from './registry';
import { publicParams } from './params';
import { toDocument } from './share';

describe('catalogue', () => {
  it('is up to date with the tool definitions (run node scripts/make-catalogue.mjs)', () => {
    const files = JSON.parse(JSON.stringify(catalogueFiles()));
    expect(catalogue).toEqual(files.catalogue);
    expect(keywords).toEqual(files.keywords);
    expect(recipeTexts).toEqual(files.recipeTexts);
    const dir = new URL('../tools/texts/', import.meta.url);
    const texts = Object.fromEntries(readdirSync(dir).map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(new URL(f, dir), 'utf8'))]));
    expect(texts).toEqual(files.toolTexts);
  });

  it('carries only the steps of each recipe; its words are in recipe-texts.json', () => {
    const recipes = catalogue.filter((e) => 'recipe' in e);
    expect(recipes).toHaveLength(RECIPES.length);
    for (const e of recipes) {
      expect(Object.keys((e as { recipe: object }).recipe)).toEqual(['steps']);
      expect(Object.keys((recipeTexts as Record<string, object>)[e.id]!).sort()).toEqual(['about', 'example', 'inputLabel']);
    }
  });

  it('is valid on its own', () => {
    expect(() => new Catalogue(catalogue as never)).not.toThrow();
  });

  it('can load every category on demand', async () => {
    for (const [category, tools] of Object.entries(TOOLS_BY_CATEGORY)) {
      const loaded = await CATEGORY_LOADERS[category as keyof typeof CATEGORY_LOADERS]!();
      expect(loaded.map((t) => t.id)).toEqual(tools!.map((t) => t.id));
    }
  });

  it.each(RECIPES.map((r) => [r.slug, r] as const))('recipe %s runs on its example', async (_slug, recipe) => {
    const results = await runSteps(recipe.example, recipe.steps, createRegistry(), { signal: new AbortController().signal, adapters: { fromText, jsonAsText } });
    expect(results.every((r) => r.status === 'ok'), JSON.stringify(results.find((r) => r.status !== 'ok'))).toBe(true);
  });

  it('recipes pin no secret settings, so their workflow link is the same before their tools load', () => {
    const registry = createRegistry();
    for (const r of RECIPES) {
      for (const s of r.steps) expect(publicParams(registry.get(s.tool)!.params, s.params), `${r.slug}: ${s.tool}`).toEqual(s.params);
      expect(toDocument(r.steps, { get: () => undefined })).toEqual(toDocument(r.steps, registry));
    }
  });

  it('recipes give the expected results', async () => {
    const run = async (slug: string, input: string) => {
      const r = RECIPES.find((x) => x.slug === slug)!;
      const results = await runSteps(input, r.steps, createRegistry(), { signal: new AbortController().signal, adapters: { fromText, jsonAsText } });
      const last = results.at(-1)!;
      return last.status === 'ok' ? last.result.value : last;
    };
    expect(await run('extract-email-addresses', 'Mail ada@example.com, then Ada@Example.com; and bob@test.co.uk.')).toBe('ada@example.com\nbob@test.co.uk');
    expect(await run('extract-urls', 'See https://a.example/x, (https://b.example/y?q=1).')).toBe('https://a.example/x\nhttps://b.example/y?q=1');
    expect(await run('xml-to-csv', '<c><b id="1"><t>A</t></b></c>')).toBe('t,@id\r\nA,1');
    expect(await run('csv-to-json', 'a,b\n1,x')).toBe('[\n  {"a": 1, "b": "x"}\n]');
    expect(await run('csv-to-xml', 'id,first name\n00123,A & B')).toBe('<?xml version="1.0" encoding="UTF-8"?>\n<root>\n  <item>\n    <id>00123</id>\n    <first_name>A &amp; B</first_name>\n  </item>\n</root>\n');
    expect(await run('csv-to-yaml', 'id,n,ok\n00123,1.50,true')).toBe('- id: "00123"\n  n: 1.5\n  ok: true\n');
  });
});
