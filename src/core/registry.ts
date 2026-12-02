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
  { id: 'color', title: 'Color', summary: 'Contrast, conversion and palettes.' },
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

export class Registry {
  private readonly byId = new Map<string, AnyTool>();
  private readonly bySlug = new Map<string, AnyTool>();

  constructor(tools: readonly AnyTool[]) {
    for (const tool of tools) {
      if (!ID.test(tool.id)) throw new Error(`Invalid tool id "${tool.id}"`);
      if (!SLUG.test(tool.slug)) throw new Error(`Invalid slug "${tool.slug}"`);
      if (!tool.id.startsWith(`${tool.category}.`)) throw new Error(`Tool id "${tool.id}" must start with its category "${tool.category}."`);
      if (RESERVED_SLUGS.has(tool.slug)) throw new Error(`Slug "${tool.slug}" is reserved`);
      if (this.byId.has(tool.id)) throw new Error(`Duplicate tool id "${tool.id}"`);
      if (this.bySlug.has(tool.slug)) throw new Error(`Duplicate slug "${tool.slug}"`);
      const keys = new Set<string>();
      for (const p of tool.params) {
        if (keys.has(p.key)) throw new Error(`Duplicate parameter "${p.key}" in ${tool.id}`);
        keys.add(p.key);
      }
      this.byId.set(tool.id, tool);
      this.bySlug.set(tool.slug, tool);
    }
  }

  get(id: string): AnyTool | undefined {
    return this.byId.get(id);
  }

  bySlugName(slug: string): AnyTool | undefined {
    return this.bySlug.get(slug);
  }

  list(): AnyTool[] {
    return [...this.byId.values()];
  }

  inCategory(category: CategoryId): AnyTool[] {
    return this.list().filter((t) => t.category === category);
  }

  /**
   * Catalogue search over title, summary, slug and keywords. Every word must
   * match somewhere; results are ordered by where they matched (title first,
   * then keywords, then the summary), keeping catalogue order for ties.
   */
  search(query: string): AnyTool[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return this.list();
    const scored = this.list().flatMap((t, index) => {
      const title = t.title.toLowerCase();
      const keywords = [t.slug, ...(t.keywords ?? [])].join(' ').toLowerCase();
      const summary = t.summary.toLowerCase();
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
