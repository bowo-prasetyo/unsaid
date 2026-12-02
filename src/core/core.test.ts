import { describe, expect, it } from 'vitest';
import { createRegistry, TOOLS } from '../tools';
import { sanitizeParams } from './params';
import { checkSteps, compatibleTools, runSteps, type Step } from './pipeline';
import { Registry } from './registry';
import { decodeFragment, encodeFragment, fromDocument, toDocument } from './share';
import { defineTool } from './types';
import { formatNumber } from './values';

const registry = createRegistry();
const signal = new AbortController().signal;

describe('registry', () => {
  it('accepts every tool', () => {
    expect(registry.list()).toHaveLength(TOOLS.length);
  });

  it('rejects reserved and duplicate slugs', () => {
    const tool = (id: string, slug: string) => defineTool({ id, slug, category: 'text', title: 't', summary: 's', input: 'text', output: 'text', params: [], run: (s) => s });
    expect(() => new Registry([tool('text.a', 'workflow')])).toThrow('reserved');
    expect(() => new Registry([tool('text.a', 'x'), tool('text.b', 'x')])).toThrow('Duplicate slug');
    expect(() => new Registry([tool('data.a', 'x')])).toThrow('category');
  });

  it('every tool has an example or takes no input, and its defaults are valid', async () => {
    for (const tool of registry.list()) {
      if (tool.input === 'text') expect(tool.example, tool.id).toBeTruthy();
      expect(sanitizeParams(tool.params, {})).toEqual(Object.fromEntries(tool.params.map((p) => [p.key, p.default])));
    }
  });

  it('every text tool runs on its example', async () => {
    for (const tool of registry.list().filter((t) => t.input === 'text')) {
      await expect(Promise.resolve(tool.run(tool.example, sanitizeParams(tool.params, tool.exampleParams), { signal })), tool.id).resolves.toBeDefined();
    }
  });

  it('searches titles and keywords', () => {
    expect(registry.search('sha256').map((t) => t.id)).toEqual(['security.hash', 'security.hmac']);
    expect(registry.search('md5').map((t) => t.id)).toEqual(['security.hash']);
    expect(registry.search('json csv').map((t) => t.id)).toContain('data.json-to-table');
  });
});

describe('workflows', () => {
  const jsonToCsv: Step[] = [
    { tool: 'data.json-to-table', params: {} },
    { tool: 'data.table-to-csv', params: { delimiter: 'semicolon' } },
  ];

  it('type-checks chains', () => {
    expect(checkSteps(jsonToCsv, registry)).toEqual([null, null]);
    expect(checkSteps([{ tool: 'data.table-to-csv', params: {} }], registry)[0]).toMatch('needs table but the previous step gives text');
    expect(checkSteps([{ tool: 'text.case', params: {} }, { tool: 'security.password', params: {} }], registry)[1]).toMatch('only be the first step');
    expect(checkSteps([{ tool: 'nope', params: {} }, { tool: 'text.case', params: {} }], registry)).toEqual(['Unknown tool "nope"', null]);
  });

  it('runs a chain and keeps every step’s result', async () => {
    const results = await runSteps('[{"a":"x;y","b":2}]', jsonToCsv, registry, { signal });
    expect(results.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(results[1]).toMatchObject({ result: { type: 'text', value: 'a;b\r\n"x;y";2' } });
  });

  it('stops at the first error and skips the rest', async () => {
    const results = await runSteps('not json', jsonToCsv, registry, { signal });
    expect(results[0]).toMatchObject({ status: 'error', message: expect.stringContaining('Invalid JSON') });
    expect(results[1]).toEqual({ status: 'skipped' });
  });

  it('offers only compatible next tools', () => {
    const afterTable = compatibleTools(registry, 'table', false).map((t) => t.id);
    expect(afterTable).toEqual(['data.table-query', 'data.table-to-csv', 'data.table-to-json']);
    expect(compatibleTools(registry, 'text', true).map((t) => t.id)).toContain('security.password');
  });
});

describe('share format', () => {
  it('round-trips through the URL fragment, without the input unless asked', () => {
    const steps = [{ tool: 'text.case', params: { mode: 'snake' } }];
    const doc = toDocument(steps, registry);
    expect(doc.input).toBeUndefined();
    const decoded = decodeFragment(`#${encodeFragment(toDocument(steps, registry, { input: 'Zoë 👋' }))}`, registry);
    expect(decoded?.steps).toEqual(steps);
    expect(decoded?.input).toBe('Zoë 👋');
  });

  it('sanitises parameters from untrusted documents', () => {
    const doc = fromDocument({ format: 'everyday-tools/workflow', version: 1, steps: [{ tool: 'text.case', params: { mode: 'evil', extra: 1 } }] }, registry);
    expect(doc.steps[0]!.params).toEqual({ mode: 'title' });
  });

  it('rejects other documents', () => {
    expect(() => fromDocument({ format: 'x' }, registry)).toThrow('Not a workflow file');
    expect(() => fromDocument({ format: 'everyday-tools/workflow', version: 9, steps: [] }, registry)).toThrow('version 9');
    expect(() => decodeFragment('#w=!!!', registry)).not.toThrow(); // not base64url: no match, so no workflow
    expect(() => decodeFragment('#w=abc', registry)).toThrow('damaged');
    expect(decodeFragment('#other', registry)).toBeNull();
  });
});

describe('formatNumber', () => {
  it('hides floating point noise', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(1234567.5)).toBe('1,234,567.5');
    expect(formatNumber(1.5e-10)).toBe('1.5e-10');
  });
});

describe('search ranking', () => {
  it('puts title matches first', () => {
    expect(registry.search('time').slice(0, 3).map((t) => t.title)).toEqual(['Time zone converter', 'Unix timestamp converter', 'Time duration converter']);
    expect(registry.search('json')[0]!.title).toBe('JSON formatter');
  });
});
