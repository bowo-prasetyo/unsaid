import { describe, expect, it } from 'vitest';
import { createRegistry, TOOLS } from '../tools';
import { sanitizeParams } from './params';
import { fromText, jsonAsText } from '../tools/adapters';
import { checkSteps, compatibleTools, isCheck, runSteps, typeAfter, type Step } from './pipeline';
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
    // A table or JSON tool can start a workflow: its text input is read as CSV or JSON.
    expect(checkSteps([{ tool: 'data.table-to-csv', params: {} }], registry)).toEqual([null]);
    expect(checkSteps([{ tool: 'images.info', params: {} }], registry)[0]).toMatch('cannot be typed as text');
    expect(checkSteps([{ tool: 'data.json-to-table', params: {} }, { tool: 'data.json-query', params: {} }], registry)[1]).toMatch('needs JSON but the previous step gives a table');
    // JSON feeds text tools as formatted JSON.
    expect(checkSteps([{ tool: 'data.xml-to-json', params: {} }, { tool: 'text.case', params: {} }], registry)).toEqual([null, null]);
    expect(checkSteps([{ tool: 'text.case', params: {} }, { tool: 'security.password', params: {} }], registry)[1]).toMatch('only be the first step');
    expect(checkSteps([{ tool: 'nope', params: {} }, { tool: 'text.case', params: {} }], registry)).toEqual(['Unknown tool "nope"', null]);
  });

  it('runs a chain and keeps every step’s result', async () => {
    const results = await runSteps('[{"a":"x;y","b":2}]', jsonToCsv, registry, { signal });
    expect(results.map((r) => r.status)).toEqual(['ok', 'ok']);
    expect(results[1]).toMatchObject({ result: { type: 'text', value: 'a;b\r\n"x;y";2' } });
  });

  it('reads the first step’s input from text and turns JSON into text between steps', async () => {
    const adapters = { fromText, jsonAsText };
    const steps: Step[] = [
      { tool: 'data.json-query', params: { path: 'a[*]' } },
      { tool: 'data.json-to-table', params: {} },
    ];
    const results = await runSteps('{"a":[{"x":1},{"x":12345678901234567890}]}', steps, registry, { signal, adapters });
    expect(results[1]).toMatchObject({ status: 'ok', result: { type: 'table', value: { columns: ['x'], rows: [['1'], ['12345678901234567890']] } } });
    const csv = await runSteps('name,age\nAda,36', [{ tool: 'data.table-to-json', params: {} }], registry, { signal, adapters });
    expect(csv[0]).toMatchObject({ status: 'ok', result: { value: '[\n  {"name": "Ada", "age": 36}\n]' } });
  });

  it('stops at the first error and skips the rest', async () => {
    const results = await runSteps('not json', jsonToCsv, registry, { signal });
    expect(results[0]).toMatchObject({ status: 'error', message: expect.stringContaining('Invalid JSON') });
    expect(results[1]).toEqual({ status: 'skipped' });
  });

  describe('checks', () => {
    const adapters = { fromText, jsonAsText };
    const checked: Step[] = [
      { tool: 'data.csv-validate', params: {} },
      { tool: 'data.csv-to-table', params: {} },
      { tool: 'data.table-to-json', params: {} },
    ];

    it('are the validators: a report with a verdict', () => {
      const checks = registry.list().filter(isCheck).map((t) => t.id);
      expect(checks.sort()).toEqual(['data.csv-validate', 'data.iban-validate', 'developer.json-schema', 'developer.json-validate']);
    });

    it('pass on what they were given when it is valid', async () => {
      expect(checkSteps(checked, registry)).toEqual([null, null, null]);
      expect(typeAfter(checked, 0, registry)).toBe('text');
      const results = await runSteps('id,name\n1,Ada', checked, registry, { signal, adapters });
      expect(results.map((r) => r.status)).toEqual(['ok', 'ok', 'ok']);
      // The check's own result is its report, with its verdict; the next step got the CSV.
      expect(results[0]).toMatchObject({ result: { type: 'summary' }, verdict: { ok: true, text: 'Valid CSV.' } });
      expect(results[2]).toMatchObject({ result: { type: 'text', value: '[\n  {"id": 1, "name": "Ada"}\n]' } });
    });

    it('let warnings through', async () => {
      const results = await runSteps('id,name\n1, Ada', checked, registry, { signal, adapters });
      expect(results.map((r) => r.status)).toEqual(['ok', 'ok', 'ok']);
      expect(results[0]).toMatchObject({ verdict: { ok: true, text: 'Valid CSV, with warnings below.' } });
    });

    it('stop the workflow with their report when it is not valid', async () => {
      const results = await runSteps('id,name\n1,Ada,x', checked, registry, { signal, adapters });
      expect(results[0]).toMatchObject({ status: 'error', message: 'Not valid CSV: see the problems below. The workflow stops here.', report: { type: 'summary' } });
      expect(results.slice(1)).toEqual([{ status: 'skipped' }, { status: 'skipped' }]);
    });

    it('pass on the previous step’s value as it was, not the text they read', async () => {
      // XML to JSON gives JSON; the JSON validator reads it as text, and the next step still gets JSON.
      const steps: Step[] = [
        { tool: 'data.xml-to-json', params: {} },
        { tool: 'developer.json-validate', params: {} },
        { tool: 'data.json-query', params: { path: 'a' } },
      ];
      expect(checkSteps(steps, registry)).toEqual([null, null, null]);
      expect(typeAfter(steps, 1, registry)).toBe('json');
      const results = await runSteps('<a><b>1</b></a>', steps, registry, { signal, adapters });
      expect(results.map((r) => r.status)).toEqual(['ok', 'ok', 'ok']);
      expect(results[2]).toMatchObject({ result: { type: 'json' } });
    });

    it('as the first step, pass on what they read from the workflow’s text', async () => {
      const steps: Step[] = [
        { tool: 'developer.json-schema', params: { schema: '{"type": "array", "items": {"type": "integer"}}' } },
        { tool: 'data.json-query', params: { path: '[0]' } },
      ];
      expect(checkSteps(steps, registry)).toEqual([null, null]);
      expect(typeAfter(steps, 0, registry)).toBe('json');
      expect((await runSteps('[7, 8]', steps, registry, { signal, adapters }))[1]).toMatchObject({ status: 'ok', result: { type: 'json' } });
      const bad = await runSteps('[7, "8"]', steps, registry, { signal, adapters });
      expect(bad[0]).toMatchObject({ status: 'error', report: { type: 'summary' } });
      expect(bad[1]).toEqual({ status: 'skipped' });
    });

    it('are offered wherever their input fits, and the tools after them fit what they pass on', () => {
      expect(compatibleTools(registry, 'json', false).map((t) => t.id)).toEqual(expect.arrayContaining(['developer.json-schema', 'developer.json-validate']));
      // After a check of a table's CSV, table tools do not fit: it passes on text.
      expect(checkSteps([{ tool: 'data.csv-validate', params: {} }, { tool: 'data.table-to-csv', params: {} }], registry)[1]).toMatch('needs a table but the previous step gives text');
    });
  });

  it('offers only compatible next tools', () => {
    const afterTable = compatibleTools(registry, 'table', false).map((t) => t.id);
    expect(afterTable).toEqual(['data.table-query', 'data.table-to-csv', 'data.table-to-json', 'data.table-to-xml']);
    expect(compatibleTools(registry, 'json', false).map((t) => t.id)).toContain('data.json-query');
    expect(compatibleTools(registry, 'json', false).map((t) => t.id)).toContain('text.case');
    expect(compatibleTools(registry, 'text', true).map((t) => t.id)).not.toContain('images.info');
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

describe('result files', () => {
  it('name a converter’s text after the format it makes, and anything else .txt', async () => {
    const { valueToFile } = await import('./values');
    expect(valueToFile({ type: 'text', value: '[]' }, 'csv-to-json')).toMatchObject({ name: 'csv-to-json.json', type: 'application/json' });
    expect(valueToFile({ type: 'text', value: 'a: 1' }, 'step-2-json-to-yaml')).toMatchObject({ name: 'step-2-json-to-yaml.yaml', type: 'application/yaml' });
    expect(valueToFile({ type: 'text', value: '<a/>' }, 'table-to-xml')).toMatchObject({ name: 'table-to-xml.xml', type: 'application/xml' });
    expect(valueToFile({ type: 'text', value: 'a,b' }, 'table-to-csv')).toMatchObject({ name: 'table-to-csv.csv', type: 'text/csv;charset=utf-8' });
    expect(valueToFile({ type: 'text', value: 'Hello' }, 'case-converter')).toMatchObject({ name: 'case-converter.txt', type: 'text/plain;charset=utf-8' });
  });
});
