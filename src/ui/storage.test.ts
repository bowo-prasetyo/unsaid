import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { toDocument } from '../core/share';
import { createRegistry } from '../tools';

const registry = createRegistry();
import { clearLibrary, deleteWorkflow, getLibraryState, importLibrary, loadLibrary, recordRecent, restoreFavourite, restoreWorkflow, saveWorkflow, toggleFavourite } from './storage';

describe('IndexedDB library', () => {
  it('stores favourites, recent tools and workflows', async () => {
    await loadLibrary();
    expect(getLibraryState().persistent).toBe(true);
    await toggleFavourite('text.case');
    await toggleFavourite('security.hash');
    await toggleFavourite('text.case');
    await recordRecent('text.case');
    const id = await saveWorkflow('  Mine ', toDocument([{ tool: 'text.case', params: { mode: 'snake' } }], registry));
    await saveWorkflow('Renamed', toDocument([{ tool: 'text.case', params: { mode: 'kebab' } }], registry), id);
    const { library } = getLibraryState();
    expect(library.favourites).toEqual(['security.hash']);
    expect(library.recent).toEqual(['text.case']);
    expect(library.workflows).toHaveLength(1);
    expect(library.workflows[0]).toMatchObject({ id, name: 'Renamed' });

    // What is in the database, read directly.
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open('everyday-tools');
      r.onsuccess = () => resolve(r.result);
    });
    const rows = await new Promise<unknown[]>((resolve) => {
      const r = db.transaction('workflows').objectStore('workflows').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    expect(rows).toHaveLength(1);
    db.close();

    const result = await importLibrary({ format: 'everyday-tools/library', version: 1, favourites: ['text.case'], workflows: [] });
    expect(result).toEqual({ added: 0, skipped: 0, favourites: 1 });

    await deleteWorkflow(id);
    expect(getLibraryState().library.workflows).toEqual([]);
    await clearLibrary();
    expect(getLibraryState().library).toEqual({ favourites: [], recent: [], workflows: [] });
  });
});

describe('Undo in the library', () => {
  it('puts a deleted workflow back exactly, and a removed favourite back in place', async () => {
    await clearLibrary();
    const id = await saveWorkflow('Keep me', toDocument([{ tool: 'text.case', params: { mode: 'snake' } }], registry));
    const before = getLibraryState().library.workflows.find((w) => w.id === id)!;
    await deleteWorkflow(id);
    expect(getLibraryState().library.workflows.some((w) => w.id === id)).toBe(false);
    await restoreWorkflow(before);
    expect(getLibraryState().library.workflows.find((w) => w.id === id)).toEqual(before);
    // Restoring twice does nothing.
    await restoreWorkflow(before);
    expect(getLibraryState().library.workflows.filter((w) => w.id === id)).toHaveLength(1);

    for (const t of ['text.case', 'security.hash', 'math.calculator']) await toggleFavourite(t);
    await toggleFavourite('security.hash');
    await restoreFavourite('security.hash', 1);
    expect(getLibraryState().library.favourites).toEqual(['text.case', 'security.hash', 'math.calculator']);
  });
});
