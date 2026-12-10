/** Catalogue entries for every tool and recipe (written to catalogue.json and keywords.json by scripts/make-catalogue.mjs). */
import { toEntry, type CatalogueEntry, type RecipeText, type ToolText } from '../core/registry';
import { checkSteps } from '../core/pipeline';
import { createRegistry, TOOLS } from '.';
import { RECIPES } from './recipes';

export const RECIPES_COUNT = RECIPES.length;

/** A catalogue entry with everything about it, a recipe's words included. */
export type FullCatalogueEntry = Omit<CatalogueEntry, 'recipe'> & { recipe?: CatalogueEntry['recipe'] & RecipeText };

/**
 * The catalogue as the page bundle carries it, and what only some pages need, apart from it (by id):
 * the search keywords, which load the first time someone searches (src/ui/useKeywords.ts), the
 * recipes' words, which load with the recipe page (src/ui/RecipePage.tsx), and each tool's about and
 * example by slug, which load with that tool's page (src/ui/ToolPage.tsx).
 */
export function catalogueFiles(): {
  catalogue: CatalogueEntry[];
  keywords: Record<string, readonly string[]>;
  recipeTexts: Record<string, RecipeText>;
  toolTexts: Record<string, ToolText>;
} {
  const entries = catalogueEntries();
  return {
    catalogue: entries.map(({ keywords: _, recipe, ...entry }) => (recipe ? { ...entry, recipe: { steps: recipe.steps } } : entry)),
    keywords: Object.fromEntries(entries.filter((e) => e.keywords?.length).map((e) => [e.id, e.keywords!])),
    recipeTexts: Object.fromEntries(
      entries.flatMap(({ id, recipe: r }) => (r ? [[id, { about: r.about, example: r.example, inputLabel: r.inputLabel }]] : [])),
    ),
    toolTexts: Object.fromEntries(
      TOOLS.filter((t) => t.about || t.example).map((t) => [t.slug, { ...(t.about ? { about: t.about } : {}), ...(t.example ? { example: t.example } : {}) }]),
    ),
  };
}

export function catalogueEntries(): FullCatalogueEntry[] {
  const registry = createRegistry();
  const recipes = RECIPES.map((r): FullCatalogueEntry => {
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
  // A tool's entry has no recipe.
  return [...TOOLS.map((t) => toEntry(t) as Omit<CatalogueEntry, 'recipe'>), ...recipes];
}
