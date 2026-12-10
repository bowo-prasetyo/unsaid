/**
 * Tools as the pages see them. The catalogue (every tool's name, summary
 * and types) is always here, and its search keywords load with the first search; full definitions (settings, help,
 * code) load one category at a time, and each tool's about and example with its own page. A tool page waits for
 * its category and its texts before it hydrates; the workflow builder loads every category (docs/SPEC.md §5.5).
 */
import { Catalogue, Registry, type CatalogueEntry, type ToolText } from '../core/registry';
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

/** Where the build puts the tools' texts (vite.config.ts): a folder named after their content, so it can be cached for good. */
declare const __TOOL_TEXTS__: string;

/** Fetch one tool's texts, src/tools/texts/<slug>.json, which the build copies as they are. */
let textSource = async (id: string): Promise<ToolText> => {
  const response = await fetch(`${__TOOL_TEXTS__}${catalogue.get(id)?.slug}.json`);
  if (response.status === 404) return {};
  if (!response.ok) throw new Error(`Could not load the texts of ${id} (${response.status})`);
  return (await response.json()) as ToolText;
};

/** Get the texts another way: pre-rendering, which has no server to fetch from, takes them from the definitions. */
export function setToolTextSource(source: (id: string) => Promise<ToolText>): void {
  textSource = source;
}

const texts = new Map<string, ToolText>();
const textLoading = new Map<string, Promise<ToolText>>();

/**
 * Load a tool's about and example, which only its own page shows; resolves to {} for a tool without
 * them. They are fetched as JSON rather than imported: a chunk per tool would need a list of their
 * hashed names on every page, which costs more than the texts save.
 */
export function loadToolText(id: string): Promise<ToolText> {
  let p = textLoading.get(id);
  if (!p) {
    p = textSource(id).then((text) => {
      texts.set(id, text);
      return text;
    });
    // As for categories, a failed load (offline before it was cached) may be retried.
    p.catch(() => textLoading.delete(id));
    textLoading.set(id, p);
  }
  return p;
}

/** A tool's about and example if they have loaded. */
export const loadedToolText = (id: string): ToolText | undefined => texts.get(id);

/** What a tool page needs before it renders: the tool's definition and its texts. */
export async function loadToolPage(id: string): Promise<AnyTool | undefined> {
  const [tool] = await Promise.all([loadTool(id), loadToolText(id)]);
  return tool;
}

/** Every tool's texts, for pre-rendering, which renders every page. */
export async function loadAllToolTexts(): Promise<void> {
  await Promise.all(catalogue.list().filter((e) => !e.recipe).map((e) => loadToolText(e.id)));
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
