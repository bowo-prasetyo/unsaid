import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultParams } from '../core/params';
import { jsonFormatter, jwtDecoder } from '../tools/developer';
import { imageInfo } from '../tools/images';
import { hmacGenerator, passwordGenerator, passwordHasher } from '../tools/security';
import { clearDrafts, MAX_INPUT, readDraft, readToolDraft, toolDraft, writeDraft } from './drafts';

/** A sessionStorage stand-in: the tests run in Node. */
class MemoryStorage {
  private items = new Map<string, string>();
  quota = Infinity;
  get length() {
    return this.items.size;
  }
  key(i: number) {
    return [...this.items.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.items.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new DOMException('Quota exceeded', 'QuotaExceededError');
    this.items.set(k, v);
  }
  removeItem(k: string) {
    this.items.delete(k);
  }
  clear() {
    this.items.clear();
  }
}

let store: MemoryStorage;
beforeEach(() => {
  store = new MemoryStorage();
  // Object.keys(sessionStorage) lists its keys in browsers; a Proxy does the same here.
  const storage = new Proxy(store, { ownKeys: (t) => [...(t as unknown as { items: Map<string, string> }).items.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  (globalThis as { window?: unknown }).window = { sessionStorage: storage };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('tool drafts', () => {
  it('keep the input and the settings, and come back sanitised', () => {
    const draft = toolDraft(jsonFormatter, '{"a":1}', { ...defaultParams(jsonFormatter.params), indent: '4' });
    expect(draft).toEqual({ input: '{"a":1}', params: { ...defaultParams(jsonFormatter.params), indent: '4' } });
    writeDraft(`tool:${jsonFormatter.id}`, draft);
    expect(readToolDraft(jsonFormatter)).toEqual(draft);

    // A tampered or outdated draft is checked like any untrusted input.
    writeDraft(`tool:${jsonFormatter.id}`, { input: 42, params: { indent: 'nonsense', unknown: true } });
    expect(readToolDraft(jsonFormatter)).toEqual({ input: '', params: defaultParams(jsonFormatter.params) });
  });

  it('keep nothing when there is nothing to keep', () => {
    expect(toolDraft(jsonFormatter, '', defaultParams(jsonFormatter.params))).toBeUndefined();
    expect(readToolDraft(jsonFormatter)).toBeUndefined();
  });

  it('never keep secret settings, secret inputs, files, or very large inputs', () => {
    expect(toolDraft(hmacGenerator, 'message', { ...defaultParams(hmacGenerator.params), key: 'hunter2' })).toEqual({
      input: 'message',
      params: Object.fromEntries(Object.entries(defaultParams(hmacGenerator.params)).filter(([k]) => k !== 'key')),
    });
    expect(toolDraft(passwordHasher, 'correct horse', defaultParams(passwordHasher.params))).toBeUndefined();
    expect(toolDraft(passwordHasher, 'correct horse', { ...defaultParams(passwordHasher.params), algorithm: 'bcrypt' })).toEqual({
      input: '',
      params: { ...defaultParams(passwordHasher.params), algorithm: 'bcrypt' },
    });
    expect(toolDraft(jwtDecoder, 'eyJ.eyJ.sig', {})).toBeUndefined();
    expect(toolDraft(imageInfo, 'ignored', {})).toBeUndefined();
    expect(toolDraft(jsonFormatter, 'x'.repeat(MAX_INPUT + 1), defaultParams(jsonFormatter.params))).toBeUndefined();

    // Even a draft written some other way does not bring a secret input back.
    writeDraft(`tool:${jwtDecoder.id}`, { input: 'eyJ.eyJ.sig', params: {} });
    expect(readToolDraft(jwtDecoder)?.input).toBe('');
  });

  it('keep a generator’s settings', () => {
    const params = { ...defaultParams(passwordGenerator.params), length: 32 };
    expect(toolDraft(passwordGenerator, '', params)).toEqual({ input: '', params });
  });
});

describe('draft storage', () => {
  it('removes a draft when there is nothing to keep, and clears only drafts', () => {
    writeDraft('a', { x: 1 });
    writeDraft('b', { y: 2 });
    store.setItem('someone-else', 'kept');
    writeDraft('a', undefined);
    expect(readDraft('a')).toBeUndefined();
    expect(readDraft('b')).toEqual({ y: 2 });
    clearDrafts();
    expect(readDraft('b')).toBeUndefined();
    expect(store.getItem('someone-else')).toBe('kept');
  });

  it('survives a full or missing storage', () => {
    writeDraft('a', { x: 1 });
    store.quota = 5;
    writeDraft('a', { x: 'too long to fit' });
    // An old draft is not left behind in place of the new one.
    expect(readDraft('a')).toBeUndefined();
    store.setItem = () => {
      throw new Error('blocked');
    };
    expect(() => writeDraft('a', { x: 1 })).not.toThrow();
    delete (globalThis as { window?: unknown }).window;
    expect(readDraft('a')).toBeUndefined();
    expect(() => writeDraft('a', { x: 1 })).not.toThrow();
    expect(() => clearDrafts()).not.toThrow();
  });

  it('ignores a damaged draft', () => {
    store.setItem('unsaid:draft:a', '{not json');
    expect(readDraft('a')).toBeUndefined();
  });
});
