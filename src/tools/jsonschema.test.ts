import { Validator as Reference, type SchemaDraft } from '@cfworker/json-schema';
import { describe, expect, it } from 'vitest';
import { parseJson } from './lib/json';
import { checkSchema, compare, dec, isMultiple, validateSchema, type Draft } from './impl/jsonschema';
import { jsonSchemaValidator } from './developer';

type Case = [name: string, schema: unknown, data: unknown, valid: boolean];

const check = (draft: Draft, schema: unknown, data: unknown, formats = true) => validateSchema(parseJson(JSON.stringify(data)), parseJson(JSON.stringify(schema)), { draft, formats });

// Cases in the manner of the JSON Schema Test Suite, each checked for every draft it names. Where
// @cfworker/json-schema (a dev dependency only) supports the draft and the keywords, it must agree.
const ALL: Draft[] = ['4', '6', '7', '2019-09', '2020-12'];
const SIX: Draft[] = ['6', '7', '2019-09', '2020-12'];
const SEVEN: Draft[] = ['7', '2019-09', '2020-12'];
const MODERN: Draft[] = ['2019-09', '2020-12'];

const groups: [Draft[], Case[]][] = [
  [
    ALL,
    [
      ['type string', { type: 'string' }, 'a', true],
      ['type string, number', { type: 'string' }, 1, false],
      ['integer accepts 1', { type: 'integer' }, 1, true],
      ['integer refuses 1.5', { type: 'integer' }, 1.5, false],
      ['number accepts integer', { type: 'number' }, 3, true],
      ['type list', { type: ['string', 'null'] }, null, true],
      ['type list fails', { type: ['string', 'null'] }, false, false],
      ['enum', { enum: [1, 'a', null, { b: [1] }] }, { b: [1] }, true],
      ['enum miss', { enum: [1, 'a'] }, 'b', false],
      ['enum 1 equals 1.0', { enum: [1] }, 1.0, true],
      ['enum false is not 0', { enum: [false] }, 0, false],
      ['multipleOf decimal', { multipleOf: 0.01 }, 19.99, true],
      ['multipleOf decimal fails', { multipleOf: 0.01 }, 1.005, false],
      ['multipleOf integer', { multipleOf: 3 }, 9, true],
      ['multipleOf ignores strings', { multipleOf: 3 }, 'x', true],
      ['maximum', { maximum: 3 }, 3, true],
      ['maximum fails', { maximum: 3 }, 3.5, false],
      ['minimum', { minimum: -2 }, -2, true],
      ['minimum fails', { minimum: -2 }, -2.0001, false],
      ['maxLength counts code points', { maxLength: 2 }, '💩💩', true],
      ['maxLength fails', { maxLength: 2 }, 'abc', false],
      ['minLength', { minLength: 2 }, 'a', false],
      ['pattern is a search', { pattern: 'b' }, 'abc', true],
      ['pattern fails', { pattern: '^b' }, 'abc', false],
      ['pattern ignores numbers', { pattern: '^b' }, 1, true],
      ['maxItems', { maxItems: 1 }, [1, 2], false],
      ['minItems', { minItems: 1 }, [], false],
      ['uniqueItems', { uniqueItems: true }, [1, 2, 1], false],
      ['uniqueItems 1 and 1.0', { uniqueItems: true }, [1, 1.0], false],
      ['uniqueItems objects in any order', { uniqueItems: true }, [{ a: 1, b: 2 }, { b: 2, a: 1 }], false],
      ['uniqueItems different', { uniqueItems: true }, [[1], ['1'], { a: 1 }], true],
      ['maxProperties', { maxProperties: 1 }, { a: 1, b: 2 }, false],
      ['minProperties', { minProperties: 1 }, {}, false],
      ['required', { required: ['a'] }, { b: 1 }, false],
      ['required ignores arrays', { required: ['a'] }, [], true],
      ['properties', { properties: { a: { type: 'string' } } }, { a: 1 }, false],
      ['properties pass', { properties: { a: { type: 'string' } } }, { a: 'x', b: 1 }, true],
      ['patternProperties', { patternProperties: { '^x-': { type: 'integer' } } }, { 'x-a': 1.5 }, false],
      ['additionalProperties false', { properties: { a: {} }, additionalProperties: false }, { a: 1, b: 2 }, false],
      ['additionalProperties with patterns', { properties: { a: {} }, patternProperties: { '^b': {} }, additionalProperties: false }, { a: 1, bb: 2 }, true],
      ['additionalProperties schema', { additionalProperties: { type: 'boolean' } }, { a: true, b: 1 }, false],
      ['allOf', { allOf: [{ minimum: 1 }, { maximum: 2 }] }, 3, false],
      ['anyOf', { anyOf: [{ type: 'string' }, { minimum: 5 }] }, 6, true],
      ['anyOf fails', { anyOf: [{ type: 'string' }, { minimum: 5 }] }, 4, false],
      ['oneOf exactly one', { oneOf: [{ type: 'integer' }, { minimum: 2 }] }, 1, true],
      ['oneOf both', { oneOf: [{ type: 'integer' }, { minimum: 2 }] }, 3, false],
      ['oneOf neither', { oneOf: [{ type: 'integer' }, { minimum: 2 }] }, 1.5, false],
      ['not', { not: { type: 'string' } }, 'a', false],
      ['not passes', { not: { type: 'string' } }, 1, true],
      ['items schema', { items: { type: 'integer' } }, [1, 'a'], false],
      ['items ignores objects', { items: { type: 'integer' } }, { 0: 'a' }, true],
      ['$ref to definitions', { definitions: { pos: { minimum: 0 } }, properties: { a: { $ref: '#/definitions/pos' } } }, { a: -1 }, false],
      ['$ref to the root, recursively', { properties: { child: { $ref: '#' } }, additionalProperties: false }, { child: { child: { bad: 1 } } }, false],
      ['$ref with escaped pointer', { definitions: { 'a/b': { type: 'integer' }, 'c~d': { type: 'string' }, 'e%f': { type: 'null' } }, properties: { x: { $ref: '#/definitions/a~1b' }, y: { $ref: '#/definitions/c~0d' }, z: { $ref: '#/definitions/e%25f' } } }, { x: 1, y: 'a', z: null }, true],
      ['$ref with escaped pointer fails', { definitions: { 'a/b': { type: 'integer' } }, properties: { x: { $ref: '#/definitions/a~1b' } } }, { x: 'a' }, false],
    ],
  ],
  [
    ['4', '6', '7', '2019-09'],
    [
      ['items list', { items: [{ type: 'integer' }, { type: 'string' }] }, [1, 'a', null], true],
      ['items list fails', { items: [{ type: 'integer' }, { type: 'string' }] }, ['a'], false],
      ['additionalItems false', { items: [{}], additionalItems: false }, [1, 2], false],
      ['additionalItems schema', { items: [{}], additionalItems: { type: 'integer' } }, [null, 2, 3], true],
      ['additionalItems without items list is ignored', { items: {}, additionalItems: false }, [1, 2], true],
      ['$ref into an array', { items: [{ type: 'integer' }, { $ref: '#/items/0' }] }, [1, 'a'], false],
    ],
  ],
  [
    ['4', '6', '7'],
    [
      ['dependencies array', { dependencies: { a: ['b'] } }, { a: 1 }, false],
      ['dependencies schema', { dependencies: { a: { required: ['c'] } } }, { a: 1, c: 1 }, true],
    ],
  ],
  [
    ['4'],
    [
      ['draft-04 nested id changes the base', { id: 'http://example.com/root.json', definitions: { a: { id: 'nested/', definitions: { b: { id: 'b.json', type: 'integer' } } } }, properties: { p: { $ref: 'nested/b.json' } } }, { p: 'x' }, false],
      ['draft-04 exclusiveMaximum is a flag', { maximum: 3, exclusiveMaximum: true }, 3, false],
      ['draft-04 exclusiveMinimum is a flag', { minimum: 3, exclusiveMinimum: true }, 3.1, true],
      ['draft-04 id', { id: 'http://x.y/a.json', definitions: { b: { id: '#foo', type: 'string' } }, $ref: '#foo' }, 1, false],
    ],
  ],
  [
    SIX,
    [
      ['nested $id changes the base', { $id: 'http://example.com/root.json', definitions: { a: { $id: 'nested/', definitions: { b: { $id: 'b.json', type: 'integer' } } } }, properties: { p: { $ref: 'nested/b.json' } } }, { p: 'x' }, false],
      ['nested $id changes the base, passing', { $id: 'http://example.com/root.json', definitions: { a: { $id: 'nested/', definitions: { b: { $id: 'b.json', type: 'integer' } } } }, properties: { p: { $ref: 'nested/b.json' } } }, { p: 1 }, true],
      ['exclusiveMaximum', { exclusiveMaximum: 3 }, 3, false],
      ['exclusiveMaximum passes', { exclusiveMaximum: 3 }, 2.9999, true],
      ['exclusiveMinimum', { exclusiveMinimum: 3 }, 3, false],
      ['const', { const: { a: [1, 2] } }, { a: [1, 2] }, true],
      ['const fails', { const: { a: [1, 2] } }, { a: [2, 1] }, false],
      ['const 1 equals 1.0', { const: 1 }, 1.0, true],
      ['contains', { contains: { minimum: 5 } }, [1, 6], true],
      ['contains none', { contains: { minimum: 5 } }, [1, 2], false],
      ['contains empty array', { contains: {} }, [], false],
      ['propertyNames', { propertyNames: { maxLength: 3 } }, { abcd: 1 }, false],
      ['propertyNames passes', { propertyNames: { pattern: '^[a-z]+$' } }, { abc: 1 }, true],
      ['boolean schema true', true, 'anything', true],
      ['boolean schema false', false, 'anything', false],
      ['items false', { items: false }, [1], false],
      ['items false allows empty', { items: false }, [], true],
      ['properties with false', { properties: { a: false } }, { a: 1 }, false],
    ],
  ],
  [
    ['6', '7'],
    [
      ['$id anchor in definitions', { $id: 'http://x.y/root.json', definitions: { a: { $id: '#foo', type: 'integer' } }, properties: { p: { $ref: '#foo' } } }, { p: 'a' }, false],
      ['$ref prevents a sibling $id from changing the base', { $id: 'http://example.com/base/', definitions: { foo: { $id: 'http://example.com/foo.json', type: 'string' }, base_foo: { $id: 'foo.json', type: 'number' } }, allOf: [{ $id: 'http://example.com/', $ref: 'foo.json' }] }, 'a', false],
      ['$ref prevents a sibling $id from changing the base, passing', { $id: 'http://example.com/base/', definitions: { foo: { $id: 'http://example.com/foo.json', type: 'string' }, base_foo: { $id: 'foo.json', type: 'number' } }, allOf: [{ $id: 'http://example.com/', $ref: 'foo.json' }] }, 1, true],
      ['$ref ignores its siblings', { definitions: { a: { type: 'integer' } }, properties: { p: { $ref: '#/definitions/a', maximum: 1 } } }, { p: 5 }, true],
    ],
  ],
  [
    SEVEN,
    [
      ['if then', { if: { type: 'integer' }, then: { minimum: 3 } }, 2, false],
      ['if then passes non-integers', { if: { type: 'integer' }, then: { minimum: 3 } }, 'a', true],
      ['if else', { if: { type: 'integer' }, else: { type: 'string' } }, null, false],
      ['then without if is ignored', { then: false }, 1, true],
      ['else without if is ignored', { else: false }, 1, true],
    ],
  ],
  [
    MODERN,
    [
      ['$ref with a sibling $id', { $id: 'http://example.com/base/', $defs: { foo: { $id: 'http://example.com/foo.json', type: 'string' }, base_foo: { $id: 'foo.json', type: 'number' } }, allOf: [{ $id: 'http://example.com/', $ref: 'foo.json' }] }, 1, false],
      ['$ref with siblings', { $defs: { a: { type: 'integer' } }, properties: { p: { $ref: '#/$defs/a', maximum: 1 } } }, { p: 5 }, false],
      ['$anchor', { $defs: { a: { $anchor: 'num', type: 'number' } }, properties: { p: { $ref: '#num' } } }, { p: 'a' }, false],
      ['$anchor in embedded resource', { $id: 'http://x.y/root', $defs: { a: { $id: 'other', $defs: { b: { $anchor: 'here', type: 'string' } } } }, $ref: 'other#here' }, 1, false],
      ['dependentRequired', { dependentRequired: { a: ['b'] } }, { a: 1 }, false],
      ['dependentRequired passes', { dependentRequired: { a: ['b'] } }, { b: 1 }, true],
      ['dependentSchemas', { dependentSchemas: { a: { properties: { b: { type: 'string' } } } } }, { a: 1, b: 2 }, false],
      ['minContains', { contains: { const: 1 }, minContains: 2 }, [1, 2], false],
      ['minContains passes', { contains: { const: 1 }, minContains: 2 }, [1, 1], true],
      ['maxContains', { contains: { const: 1 }, maxContains: 1 }, [1, 1], false],
      ['minContains 0', { contains: { const: 1 }, minContains: 0 }, [2], true],
      ['unevaluatedProperties false', { properties: { a: {} }, unevaluatedProperties: false }, { a: 1, b: 1 }, false],
      ['unevaluatedProperties sees allOf', { allOf: [{ properties: { a: {} } }], unevaluatedProperties: false }, { a: 1 }, true],
      ['unevaluatedProperties sees $ref', { $defs: { x: { properties: { a: {} } } }, $ref: '#/$defs/x', unevaluatedProperties: false }, { a: 1 }, true],
      ['unevaluatedProperties ignores failed anyOf branch', { anyOf: [{ properties: { a: { type: 'string' } }, required: ['a'] }, { properties: { b: {} }, required: ['b'] }], unevaluatedProperties: false }, { a: 1, b: 1 }, false],
      ['unevaluatedProperties with both anyOf branches', { anyOf: [{ properties: { a: {} } }, { properties: { b: {} } }], unevaluatedProperties: false }, { a: 1, b: 1 }, true],
      ['unevaluatedProperties with if then', { if: { properties: { kind: { const: 'x' } } }, then: { properties: { x: {} } }, else: { properties: { y: {} } }, unevaluatedProperties: false }, { kind: 'x', x: 1 }, true],
      ['unevaluatedProperties with if else', { if: { properties: { kind: { const: 'x' } }, required: ['kind'] }, then: { properties: { x: {} } }, else: { properties: { y: {} } }, unevaluatedProperties: false }, { kind: 'y', y: 1 }, false],
      ['unevaluatedProperties not sees through not', { not: { not: { properties: { a: {} } } }, unevaluatedProperties: false }, { a: 1 }, false],
      ['unevaluatedProperties schema', { properties: { a: {} }, unevaluatedProperties: { type: 'string' } }, { a: 1, b: 'x' }, true],
      ['unevaluatedProperties nested is separate', { properties: { o: { properties: { a: {} } } }, unevaluatedProperties: false }, { o: { a: 1, b: 2 } }, true],
      ['unevaluatedProperties after additionalProperties', { additionalProperties: true, unevaluatedProperties: false }, { a: 1 }, true],
      ['unevaluatedItems false', { unevaluatedItems: false }, [1], false],
      ['unevaluatedItems with items', { items: { type: 'integer' }, unevaluatedItems: false }, [1, 2], true],
      ['unevaluatedItems sees allOf', { allOf: [{ items: {} }], unevaluatedItems: false }, [1], true],
    ],
  ],
  [
    ['2019-09'],
    [
      ['unevaluatedItems with items list', { items: [{}], unevaluatedItems: false }, [1, 2], false],
      // contains counts towards unevaluatedItems only from 2020-12.
      ['unevaluatedItems does not see contains', { contains: { type: 'string' }, unevaluatedItems: { type: 'integer' } }, ['a', 1], false],
      ['unevaluatedItems with additionalItems', { items: [{}], additionalItems: {}, unevaluatedItems: false }, [1, 2], true],
      [
        '$recursiveRef',
        {
          $id: 'http://x.y/tree',
          $recursiveAnchor: true,
          $defs: { node: { $id: 'node', $recursiveAnchor: true, type: 'object', properties: { children: { type: 'array', items: { $recursiveRef: '#' } } } } },
          allOf: [{ $ref: 'node' }],
          properties: { name: { type: 'string' } },
        },
        { name: 'a', children: [{ name: 1 }] },
        false,
      ],
    ],
  ],
  [
    ['2020-12'],
    [
      ['prefixItems', { prefixItems: [{ type: 'integer' }, { type: 'string' }] }, [1, 'a', null], true],
      ['prefixItems fails', { prefixItems: [{ type: 'integer' }] }, ['a'], false],
      ['items after prefixItems', { prefixItems: [{}], items: { type: 'integer' } }, [null, 1, 'a'], false],
      ['items false after prefixItems', { prefixItems: [{}], items: false }, [1, 2], false],
      ['unevaluatedItems with prefixItems', { prefixItems: [{}], unevaluatedItems: false }, [1, 2], false],
      ['unevaluatedItems with contains', { contains: { type: 'string' }, unevaluatedItems: { type: 'integer' } }, ['a', 1], true],
      ['unevaluatedItems with contains fails', { contains: { type: 'string' }, unevaluatedItems: { type: 'integer' } }, ['a', null], false],
    ],
  ],
];

const REFERENCE: Partial<Record<Draft, SchemaDraft>> = { '4': '4', '7': '7', '2019-09': '2019-09', '2020-12': '2020-12' };
/**
 * Where @cfworker/json-schema differs from the specifications, so it is not asked: the JSON Schema
 * Test Suite's draft7/ref.json has the $id case, and 2019-09's unevaluatedItems ignores contains.
 */
const REFERENCE_DIFFERS = new Set(['$ref prevents a sibling $id from changing the base', '$ref prevents a sibling $id from changing the base, passing', 'unevaluatedItems does not see contains']);

describe('JSON Schema validation', () => {
  for (const [drafts, cases] of groups)
    for (const draft of drafts)
      describe(`draft ${draft}`, () => {
        it.each(cases)('%s', (name, schema, data, valid) => {
          expect(check(draft, schema, data).problems).toEqual([]);
          expect(check(draft, schema, data).valid, name).toBe(valid);
          const ref = REFERENCE[draft];
          if (ref && !REFERENCE_DIFFERS.has(name)) {
            const copy = JSON.parse(JSON.stringify(schema));
            expect(new Reference(copy, ref, false).validate(data).valid, `@cfworker/json-schema on ${name}`).toBe(valid);
          }
        });
      });

  it('follows $dynamicRef to the outermost $dynamicAnchor', () => {
    // A generic list whose items are filled in by the schema that uses it (2020-12's dynamic references).
    const list = { $id: 'http://x.y/list', $defs: { item: { $dynamicAnchor: 'item', not: true } }, type: 'array', items: { $dynamicRef: '#item' } };
    const strings = { $id: 'http://x.y/strings', $defs: { list, item: { $dynamicAnchor: 'item', type: 'string' } }, $ref: 'list' };
    expect(check('2020-12', strings, ['a', 'b']).valid).toBe(true);
    expect(check('2020-12', strings, ['a', 1]).valid).toBe(false);
    // Used on its own, the list allows no items.
    expect(check('2020-12', { ...list, $defs: { ...list.$defs } }, ['a']).valid).toBe(false);
    // Without a matching $dynamicAnchor at the target, it is an ordinary reference.
    const plain = { $id: 'http://x.y/p', $defs: { a: { $anchor: 'item', type: 'string' }, b: { $id: 'b', $defs: { i: { $dynamicAnchor: 'item', type: 'integer' } } } }, $dynamicRef: '#item' };
    expect(check('2020-12', plain, 'a').valid).toBe(true);
  });

  it('compares numbers as the decimals they are written as', () => {
    expect(compare(dec('12345678901234567890'), dec('12345678901234567891'))).toBe(-1);
    expect(compare(dec('1.0'), dec('1'))).toBe(0);
    expect(compare(dec('-0'), dec('0'))).toBe(0);
    expect(compare(dec('1e999999999'), dec('2'))).toBe(1);
    expect(compare(dec('-1e-999999999'), dec('0'))).toBe(-1);
    expect(isMultiple(dec('0.3'), dec('0.1'))).toBe(true);
    expect(isMultiple(dec('19.99'), dec('0.01'))).toBe(true);
    expect(isMultiple(dec('1e308'), dec('0.0001'))).toBe(true);
    expect(isMultiple(dec('1e999999999'), dec('3'))).toBe(false);
    expect(isMultiple(dec('1e999999999'), dec('5'))).toBe(true);
    expect(isMultiple(dec('0.0075'), dec('0.0001'))).toBe(true);
    expect(isMultiple(dec('0.00751'), dec('0.0001'))).toBe(false);
    const big = parseJson('{"maximum": 12345678901234567890}');
    expect(validateSchema(parseJson('12345678901234567891'), big, { draft: '2020-12', formats: true }).valid).toBe(false);
  });

  it.each<[string, string, boolean]>([
    ['date-time', '2026-02-28T23:59:59Z', true],
    ['date-time', '2026-02-29T00:00:00Z', false],
    ['date-time', '2024-02-29t10:00:00.5+05:30', true],
    ['date-time', '2026-01-01T00:00:00', false],
    ['date-time', '1998-12-31T23:59:60Z', true],
    ['date-time', '1998-12-31T15:59:60-08:00', true],
    ['date-time', '1998-12-31T22:59:60Z', false],
    ['date', '2026-04-31', false],
    ['date', '2026-4-01', false],
    ['time', '08:30:00+01:00', true],
    ['time', '24:00:00Z', false],
    ['duration', 'P1Y2M3DT4H5M6S', true],
    ['duration', 'P2W', true],
    ['duration', 'PT', false],
    ['duration', 'P1Y2W', false],
    ['email', 'ada@example.com', true],
    ['email', 'first.last+tag@sub.example.org', true],
    ['email', '"a b"@example.com', true],
    ['email', 'a@[IPv6:::1]', true],
    ['email', 'ada.example.com', false],
    ['email', 'a..b@example.com', false],
    ['email', '.a@example.com', false],
    ['idn-email', '실례@실례.테스트', true],
    ['hostname', 'www.example.com', true],
    ['hostname', '-a.example.com', false],
    ['hostname', `${'a'.repeat(64)}.com`, false],
    ['ipv4', '192.168.0.1', true],
    ['ipv4', '192.168.0.01', false],
    ['ipv4', '256.1.1.1', false],
    ['ipv6', '::1', true],
    ['ipv6', '2001:db8::8a2e:370:7334', true],
    ['ipv6', '::ffff:192.168.0.1', true],
    ['ipv6', '1:2:3:4:5:6:7:8:9', false],
    ['ipv6', '1::2::3', false],
    ['ipv6', '12345::', false],
    ['uri', 'https://example.com/a?b=c#d', true],
    ['uri', 'urn:isbn:0451450523', true],
    ['uri', 'http://[2001:db8::1]:80/', true],
    ['uri', '//example.com/a', false],
    ['uri', 'https://example.com/a b', false],
    ['uri', '\\\\WINDOWS\\fileshare', false],
    ['uri', 'http://example.com/%zz', false],
    ['uri-reference', '../a/b?c', true],
    ['uri-reference', '#frag', true],
    ['uri-reference', 'a#b#c', false],
    ['iri', 'http://ƒøø.ßår/?∂éœ=πîx#πîüx', true],
    ['uri-template', 'http://example.com/{user}/{+path}{?q,lang}', true],
    ['uri-template', 'http://example.com/{user', false],
    ['uuid', '2EB8AA08-AA98-11EA-B4AA-73B441D16380', true],
    ['uuid', '2eb8aa08-aa98-11ea-b4aa-73b441d1638', false],
    ['json-pointer', '/a~1b/0', true],
    ['json-pointer', '/a~2', false],
    ['json-pointer', 'a', false],
    ['relative-json-pointer', '1/a', true],
    ['relative-json-pointer', '0#', true],
    ['relative-json-pointer', '/a', false],
    ['regex', '^[a-z]+$', true],
    ['regex', '^(abc]', false],
  ])('format %s: %s is %s', (format, value, valid) => {
    expect(check('2020-12', { format }, value).valid).toBe(valid);
    // Turned off, formats are not checked.
    expect(check('2020-12', { format }, value, false).valid).toBe(true);
  });
});

const items = (schema: unknown, data: unknown, options = { draft: 'auto' as const, formats: true }) => checkSchema(parseJson(JSON.stringify(data)), JSON.stringify(schema), options);

describe('JSON Schema validator results', () => {
  it('says where each error is in the data and in the schema', () => {
    const result = items({ properties: { a: { type: 'array', items: { minimum: 1 } } }, required: ['b'] }, { a: [3, 0] });
    expect(result[0]).toEqual({ label: 'Draft', value: '2020-12', note: 'No $schema, so the latest' });
    expect(result.find((i) => i.label === 'Errors')).toMatchObject({ value: '2', tone: 'fail' });
    expect(result).toContainEqual({ label: '$.a[1]', value: '0 is less than the minimum, 1.', note: '#/properties/a/items/minimum', tone: 'fail', prose: true });
    expect(result).toContainEqual({ label: '$', value: 'The required property "b" is missing.', note: '#/required', tone: 'fail', prose: true });
  });

  it('reports errors through $ref at the schema location they come from', () => {
    const result = items({ $defs: { id: { type: 'string', minLength: 3 } }, properties: { id: { $ref: '#/$defs/id' } } }, { id: 'ab' });
    expect(result).toContainEqual(expect.objectContaining({ label: '$.id', value: 'Is 2 characters long; the fewest allowed is 3.', note: '#/$defs/id/minLength' }));
  });

  it('explains anyOf and oneOf failures with each option’s first reason', () => {
    const none = items({ anyOf: [{ type: 'string' }, { type: 'object', required: ['id'] }] }, {});
    expect(none).toContainEqual(expect.objectContaining({ label: '$', value: 'Matches none of the 2 schemas in anyOf. 1: $: Has type object, but the schema allows string. · 2: $: The required property "id" is missing.' }));
    const many = items({ oneOf: [{ type: 'number' }, { type: 'integer' }] }, 1);
    expect(many).toContainEqual(expect.objectContaining({ value: 'Matches 2 of the schemas in oneOf (numbers 1, 2), but must match exactly one.' }));
  });

  it('reads the draft from $schema, and says so', () => {
    expect(items({ $schema: 'http://json-schema.org/draft-07/schema#' }, 1)[0]).toMatchObject({ value: 'draft-07', note: 'From $schema' });
    expect(items({ $schema: 'https://spec.openapis.org/oas/3.1/dialect/base' }, 1)[0]).toMatchObject({ value: '2020-12' });
    expect(items({ $schema: 'http://json-schema.org/draft-07/schema#' }, 1, { draft: '2019-09' as never, formats: true })[0]).toMatchObject({ value: '2019-09', note: 'Chosen in the settings' });
    expect(items({ $schema: 'http://json-schema.org/draft-03/schema#' }, 1)).toContainEqual(expect.objectContaining({ note: 'Schema error', tone: 'fail' }));
  });

  it('finds mistakes in the schema before checking the data', () => {
    const result = items({ type: 'strng', properties: { a: { minimum: '1' }, b: { pattern: '(' } }, required: 'a', $ref: '#/$defs/missing' }, {});
    const problems = result.filter((i) => i.note === 'Schema error');
    expect(problems.map((i) => i.label)).toEqual(['#/type', '#/required', '#/properties/a/minimum', '#/properties/b/pattern', '#/$ref']);
    expect(problems[0]!.value).toBe('“strng” is not a JSON Schema type. The types are string, number, integer, boolean, null, array, object.');
    expect(problems[2]!.value).toBe('minimum must be a number.');
    expect(problems[4]!.value).toBe('The reference #/$defs/missing points to nothing in the schema.');
    expect(result.find((i) => i.label === 'Errors')).toBeUndefined();
  });

  it('does not fetch other documents, and says what to do', () => {
    const result = items({ $ref: 'https://example.com/address.json' }, {});
    expect(result).toContainEqual(expect.objectContaining({ label: '#/$ref', note: 'Schema error', value: expect.stringContaining('Unsaid does not fetch other documents') }));
  });

  it('stops on a reference loop instead of running forever', () => {
    const result = items({ $defs: { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' } }, $ref: '#/$defs/a' }, 1);
    expect(result).toContainEqual(expect.objectContaining({ note: 'Schema error', value: expect.stringContaining('refers back to itself') }));
    // Recursion that goes deeper into the data is fine.
    expect(items({ properties: { next: { $ref: '#' } } }, { next: { next: { next: {} } } }).find((i) => i.label === 'Errors')).toMatchObject({ value: '0' });
  });

  it('warns about typos, keywords of another draft, $ref siblings in draft-07 and formats it does not know', () => {
    const typo = items({ properties: { a: { type: 'string', maxLenght: 3 } }, requried: ['a'] }, { a: 'abcd' });
    expect(typo).toContainEqual(expect.objectContaining({ label: '#/properties/a/maxLenght', tone: 'warn', value: 'maxLenght is not a JSON Schema keyword, so it is ignored. Did you mean maxLength?' }));
    expect(typo).toContainEqual(expect.objectContaining({ label: '#/requried', value: expect.stringContaining('Did you mean required?') }));
    const draft7 = items({ $schema: 'http://json-schema.org/draft-07/schema#', prefixItems: [{}], properties: { a: { $ref: '#/definitions/a', maximum: 3 } }, definitions: { a: {} } }, {});
    expect(draft7).toContainEqual(expect.objectContaining({ label: '#/prefixItems', value: 'prefixItems is not a keyword in draft-07, so it is ignored. It is one in 2020-12.' }));
    expect(draft7).toContainEqual(expect.objectContaining({ label: '#/properties/a', value: expect.stringContaining('keywords next to $ref are ignored: maximum') }));
    expect(items({ format: 'postcode' }, 'x')).toContainEqual(expect.objectContaining({ tone: 'warn', value: 'The format “postcode” is not one Unsaid knows, so it was not checked.' }));
    // Extensions and annotations are not typos.
    expect(items({ 'x-internal': true, nullable: true, example: 1, readOnly: true }, 1).filter((i) => i.tone === 'warn')).toEqual([]);
  });

  it('points out items as a list in 2020-12', () => {
    expect(items({ items: [{ type: 'string' }] }, ['a'])).toContainEqual(expect.objectContaining({ label: '#/items', note: 'Schema error', value: expect.stringContaining('use prefixItems') }));
  });

  it('refuses a schema that is not JSON, or none', () => {
    expect(() => checkSchema(parseJson('1'), '', { draft: 'auto', formats: true })).toThrow('Paste a JSON Schema');
    expect(() => checkSchema(parseJson('1'), '{"type": }', { draft: 'auto', formats: true })).toThrow(/^The schema is not valid JSON\. Invalid JSON: .* at line 1, column 10\.$/);
  });

  it('lists at most 100 errors', () => {
    const result = items({ items: { type: 'string' } }, Array.from({ length: 150 }, (_, i) => i));
    expect(result.filter((i) => i.tone === 'fail' && i.label.startsWith('$['))).toHaveLength(100);
    expect(result.at(-1)).toMatchObject({ label: '…', value: 'and 50 more errors' });
  });

  it('runs as a tool on its example, with a verdict', async () => {
    const tool = jsonSchemaValidator;
    const result = await tool.run(parseJson(tool.example!), { draft: 'auto', formats: true, ...tool.exampleParams } as never, { signal: new AbortController().signal });
    const summary = result as unknown as { label: string; value: string }[];
    const errors = summary.filter((i) => i.label.startsWith('$'));
    expect(errors.map((i) => `${i.label}: ${i.value}`)).toEqual([
      '$.email: Is not a valid email.',
      '$.items[1].sku: Does not match the pattern ^[A-Z]{3}-\\d{3}$.',
      '$.items[1].qty: 0 is less than the minimum, 1.',
      '$.items[1].price: 1.005 is not a multiple of 0.01.',
      '$.status: Is "sent", which is not one of the allowed values: "new", "paid", "shipped".',
      '$.note: This property is not allowed: the schema lists the properties an object may have (additionalProperties is false).',
    ]);
    expect(tool.verdict!(result as never)).toEqual({ ok: false, text: 'Not valid against the schema.' });
    expect(tool.verdict!(items({}, 1) as never)).toEqual({ ok: true, text: 'Valid against the schema.' });
    expect(tool.verdict!(items({ type: 'nope' }, 1) as never)).toEqual({ ok: false, text: 'The schema has errors, so the JSON was not checked.' });
  });
});
