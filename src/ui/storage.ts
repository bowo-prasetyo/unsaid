/**
 * The library (core/library.ts) kept in IndexedDB, in this browser only.
 * Components read it through useLibrary(), which re-renders them on change.
 * When IndexedDB is unavailable (private browsing in some browsers, or a
 * blocked storage permission), the library lives in memory for the visit
 * and `persistent` is false, so the page can say so.
 */
import { tm } from '../i18n/messages';
import { useSyncExternalStore } from 'react';
import { EMPTY_LIBRARY, mergeImport, parseExport, pushRecent, type Library, type SavedWorkflow } from '../core/library';
import type { WorkflowDocument } from '../core/share';
import { catalogue, loadRegistry } from './registry';

const DB_NAME = 'everyday-tools';
const DB_VERSION = 1;

interface State {
  library: Library;
  loaded: boolean;
  persistent: boolean;
}

let state: State = { library: EMPTY_LIBRARY, loaded: false, persistent: true };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB is not available'));
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('workflows')) db.createObjectStore('workflows', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
  });
  return dbPromise;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && catalogue.get(x) !== undefined) : []);

/** Load the library once per page; later calls return the same promise. */
let loading: Promise<void> | null = null;
export function loadLibrary(): Promise<void> {
  loading ??= (async () => {
    try {
      const db = await openDb();
      const tx = db.transaction(['workflows', 'settings'], 'readonly');
      const [workflows, favourites, recent] = await Promise.all([
        result(tx.objectStore('workflows').getAll() as IDBRequest<SavedWorkflow[]>),
        result(tx.objectStore('settings').get('favourites')),
        result(tx.objectStore('settings').get('recent')),
      ]);
      set({ library: { workflows: workflows.sort((a, b) => b.updated - a.updated), favourites: strings(favourites), recent: strings(recent) }, loaded: true, persistent: true });
    } catch {
      set({ loaded: true, persistent: false });
    }
  })();
  return loading;
}

/** Write the parts of the library that changed, then publish the new state. */
async function commit(next: Library, changed: { favourites?: boolean; recent?: boolean; workflows?: { put?: SavedWorkflow[]; delete?: string[]; clear?: boolean } }) {
  set({ library: { ...next, workflows: [...next.workflows].sort((a, b) => b.updated - a.updated) } });
  if (!state.persistent) return;
  try {
    const db = await openDb();
    const tx = db.transaction(['workflows', 'settings'], 'readwrite');
    const settings = tx.objectStore('settings');
    if (changed.favourites) settings.put(next.favourites, 'favourites');
    if (changed.recent) settings.put(next.recent, 'recent');
    const store = tx.objectStore('workflows');
    if (changed.workflows?.clear) store.clear();
    for (const w of changed.workflows?.put ?? []) store.put(w);
    for (const id of changed.workflows?.delete ?? []) store.delete(id);
    await done(tx);
  } catch {
    set({ persistent: false });
  }
}

const newId = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export async function toggleFavourite(toolId: string): Promise<void> {
  await loadLibrary();
  const { favourites } = state.library;
  const next = favourites.includes(toolId) ? favourites.filter((f) => f !== toolId) : [...favourites, toolId];
  await commit({ ...state.library, favourites: next }, { favourites: true });
}

export async function recordRecent(toolId: string): Promise<void> {
  await loadLibrary();
  await commit({ ...state.library, recent: pushRecent(state.library.recent, toolId) }, { recent: true });
}

/** Save a workflow; updates it in place when `id` names a saved one. Returns its id. */
export async function saveWorkflow(name: string, document: WorkflowDocument, id?: string): Promise<string> {
  await loadLibrary();
  const existing = id ? state.library.workflows.find((w) => w.id === id) : undefined;
  const saved: SavedWorkflow = { id: existing?.id ?? newId(), name: name.trim().slice(0, 200) || tm('storage.untitled', 'Untitled workflow'), document, updated: Date.now() };
  const workflows = existing ? state.library.workflows.map((w) => (w.id === saved.id ? saved : w)) : [...state.library.workflows, saved];
  await commit({ ...state.library, workflows }, { workflows: { put: [saved] } });
  return saved.id;
}

export async function deleteWorkflow(id: string): Promise<void> {
  await loadLibrary();
  await commit({ ...state.library, workflows: state.library.workflows.filter((w) => w.id !== id) }, { workflows: { delete: [id] } });
}

/** Put back a workflow exactly as it was before it was deleted (Undo). Does nothing if its id is in use again. */
export async function restoreWorkflow(workflow: SavedWorkflow): Promise<void> {
  await loadLibrary();
  if (state.library.workflows.some((w) => w.id === workflow.id)) return;
  await commit({ ...state.library, workflows: [...state.library.workflows, workflow] }, { workflows: { put: [workflow] } });
}

/** Put a removed favourite back where it was (Undo). */
export async function restoreFavourite(toolId: string, index: number): Promise<void> {
  await loadLibrary();
  const { favourites } = state.library;
  if (favourites.includes(toolId)) return;
  const next = [...favourites];
  next.splice(Math.min(index, next.length), 0, toolId);
  await commit({ ...state.library, favourites: next }, { favourites: true });
}

/** Import an export file's parsed JSON. Throws WorkflowFormatError for files that are not ours. */
export async function importLibrary(data: unknown): Promise<{ added: number; skipped: number; favourites: number }> {
  await loadLibrary();
  const incoming = parseExport(data, await loadRegistry());
  const merged = mergeImport(state.library, incoming, newId);
  const put = merged.library.workflows.filter((w) => !state.library.workflows.some((x) => x.id === w.id));
  const favourites = merged.library.favourites.length - state.library.favourites.length;
  await commit(merged.library, { favourites: true, workflows: { put } });
  return { added: merged.added, skipped: merged.skipped, favourites };
}

/** Remove everything this app stored in this browser. */
export async function clearLibrary(): Promise<void> {
  await loadLibrary();
  await commit(EMPTY_LIBRARY, { favourites: true, recent: true, workflows: { clear: true } });
}

export function getLibraryState(): State {
  return state;
}

const SERVER_STATE: State = { library: EMPTY_LIBRARY, loaded: false, persistent: true };

/** The library, loading it on first use. Pre-rendering and hydration see the empty library, so markup matches. */
export function useLibrary(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      void loadLibrary();
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE,
  );
}
