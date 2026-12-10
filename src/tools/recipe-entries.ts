/** Catalogue entries for every tool and recipe (written to catalogue.json and keywords.json by scripts/make-catalogue.mjs). */
import { toEntry, type CatalogueEntry } from '../core/registry';
import { checkSteps } from '../core/pipeline';
import { createRegistry, TOOLS } from '.';
import { RECIPES } from './recipes';

export const RECIPES_COUNT = RECIPES.length;

/**
 * The catalogue as the page bundle carries it, and the search keywords apart from it (by id), which
 * only search needs: they load the first time someone searches (src/ui/useKeywords.ts).
 */
export function catalogueFiles(): { catalogue: CatalogueEntry[]; keywords: Record<string, readonly string[]> } {
  const entries = catalogueEntries();
  return {
    catalogue: entries.map(({ keywords: _, ...entry }) => entry),
    keywords: Object.fromEntries(entries.filter((e) => e.keywords?.length).map((e) => [e.id, e.keywords!])),
  };
}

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
