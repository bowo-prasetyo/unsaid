/**
 * Tools as the pages see them. The catalogue (every tool's name, summary
 * and types) is always here, and its search keywords load with the first search; full definitions (settings, help,
 * code) load one category at a time. A tool page waits for its category
 * before it hydrates; the workflow builder loads them all (docs/SPEC.md §5.5).
 */
import { Catalogue, Registry, type CatalogueEntry } from '../core/registry';
import type { AnyTool, CategoryId } from '../core/types';
import catalogueJson from '../tools/catalogue.json';
import { CATEGORY_LOADERS } from '../tools/load';

export const catalogue = new Catalogue(catalogueJson as CatalogueEntry[]);

let keywords: Promise<void> | undefined;

/**
 * Adds the search keywords to the catalogue's entries (src/tools/keywords.json), once. Only search
 * uses them, so the page bundle does not carry them; until they arrive, search matches titles,
 * summaries and slugs.
 */
export function loadKeywords(): Promise<void> {
  keywords ??= import('../tools/keywords.json').then(
    ({ default: byId }) => {
      for (const [id, words] of Object.entries(byId as Record<string, string[]>)) {
        const entry = catalogue.get(id);
        if (entry) (entry as { keywords?: readonly string[] }).keywords = words;
      }
    },
    (e: unknown) => {
      // Offline before the chunk was cached: search still works without them, and may try again.
      keywords = undefined;
      throw e;
    },
  );
  return keywords;
}

const loaded = new Map<string, AnyTool>();
const loading = new Map<CategoryId, Promise<void>>();

export function loadCategory(category: CategoryId): Promise<void> {
  let p = loading.get(category);
  if (!p) {
    const loader = CATEGORY_LOADERS[category];
    p = loader
      ? loader().then((tools) => {
          for (const t of tools) loaded.set(t.id, t);
        })
      : Promise.resolve();
    // A failed load (offline before the chunk was cached) may be retried.
    p.catch(() => loading.delete(category));
    loading.set(category, p);
  }
  return p;
}

/** A tool's full definition if its category has loaded. */
export const loadedTool = (id: string): AnyTool | undefined => loaded.get(id);

/** Load what a recipe needs: the categories of all its steps. */
export async function loadRecipeTools(entry: CatalogueEntry): Promise<void> {
  const ids = entry.recipe?.steps.map((s) => s.tool) ?? [];
  await Promise.all(ids.map((id) => loadTool(id)));
}

export async function loadTool(id: string): Promise<AnyTool | undefined> {
  const entry = catalogue.get(id);
  if (!entry) return undefined;
  await loadCategory(entry.category);
  return loaded.get(id);
}

let full: Registry | undefined;

/** Load every category; resolves to the full registry. */
export async function loadRegistry(): Promise<Registry> {
  await Promise.all(Object.keys(CATEGORY_LOADERS).map((c) => loadCategory(c as CategoryId)));
  return getRegistry();
}

/** The full registry, once loadRegistry() has finished. Pages that need it load it first. */
export function getRegistry(): Registry {
  if (!full) {
    const tools = catalogue
      .list()
      .filter((e) => !e.recipe)
      .map((e) => loaded.get(e.id));
    if (tools.some((t) => t === undefined)) throw new Error('getRegistry() called before loadRegistry() finished');
    full = new Registry(tools as AnyTool[]);
  }
  return full;
}
