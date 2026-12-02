import { describe, expect, it } from 'vitest';
import { ToolError } from '../core/types';
import { jsonFormatter, urlEncoder } from './developer';
import { base64Decode, base64Encode, regexMatches } from './impl/developer';
import { parseJson, stringifyJson } from './lib/json';

const run = (tool: typeof jsonFormatter, input: string, params: Record<string, unknown>) =>
  tool.run(input, params as never, { signal: new AbortController().signal });

describe('JSON formatter', () => {
  it('keeps numbers exactly as written', async () => {
    const out = await run(jsonFormatter, '{"id":12345678901234567890,"p":1.50,"e":1E+2}', { indent: '2', sortKeys: false });
    expect(out).toBe('{\n  "id": 12345678901234567890,\n  "p": 1.50,\n  "e": 1E+2\n}');
  });

  it('minifies and sorts keys', async () => {
    expect(await run(jsonFormatter, '{ "b": [1, 2], "a": {} }', { indent: 'minify', sortKeys: true })).toBe('{"a":{},"b":[1,2]}');
  });

  it('round-trips strings with escapes and unicode', () => {
    const text = '{"s":"line\\nbreak \\"quoted\\" \\u00e9 😀"}';
    expect(stringifyJson(parseJson(text), { indent: '' })).toBe(JSON.stringify(JSON.parse(text)));
  });

  it.each([
    ['{"a": 1,}', 'trailing comma before "}" at line 1, column 9'],
    ['{\n  "a": 1\n  "b": 2\n}', 'expected "," or "}" but found """ at line 3, column 3'],
    ["{'a': 1}", 'expected a property name in double quotes'],
    ['[1, 2', 'expected "," or "]" but found end of input'],
    ['{"a": 01}', 'expected "," or "}" but found "1"'],
    ['"tab\there"', 'control character'],
    ['1 2', 'after the end of the JSON value'],
  ])('reports %j with its position', (input, message) => {
    expect(() => parseJson(input)).toThrow(ToolError);
    expect(() => parseJson(input)).toThrow(message);
  });

  it('agrees with JSON.parse on what is valid', () => {
    for (const text of ['0', '-0.5e-3', 'true', 'null', '[]', '{}', '[[[]]]', '"\\/"', ' \n{"a":[null,false]}\t']) {
      expect(JSON.parse(stringifyJson(parseJson(text), { indent: '' }))).toEqual(JSON.parse(text));
    }
  });

  it('rejects deep nesting instead of overflowing the stack', () => {
    expect(() => parseJson('['.repeat(5000) + ']'.repeat(5000))).toThrow('nested more than');
  });
});

describe('Base64', () => {
  // RFC 4648 §10 test vectors.
  it.each([
    ['', ''],
    ['f', 'Zg=='],
    ['fo', 'Zm8='],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg=='],
    ['fooba', 'Zm9vYmE='],
    ['foobar', 'Zm9vYmFy'],
  ])('encodes %j', (text, b64) => {
    expect(base64Encode(text, false)).toBe(b64);
    expect(base64Decode(b64)).toBe(text);
  });

  it('round-trips UTF-8 and the URL-safe alphabet', () => {
    const text = 'Zoë 👋 ?>?';
    expect(base64Decode(base64Encode(text, true))).toBe(text);
    expect(base64Encode('?>?', true)).toBe('Pz4_');
  });

  it('accepts wrapped lines and missing padding', () => {
    expect(base64Decode('Zm9v\nYmE')).toBe('fooba');
  });

  it('rejects bad input clearly', () => {
    expect(() => base64Decode('Zm9v!')).toThrow('"!" is not a Base64 character');
    expect(() => base64Decode('Z')).toThrow('length is wrong');
    expect(() => base64Decode('/w==')).toThrow('not UTF-8 text');
  });
});

describe('URL encoder', () => {
  const url = (input: string, mode: string) => urlEncoder.run(input, { mode }, { signal: new AbortController().signal });
  it('encodes components and full URLs differently', () => {
    expect(url('a b&c/é', 'component')).toBe('a%20b%26c%2F%C3%A9');
    expect(url('https://x.org/a b?q=1&r=é', 'uri')).toBe('https://x.org/a%20b?q=1&r=%C3%A9');
  });
  it('decodes, including form data', () => {
    expect(url('a%20b+c', 'decode')).toBe('a b+c');
    expect(url('a%20b+c', 'decode-form')).toBe('a b c');
  });
  it('explains malformed input', () => {
    expect(() => url('100%', 'decode')).toThrow('position 4');
  });
});

describe('regex tester', () => {
  it('lists matches with index and groups, named where possible', () => {
    const t = regexMatches('a1 b22', '(?<letter>[a-z])(\\d+)', 'u');
    expect(t.columns).toEqual(['#', 'Index', 'Match', 'letter', 'Group 2']);
    expect(t.rows).toEqual([
      ['1', '0', 'a1', 'a', '1'],
      ['2', '3', 'b22', 'b', '22'],
    ]);
  });

  it('ignores non-capturing groups and escaped parentheses when naming', () => {
    const t = regexMatches('(x)y', '\\((?:x)\\)(?<tail>y)', '');
    expect(t.columns).toEqual(['#', 'Index', 'Match', 'tail']);
  });

  it('handles empty matches without looping forever', () => {
    expect(regexMatches('abc', 'x*', '').rows).toHaveLength(4);
  });

  it('reports invalid patterns', () => {
    expect(() => regexMatches('a', '(', '')).toThrow('Invalid pattern');
    expect(() => regexMatches('a', '', '')).toThrow('Enter a pattern');
  });
});
