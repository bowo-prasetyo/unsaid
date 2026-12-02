import { describe, expect, it } from 'vitest';
import { createRegistry } from '../tools';
import { mergeImport, parseExport, pushRecent, toExport, uniqueName, type Library } from './library';
import { toDocument } from './share';

const registry = createRegistry();
const doc = (mode: string) => toDocument([{ tool: 'text.case', params: { mode } }], registry);
let n = 0;
const id = () => `id${++n}`;

describe('library', () => {
  it('keeps recent tools unique and short', () => {
    let recent: string[] = [];
    for (const t of ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g', 'h', 'i']) recent = pushRecent(recent, t);
    expect(recent).toEqual(['i', 'h', 'g', 'f', 'e', 'd', 'c', 'a']);
  });

  it('round-trips through an export file and merges without losing anything', () => {
    const library: Library = { favourites: ['text.case'], recent: ['security.hash'], workflows: [{ id: 'w1', name: 'Snake', document: doc('snake'), updated: 0 }] };
    const exported = JSON.parse(JSON.stringify(toExport(library, new Date(0))));
    expect(exported.recent).toBeUndefined(); // recent tools are not exported

    const incoming = parseExport(
      { ...exported, favourites: ['security.hash', 'no.such-tool'], workflows: [...exported.workflows, { name: 'Snake', updated: '2026-01-01T00:00:00Z', document: doc('kebab') }] },
      registry,
    );
    const merged = mergeImport(library, incoming, id);
    expect(merged.added).toBe(1);
    expect(merged.skipped).toBe(1);
    expect(merged.library.favourites).toEqual(['text.case', 'security.hash']);
    expect(merged.library.workflows.map((w) => w.name)).toEqual(['Snake', 'Snake (2)']);
  });

  it('imports a single workflow file', () => {
    const parsed = parseExport({ ...doc('upper'), name: 'Shout' }, registry);
    expect(parsed.workflows).toHaveLength(1);
    expect(parsed.workflows[0]!.name).toBe('Shout');
  });

  it('rejects other files', () => {
    expect(() => parseExport({ format: 'x' }, registry)).toThrow('Not a library or workflow file');
    expect(() => parseExport({ format: 'everyday-tools/library', version: 2 }, registry)).toThrow('version 2');
  });

  it('finds a free name', () => {
    expect(uniqueName('A', ['A', 'A (2)'])).toBe('A (3)');
    expect(uniqueName('B', ['A'])).toBe('B');
  });
});
