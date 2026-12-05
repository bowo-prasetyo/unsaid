/**
 * The user's library: favourite tools, recently used tools and saved
 * workflows. Stored in this browser only (IndexedDB, see ui/storage.ts) and
 * portable through one export file (docs/SPEC.md §4.4, §5.6).
 */
import { tm } from '../i18n/messages';
import type { ToolLookup } from './registry';
import { fromDocument, WorkflowFormatError, type WorkflowDocument } from './share';

export const LIBRARY_FORMAT = 'everyday-tools/library';
export const LIBRARY_VERSION = 1;
export const MAX_RECENT = 8;

export interface SavedWorkflow {
  id: string;
  name: string;
  document: WorkflowDocument;
  /** Milliseconds since the epoch. */
  updated: number;
}

export interface Library {
  favourites: string[];
  recent: string[];
  workflows: SavedWorkflow[];
}

export const EMPTY_LIBRARY: Library = { favourites: [], recent: [], workflows: [] };

export interface LibraryExport {
  format: typeof LIBRARY_FORMAT;
  version: typeof LIBRARY_VERSION;
  exported: string;
  favourites: string[];
  workflows: { name: string; updated: string; document: WorkflowDocument }[];
}

/** Recently used tools, most recent first, without repeats. */
export function pushRecent(recent: readonly string[], id: string): string[] {
  return [id, ...recent.filter((r) => r !== id)].slice(0, MAX_RECENT);
}

export function toExport(library: Library, now = new Date()): LibraryExport {
  return {
    format: LIBRARY_FORMAT,
    version: LIBRARY_VERSION,
    exported: now.toISOString(),
    favourites: library.favourites,
    workflows: library.workflows.map((w) => ({ name: w.name, updated: new Date(w.updated).toISOString(), document: w.document })),
  };
}

/**
 * Read an export file (untrusted). Also accepts a single workflow document,
 * so a file exported from the workflow builder can be imported here too.
 */
export function parseExport(data: unknown, registry: ToolLookup): { favourites: string[]; workflows: { name: string; updated: number; document: WorkflowDocument }[] } {
  if (typeof data !== 'object' || data === null) throw new WorkflowFormatError(tm('tools.library.notObject', 'Not a library file: expected a JSON object.'));
  const d = data as Record<string, unknown>;
  if (d.format === 'everyday-tools/workflow') {
    const document = fromDocument(d, registry);
    return { favourites: [], workflows: [{ name: document.name ?? tm('tools.library.imported', 'Imported workflow'), updated: Date.now(), document }] };
  }
  if (d.format !== LIBRARY_FORMAT) throw new WorkflowFormatError(tm('tools.library.notLibrary', 'Not a library or workflow file.'));
  if (d.version !== LIBRARY_VERSION) throw new WorkflowFormatError(tm('tools.library.version', 'Unsupported library version {{version}}.', { version: String(d.version) }));
  const favourites = Array.isArray(d.favourites) ? d.favourites.filter((f): f is string => typeof f === 'string' && registry.get(f) !== undefined) : [];
  const rawWorkflows = Array.isArray(d.workflows) ? d.workflows : [];
  if (rawWorkflows.length > 1000) throw new WorkflowFormatError(tm('tools.library.tooMany', 'A library file can hold at most {{max}} workflows.', { max: 1000 }));
  const workflows = rawWorkflows.map((raw: unknown) => {
    const w = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const document = fromDocument(w.document, registry);
    const name = (typeof w.name === 'string' && w.name.trim() ? w.name.trim() : (document.name ?? tm('tools.library.untitled', 'Untitled workflow'))).slice(0, 200);
    const updated = typeof w.updated === 'string' && !Number.isNaN(Date.parse(w.updated)) ? Date.parse(w.updated) : Date.now();
    return { name, updated, document };
  });
  return { favourites, workflows };
}

const sameDocument = (a: WorkflowDocument, b: WorkflowDocument) => JSON.stringify(a) === JSON.stringify(b);

/** A name not yet taken: "Name", then "Name (2)", "Name (3)"… */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  if (!names.has(name)) return name;
  for (let i = 2; ; i++) if (!names.has(`${name} (${i})`)) return `${name} (${i})`;
}

/**
 * Merge an import into the library without losing anything: favourites are
 * added, workflows already present (same name and content) are skipped, and
 * a different workflow with a taken name is added under a new name.
 */
export function mergeImport(library: Library, incoming: ReturnType<typeof parseExport>, newId: () => string): { library: Library; added: number; skipped: number } {
  const favourites = [...library.favourites, ...incoming.favourites.filter((f) => !library.favourites.includes(f))];
  const workflows = [...library.workflows];
  let added = 0;
  let skipped = 0;
  for (const w of incoming.workflows) {
    if (workflows.some((x) => x.name === w.name && sameDocument(x.document, w.document))) {
      skipped++;
      continue;
    }
    workflows.push({ id: newId(), name: uniqueName(w.name, workflows.map((x) => x.name)), document: w.document, updated: w.updated });
    added++;
  }
  return { library: { ...library, favourites, workflows }, added, skipped };
}
