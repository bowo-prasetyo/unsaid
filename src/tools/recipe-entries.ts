/** Catalogue entries for every tool and recipe (written to catalogue.json by scripts/make-catalogue.mjs). */
import { toEntry, type CatalogueEntry } from '../core/registry';
import { checkSteps } from '../core/pipeline';
import { createRegistry, TOOLS } from '.';
import { RECIPES } from './recipes';

export const RECIPES_COUNT = RECIPES.length;

export function catalogueEntries(): CatalogueEntry[] {
  const registry = createRegistry();
  const recipes = RECIPES.map((r): CatalogueEntry => {
    const errors = checkSteps(r.steps, registry).filter(Boolean);
    if (errors.length) throw new Error(`Recipe ${r.slug}: ${errors.join('; ')}`);
    return {
      id: `${r.category}.${r.slug}`,
      slug: r.slug,
      category: r.category,
      title: r.title,
      summary: r.summary,
      ...(r.keywords?.length ? { keywords: r.keywords } : {}),
      input: 'text',
      output: registry.get(r.steps[r.steps.length - 1]!.tool)!.output,
      recipe: { steps: r.steps, about: r.about, example: r.example, inputLabel: r.inputLabel },
    };
  });
  return [...TOOLS.map(toEntry), ...recipes];
}
