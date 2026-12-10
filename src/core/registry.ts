import type { Step } from './pipeline';
import type { AnyTool, CategoryId } from './types';

export interface Category {
  id: CategoryId;
  title: string;
  summary: string;
}

/** Display order of the catalogue. Categories without tools are hidden. */
export const CATEGORIES: readonly Category[] = [
  { id: 'text', title: 'Text', summary: 'Count, convert and compare text.' },
  { id: 'developer', title: 'Developer', summary: 'Format, encode and test.' },
  { id: 'data', title: 'Data', summary: 'Convert between CSV, JSON and tables.' },
  { id: 'math', title: 'Mathematics', summary: 'Calculators and statistics.' },
  { id: 'datetime', title: 'Date and time', summary: 'Differences, time zones and timestamps.' },
  { id: 'units', title: 'Units', summary: 'Length, weight, temperature and more.' },
  { id: 'color', title: 'Colour', summary: 'Contrast, conversion and palettes.' },
  { id: 'security', title: 'Security', summary: 'Hashes and passwords.' },
  { id: 'images', title: 'Images', summary: 'Small image tasks on pasted images.' },
];

/**
 * App routes that are not tools. A tool's slug must not collide with these,
 * because tools live at /<slug> (docs/SPEC.md §5.5).
 */
export const RESERVED_SLUGS = new Set(['workflow', 'workflows', 'library', 'about', 'licences', 'licenses', 'privacy', '404', 'index', 'assets', 'sw', 'robots', 'sitemap', 'manifest']);

const ID = /^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * What the catalogue needs to know about a tool: enough to list it, find
 * it, link to it and type-check a workflow, but not to run it. The page
 * bundle carries this for every tool (src/tools/catalogue.json); full
 * definitions load per category (docs/SPEC.md §5.5).
 */
export type CatalogueEntry = Pick<AnyTool, 'id' | 'slug' | 'category' | 'title' | 'summary' | 'keywords' | 'input' | 'output'> & {
  /** Set for recipes: ready-made workflows listed like tools (src/tools/recipes.ts). Their words are in RecipeText. */
  recipe?: { steps: Step[] };
};

/**
 * A recipe's words that only its own page shows. They are written apart from the catalogue
 * (src/tools/recipe-texts.json, by id), so they load with the recipe page and not on every page.
 */
export type RecipeText = { about: string; example: string; inputLabel: string };

/**
 * A tool's words and sample that only its own page shows. They are written apart from its
 * definition (src/tools/texts/<slug>.json), so they load with that tool's page and not with every
 * tool of its category; the page build leaves them out of the definitions (vite.config.ts).
 */
export type ToolText = { about?: string; example?: string };

export const toEntry = (t: AnyTool): CatalogueEntry => ({
  id: t.id,
  slug: t.slug,
  category: t.category,
  title: t.title,
  summary: t.summary,
  ...(t.keywords?.length ? { keywords: t.keywords } : {}),
  input: t.input,
  output: t.output,
});

export class Catalogue<T extends CatalogueEntry = CatalogueEntry> {
  private readonly byId = new Map<string, T>();
  private readonly bySlug = new Map<string, T>();

  constructor(entries: readonly T[]) {
    for (const tool of entries) {
      if (!ID.test(tool.id)) throw new Error(`Invalid tool id "${tool.id}"`);
      if (!SLUG.test(tool.slug)) throw new Error(`Invalid slug "${tool.slug}"`);
      if (!tool.id.startsWith(`${tool.category}.`)) throw new Error(`Tool id "${tool.id}" must start with its category "${tool.category}."`);
      if (RESERVED_SLUGS.has(tool.slug)) throw new Error(`Slug "${tool.slug}" is reserved`);
      if (this.byId.has(tool.id)) throw new Error(`Duplicate tool id "${tool.id}"`);
      if (this.bySlug.has(tool.slug)) throw new Error(`Duplicate slug "${tool.slug}"`);
      this.byId.set(tool.id, tool);
      this.bySlug.set(tool.slug, tool);
    }
  }

  get(id: string): T | undefined {
    return this.byId.get(id);
  }

  bySlugName(slug: string): T | undefined {
    return this.bySlug.get(slug);
  }

  list(): T[] {
    return [...this.byId.values()];
  }

  inCategory(category: CategoryId): T[] {
    return this.list().filter((t) => t.category === category);
  }

  /**
   * Catalogue search over title, summary, slug and keywords (and, given `translated`, the title
   * and summary in the reader's language). Every word must
   * match somewhere; results are ordered by where they matched (title first,
   * then keywords, then the summary), keeping catalogue order for ties.
   */
  search(query: string, translated?: (t: T) => [title: string, summary: string]): T[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return this.list();
    const scored = this.list().flatMap((t, index) => {
      // The English and, when the page is in another language, the reader's words: either finds it.
      const [tTitle, tSummary] = translated?.(t) ?? [t.title, t.summary];
      const title = (tTitle === t.title ? t.title : `${t.title}\n${tTitle}`).toLowerCase();
      const keywords = [t.slug, ...(t.keywords ?? [])].join(' ').toLowerCase();
      const summary = (tSummary === t.summary ? t.summary : `${t.summary}\n${tSummary}`).toLowerCase();
      let score = 0;
      for (const w of words) {
        if (new RegExp(`(^|\\W)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title)) score += 8;
        else if (title.includes(w)) score += 6;
        else if (keywords.includes(w)) score += 3;
        else if (summary.includes(w)) score += 1;
        else return [];
      }
      return [{ t, score, index }];
    });
    return scored.sort((a, b) => b.score - a.score || a.index - b.index).map((x) => x.t);
  }
}

/** Fully defined tools: what workflows and tool pages run. */
export class Registry extends Catalogue<AnyTool> {
  constructor(tools: readonly AnyTool[]) {
    super(tools);
    for (const tool of tools) {
      const keys = new Set<string>();
      for (const p of tool.params) {
        if (keys.has(p.key)) throw new Error(`Duplicate parameter "${p.key}" in ${tool.id}`);
        keys.add(p.key);
      }
    }
  }
}

/** Anything that can look a tool up by id. */
export type ToolLookup = Pick<Registry, 'get'>;
