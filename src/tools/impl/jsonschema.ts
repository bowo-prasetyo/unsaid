// JSON Schema validation without eval (the CSP forbids it, so not Ajv): drafts 4, 6, 7, 2019-09
// and 2020-12, interpreted over the parsed JSON (src/tools/lib/json.ts). Numbers are compared as
// the decimals they are written as, so multipleOf 0.01 and 20-digit integers are exact.
import { tm, tmn } from '../../i18n/messages';
import { ToolError, type SummaryItem } from '../../core/types';
import { parseJson, type JsonNode } from '../lib/json';

export type Draft = '4' | '6' | '7' | '2019-09' | '2020-12';
export const DRAFTS: readonly Draft[] = ['2020-12', '2019-09', '7', '6', '4'];

export interface SchemaOptions {
  /** 'auto' reads $schema, else 2020-12. */
  draft: 'auto' | Draft;
  /** Check "format" (email, date, uri…) as an assertion. */
  formats: boolean;
}

/** Errors listed one by one; past this, one line says how many more. */
const MAX_ERRORS = 100;
/** Where a pasted schema's relative $id and $ref are resolved from. Never fetched. */
const DEFAULT_BASE = 'https://unsaid.invalid/schema.json';

// ---------------------------------------------------------------------------
// Values: decimals and equality
// ---------------------------------------------------------------------------

/** A JSON number as an exact decimal: (-1 if neg) × digits × 10^exp, with no trailing zeros in digits. */
interface Dec {
  neg: boolean;
  digits: bigint;
  exp: number;
}

const decCache = new Map<string, Dec>();

export function dec(raw: string): Dec {
  let d = decCache.get(raw);
  if (d) return d;
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw)!;
  const [, sign, whole, fraction = '', e = '0'] = m;
  let s = (whole! + fraction).replace(/^0+/, '');
  let exp = Number(e) - fraction.length;
  if (s === '') d = { neg: false, digits: 0n, exp: 0 };
  else {
    const trimmed = s.replace(/0+$/, '');
    exp += s.length - trimmed.length;
    s = trimmed;
    d = { neg: sign === '-', digits: BigInt(s), exp };
  }
  if (decCache.size > 10000) decCache.clear();
  decCache.set(raw, d);
  return d;
}

const digitCount = (n: bigint) => n.toString().length;

function compareAbs(a: Dec, b: Dec): number {
  if (a.digits === 0n || b.digits === 0n) return a.digits === b.digits ? 0 : a.digits === 0n ? -1 : 1;
  // Compare orders of magnitude first, so 1e999999999 never builds a huge number.
  const oa = digitCount(a.digits) + a.exp;
  const ob = digitCount(b.digits) + b.exp;
  if (oa !== ob) return oa < ob ? -1 : 1;
  const e = Math.min(a.exp, b.exp);
  const x = a.digits * 10n ** BigInt(a.exp - e);
  const y = b.digits * 10n ** BigInt(b.exp - e);
  return x === y ? 0 : x < y ? -1 : 1;
}

export function compare(a: Dec, b: Dec): number {
  const sa = a.digits === 0n ? 0 : a.neg ? -1 : 1;
  const sb = b.digits === 0n ? 0 : b.neg ? -1 : 1;
  if (sa !== sb) return sa < sb ? -1 : 1;
  if (sa === 0) return 0;
  const c = compareAbs(a, b);
  return sa < 0 ? -c : c;
}

const isInteger = (d: Dec) => d.digits === 0n || d.exp >= 0;

function modPow(base: bigint, exp: number, mod: bigint): bigint {
  let result = 1n % mod;
  let b = base % mod;
  let e = exp;
  while (e > 0) {
    if (e & 1) result = (result * b) % mod;
    b = (b * b) % mod;
    e = Math.floor(e / 2);
  }
  return result;
}

/** Whether a is an integer multiple of m (m > 0), exactly. */
export function isMultiple(a: Dec, m: Dec): boolean {
  if (a.digits === 0n) return true;
  if (a.exp >= m.exp) return ((a.digits % m.digits) * modPow(10n, a.exp - m.exp, m.digits)) % m.digits === 0n;
  const k = m.exp - a.exp;
  if (k >= digitCount(a.digits)) return false;
  return a.digits % (m.digits * 10n ** BigInt(k)) === 0n;
}

const objectCache = new WeakMap<JsonNode, Map<string, JsonNode>>();

/** An object's members by key; a repeated key keeps its last value, as most parsers do. */
function members(node: JsonNode & { t: 'object' }): Map<string, JsonNode> {
  let m = objectCache.get(node);
  if (!m) {
    m = new Map(node.entries);
    objectCache.set(node, m);
  }
  return m;
}

export function equal(a: JsonNode, b: JsonNode): boolean {
  if (a.t !== b.t) return false;
  switch (a.t) {
    case 'number':
      return compare(dec(a.raw), dec((b as { raw: string }).raw)) === 0;
    case 'string':
    case 'boolean':
      return a.v === (b as { v: unknown }).v;
    case 'null':
      return true;
    case 'array': {
      const items = (b as { items: JsonNode[] }).items;
      return a.items.length === items.length && a.items.every((x, i) => equal(x, items[i]!));
    }
    case 'object': {
      const x = members(a);
      const y = members(b as JsonNode & { t: 'object' });
      if (x.size !== y.size) return false;
      for (const [k, v] of x) {
        const w = y.get(k);
        if (!w || !equal(v, w)) return false;
      }
      return true;
    }
  }
}

/** A key that is the same for equal values (for uniqueItems on long lists). */
function canonical(n: JsonNode): string {
  switch (n.t) {
    case 'number': {
      const d = dec(n.raw);
      return d.digits === 0n ? 'n0' : `n${d.neg ? '-' : ''}${d.digits}e${d.exp}`;
    }
    case 'string':
      return `s${JSON.stringify(n.v)}`;
    case 'boolean':
      return n.v ? 't' : 'f';
    case 'null':
      return 'z';
    case 'array':
      return `[${n.items.map(canonical).join(',')}]`;
    case 'object':
      return `{${[...members(n)]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
        .join(',')}}`;
  }
}

/** A value as short JSON, for messages. */
function show(n: JsonNode, max = 40): string {
  const s = n.t === 'number' ? n.raw : n.t === 'string' ? JSON.stringify(n.v) : n.t === 'boolean' ? String(n.v) : n.t === 'null' ? 'null' : n.t === 'array' ? `[…${n.items.length}]` : '{…}';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const typeOf = (n: JsonNode): string => (n.t === 'number' ? (isInteger(dec(n.raw)) ? 'integer' : 'number') : n.t);

const step = (path: string, key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`);
const escapePointer = (key: string) => key.replace(/~/g, '~0').replace(/\//g, '~1');
const codePoints = (s: string) => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};

const regexCache = new Map<string, RegExp | string>();

/** A pattern as ECMA-262 with the u flag (as the drafts say), or why it is not one. */
function regex(pattern: string): RegExp | string {
  let r = regexCache.get(pattern);
  if (r === undefined) {
    try {
      r = new RegExp(pattern, 'u');
    } catch (e) {
      r = e instanceof Error ? e.message : String(e);
    }
    if (regexCache.size > 1000) regexCache.clear();
    regexCache.set(pattern, r);
  }
  return r;
}

// ---------------------------------------------------------------------------
// Formats
// ---------------------------------------------------------------------------

const daysIn = (y: number, m: number) => (m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);

function isDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo);
}

function isTime(s: string): boolean {
  const m = /^(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:([zZ])|([+-])(\d{2}):(\d{2}))$/.exec(s);
  if (!m) return false;
  const [h, mi, sec] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [oh, om] = m[4] ? [0, 0] : [Number(m[6]), Number(m[7])];
  if (h > 23 || mi > 59 || sec > 60 || oh > 23 || om > 59) return false;
  if (sec === 60) {
    // A leap second is the last second of a day in UTC.
    const sign = m[5] === '-' ? 1 : -1;
    const utc = (((h * 60 + mi + sign * (oh * 60 + om)) % 1440) + 1440) % 1440;
    return utc === 23 * 60 + 59;
  }
  return true;
}

const isDateTime = (s: string) => {
  const t = s.search(/[tT]/);
  return t > 0 && isDate(s.slice(0, t)) && isTime(s.slice(t + 1));
};

const LABEL = /^(?!-)[A-Za-z0-9-]{1,63}(?<!-)$/;
const isHostname = (s: string) => s.length > 0 && s.replace(/\.$/, '').length <= 253 && s.replace(/\.$/, '').split('.').every((l) => LABEL.test(l));
const IDN_LABEL = /^(?!-)[\p{L}\p{M}\p{N}-]{1,63}(?<!-)$/u;
const isIdnHostname = (s: string) => s.length > 0 && s.replace(/[.。．｡]$/, '').split(/[.。．｡]/).every((l) => IDN_LABEL.test(l));

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

function isIpv6(s: string): boolean {
  if (!/^[0-9A-Fa-f:.]+$/.test(s)) return false;
  const halves = s.split('::');
  if (halves.length > 2) return false;
  const groups = (part: string) => (part === '' ? [] : part.split(':'));
  const parts = halves.flatMap(groups);
  let count = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (i === parts.length - 1 && p.includes('.')) {
      if (!IPV4.test(p) || (halves.length === 2 && halves[1] === '' && i < groups(halves[0]!).length - 1)) return false;
      count += 2;
    } else if (/^[0-9A-Fa-f]{1,4}$/.test(p)) count++;
    else return false;
  }
  return halves.length === 2 ? count < 8 : count === 8;
}

const ATEXT = "A-Za-z0-9!#$%&'*+/=?^_`{|}~\\-";
const LOCAL = new RegExp(`^(?:[${ATEXT}]+(?:\\.[${ATEXT}]+)*|"(?:[^"\\\\\\r\\n]|\\\\.)*")$`);
const IDN_LOCAL = new RegExp(`^(?:[${ATEXT}\\u0080-\\u{10FFFF}]+(?:\\.[${ATEXT}\\u0080-\\u{10FFFF}]+)*|"(?:[^"\\\\\\r\\n]|\\\\.)*")$`, 'u');

function isEmail(s: string, idn: boolean): boolean {
  const at = s.lastIndexOf('@');
  if (at <= 0) return false;
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  if (!(idn ? IDN_LOCAL : LOCAL).test(local)) return false;
  const literal = /^\[(?:IPv6:(.+)|(.+))\]$/.exec(domain);
  if (literal) return literal[1] !== undefined ? isIpv6(literal[1]) : IPV4.test(literal[2]!);
  return idn ? isIdnHostname(domain) : isHostname(domain);
}

const URI_CHARS = "A-Za-z0-9\\-._~:/?#\\[\\]@!$&'()*+,;=";
const PCT = '%[0-9A-Fa-f]{2}';

function isUriLike(s: string, opts: { absolute: boolean; iri: boolean }): boolean {
  const chars = opts.iri ? `${URI_CHARS}\\u00A0-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{EFFFF}` : URI_CHARS;
  if (!new RegExp(`^(?:[${chars}]|${PCT})*$`, 'u').test(s)) return false;
  if ((s.match(/#/g) ?? []).length > 1) return false;
  const scheme = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(s);
  if (opts.absolute && !scheme) return false;
  // Without a scheme, a colon before the first slash would be read as one (RFC 3986 §4.2).
  if (!scheme && /^[^/?#]*:/.test(s)) return false;
  const rest = scheme ? s.slice(scheme[0].length) : s;
  const authority = /^\/\/([^/?#]*)/.exec(rest);
  if (authority) {
    const host = authority[1]!.replace(/^[^@]*@/, '');
    const bracket = /^\[([^\]]*)\](?::\d*)?$/.exec(host);
    if (bracket) return isIpv6(bracket[1]!) || /^v[0-9A-Fa-f]+\./.test(bracket[1]!);
    if (/[[\]]/.test(host)) return false;
    if (!/^[^:]*(?::\d*)?$/.test(host)) return false;
  }
  // Brackets belong only around an IP literal in the authority.
  const afterAuthority = authority ? rest.slice(authority[0].length) : rest;
  return !/[[\]]/.test(afterAuthority.replace(/#.*$/, '').replace(/\?.*$/, '')) || false;
}

function isUriTemplate(s: string): boolean {
  let i = 0;
  while (i < s.length) {
    const open = s.indexOf('{', i);
    const literal = s.slice(i, open < 0 ? s.length : open);
    if (/[}\s"'<>\\^`|]/.test(literal)) return false;
    if (open < 0) return true;
    const close = s.indexOf('}', open);
    if (close < 0) return false;
    const expr = s.slice(open + 1, close);
    if (!/^[+#./;?&=,!@|]?(?:[A-Za-z0-9_]|%[0-9A-Fa-f]{2})(?:\.?(?:[A-Za-z0-9_]|%[0-9A-Fa-f]{2}))*(?::[1-9]\d{0,3}|\*)?(?:,(?:[A-Za-z0-9_]|%[0-9A-Fa-f]{2})(?:\.?(?:[A-Za-z0-9_]|%[0-9A-Fa-f]{2}))*(?::[1-9]\d{0,3}|\*)?)*$/.test(expr))
      return false;
    i = close + 1;
  }
  return true;
}

const FORMATS: Record<string, (s: string) => boolean> = {
  'date-time': isDateTime,
  date: isDate,
  time: isTime,
  duration: (s) => /^P(?!$)(?:(?:\d+Y)?(?:\d+M)?(?:\d+D)?(?:T(?=\d)(?:\d+H)?(?:\d+M)?(?:\d+S)?)?|\d+W)$/.test(s),
  email: (s) => isEmail(s, false),
  'idn-email': (s) => isEmail(s, true),
  hostname: isHostname,
  'idn-hostname': isIdnHostname,
  ipv4: (s) => IPV4.test(s),
  ipv6: isIpv6,
  uri: (s) => isUriLike(s, { absolute: true, iri: false }),
  'uri-reference': (s) => isUriLike(s, { absolute: false, iri: false }),
  iri: (s) => isUriLike(s, { absolute: true, iri: true }),
  'iri-reference': (s) => isUriLike(s, { absolute: false, iri: true }),
  'uri-template': isUriTemplate,
  uuid: (s) => /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/.test(s),
  'json-pointer': (s) => /^(?:\/(?:[^~/]|~[01])*)*$/.test(s),
  'relative-json-pointer': (s) => /^(?:0|[1-9]\d*)(?:#|(?:\/(?:[^~/]|~[01])*)*)$/.test(s),
  regex: (s) => typeof regex(s) !== 'string',
};

/** The formats this checks, for the tool's About text and tests. */
export const FORMAT_NAMES = Object.keys(FORMATS);

// ---------------------------------------------------------------------------
// Keywords by draft
// ---------------------------------------------------------------------------

const ANNOTATIONS = ['title', 'description', 'default', 'examples', '$comment', 'readOnly', 'writeOnly', 'deprecated', 'contentMediaType', 'contentEncoding', 'contentSchema'];
const COMMON = [
  ...['type', 'enum', 'multipleOf', 'maximum', 'minimum', 'exclusiveMaximum', 'exclusiveMinimum', 'maxLength', 'minLength', 'pattern'],
  ...['maxItems', 'minItems', 'uniqueItems', 'items', 'maxProperties', 'minProperties', 'required', 'properties', 'patternProperties'],
  ...['additionalProperties', 'allOf', 'anyOf', 'oneOf', 'not', 'format', '$ref', '$schema', 'definitions', 'title', 'description', 'default'],
];
const KEYWORDS: Record<Draft, Set<string>> = {
  '4': new Set([...COMMON, 'id', 'additionalItems', 'dependencies']),
  '6': new Set([...COMMON, '$id', 'additionalItems', 'dependencies', 'const', 'contains', 'propertyNames', 'examples']),
  '7': new Set([...COMMON, '$id', 'additionalItems', 'dependencies', 'const', 'contains', 'propertyNames', 'if', 'then', 'else', ...ANNOTATIONS]),
  '2019-09': new Set([
    ...COMMON,
    ...['$id', '$anchor', '$defs', '$vocabulary', '$recursiveRef', '$recursiveAnchor', 'additionalItems', 'const', 'contains', 'propertyNames', 'if', 'then', 'else'],
    ...['dependentRequired', 'dependentSchemas', 'unevaluatedProperties', 'unevaluatedItems', 'maxContains', 'minContains', ...ANNOTATIONS],
  ]),
  '2020-12': new Set([
    ...COMMON,
    ...['$id', '$anchor', '$defs', '$vocabulary', '$dynamicRef', '$dynamicAnchor', 'prefixItems', 'const', 'contains', 'propertyNames', 'if', 'then', 'else'],
    ...['dependentRequired', 'dependentSchemas', 'unevaluatedProperties', 'unevaluatedItems', 'maxContains', 'minContains', ...ANNOTATIONS],
  ]),
};
/** Not JSON Schema, but common and harmless (OpenAPI's): never reported as typos. */
const EXTENSIONS = new Set(['nullable', 'discriminator', 'xml', 'externalDocs', 'example', '$defs', 'definitions']);
const DRAFT_NAME: Record<Draft, string> = { '4': 'draft-04', '6': 'draft-06', '7': 'draft-07', '2019-09': '2019-09', '2020-12': '2020-12' };
const atLeast = (d: Draft, min: Draft) => DRAFTS.indexOf(d) <= DRAFTS.indexOf(min);

const SCHEMA_URIS: [RegExp, Draft][] = [
  [/^https?:\/\/json-schema\.org\/draft-04\/schema#?$/, '4'],
  [/^https?:\/\/json-schema\.org\/draft-06\/schema#?$/, '6'],
  [/^https?:\/\/json-schema\.org\/draft-07\/schema#?$/, '7'],
  [/^https?:\/\/json-schema\.org\/draft\/2019-09\/schema#?$/, '2019-09'],
  [/^https?:\/\/json-schema\.org\/draft\/2020-12\/schema#?$/, '2020-12'],
];

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1]!.toLowerCase() === b[j - 1]!.toLowerCase() ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length]!;
}

// ---------------------------------------------------------------------------
// Reading the schema: identifiers, anchors and mistakes
// ---------------------------------------------------------------------------

/** A mistake in the schema itself: validation does not start until there are none. */
class SchemaProblem extends Error {
  constructor(
    message: string,
    readonly at: string,
  ) {
    super(message);
  }
}

interface Problem {
  at: string;
  message: string;
}

const MUST = {
  number: () => tm('tools.code.schema.mustNumber', 'a number'),
  positive: () => tm('tools.code.schema.mustPositive', 'a number greater than 0'),
  count: () => tm('tools.code.schema.mustCount', 'a whole number, 0 or more'),
  string: () => tm('tools.code.schema.mustString', 'a string'),
  strings: () => tm('tools.code.schema.mustStrings', 'a list of strings'),
  boolean: () => tm('tools.code.schema.mustBoolean', 'true or false'),
  schema: () => tm('tools.code.schema.mustSchema', 'a schema: an object, true or false'),
  schemas: () => tm('tools.code.schema.mustSchemas', 'a list of one or more schemas'),
  object: () => tm('tools.code.schema.mustObject', 'an object'),
  array: () => tm('tools.code.schema.mustArray', 'a list'),
};

const SINGLE = ['not', 'if', 'then', 'else', 'additionalProperties', 'additionalItems', 'unevaluatedProperties', 'unevaluatedItems', 'contains', 'propertyNames', 'contentSchema'];
const LISTS = ['allOf', 'anyOf', 'oneOf', 'prefixItems'];
const MAPS = ['properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas'];
const COUNTS = ['maxLength', 'minLength', 'maxItems', 'minItems', 'maxProperties', 'minProperties', 'maxContains', 'minContains'];
const TYPES = ['string', 'number', 'integer', 'boolean', 'null', 'array', 'object'];

interface Index {
  resources: Map<string, JsonNode>;
  anchors: Map<string, JsonNode>;
  dynamicAnchors: Map<string, JsonNode>;
  base: WeakMap<JsonNode, string>;
  pointer: WeakMap<JsonNode, string>;
  /** Schema objects that start a schema resource (have an identifier). */
  roots: WeakSet<JsonNode>;
}

function splitUri(uri: string): [string, string] {
  const hash = uri.indexOf('#');
  return hash < 0 ? [uri, ''] : [uri.slice(0, hash), uri.slice(hash + 1)];
}

function resolveUri(ref: string, base: string): string | undefined {
  try {
    return new URL(ref, base).href;
  } catch {
    return undefined;
  }
}

class Reader {
  readonly index: Index = { resources: new Map(), anchors: new Map(), dynamicAnchors: new Map(), base: new WeakMap(), pointer: new WeakMap(), roots: new WeakSet() };
  readonly problems: Problem[] = [];
  readonly warnings: Problem[] = [];
  readonly refs: { ref: string; base: string; at: string }[] = [];
  readonly formatsUsed = new Set<string>();

  constructor(readonly draft: Draft) {}

  private problem(at: string, message: string) {
    if (this.problems.length < MAX_ERRORS) this.problems.push({ at, message });
  }

  private must(at: string, keyword: string, what: string) {
    this.problem(`${at}/${escapePointer(keyword)}`, tm('tools.code.schema.mustBe', '{{keyword}} must be {{what}}.', { keyword, what }));
  }

  read(root: JsonNode) {
    const start = root.t === 'object' ? this.idOf(root) : undefined;
    const base = (start && resolveUri(start, DEFAULT_BASE)) || DEFAULT_BASE;
    this.index.resources.set(splitUri(base)[0], root);
    this.walk(root, splitUri(base)[0], '#', true);
  }

  private idOf(node: JsonNode & { t: 'object' }): string | undefined {
    const m = members(node);
    if (!atLeast(this.draft, '2019-09') && m.has('$ref')) return undefined;
    const id = m.get(this.draft === '4' ? 'id' : '$id');
    return id?.t === 'string' ? id.v : undefined;
  }

  /** Records pointers and base URIs everywhere; checks keywords and identifiers only where a schema is. */
  private walk(node: JsonNode, base: string, at: string, isSchema: boolean) {
    this.index.pointer.set(node, at);
    if (node.t === 'array') {
      node.items.forEach((item, i) => this.walk(item, base, `${at}/${i}`, false));
      return;
    }
    if (node.t !== 'object') return;
    if (!isSchema) {
      this.index.base.set(node, base);
      for (const [k, v] of node.entries) this.walk(v, base, `${at}/${escapePointer(k)}`, false);
      return;
    }
    const m = members(node);
    const id = this.idOf(node);
    if (id !== undefined) {
      const resolved = resolveUri(id, base);
      if (!resolved) this.problem(`${at}/${this.draft === '4' ? 'id' : '$id'}`, tm('tools.code.schema.badId', 'The identifier {{id}} is not a valid URI.', { id }));
      else {
        const [doc, fragment] = splitUri(resolved);
        if (!atLeast(this.draft, '2019-09') && id.startsWith('#')) this.index.anchors.set(`${base}#${fragment}`, node);
        else {
          base = doc;
          this.index.resources.set(doc, node);
          this.index.roots.add(node);
          if (fragment && !atLeast(this.draft, '2019-09')) this.index.anchors.set(`${doc}#${fragment}`, node);
        }
      }
    }
    this.index.base.set(node, base);
    for (const key of ['$anchor', ...(this.draft === '2020-12' ? ['$dynamicAnchor'] : [])]) {
      const a = m.get(key);
      if (!a || !atLeast(this.draft, '2019-09')) continue;
      if (a.t !== 'string' || !/^[A-Za-z_][-A-Za-z0-9._]*$/.test(a.v)) {
        this.problem(`${at}/${key}`, tm('tools.code.schema.badAnchor', '{{keyword}} must be a name: a letter or _, then letters, digits, -, _ or dots.', { keyword: key }));
        continue;
      }
      this.index.anchors.set(`${base}#${a.v}`, node);
      if (key === '$dynamicAnchor') this.index.dynamicAnchors.set(`${base}#${a.v}`, node);
    }
    this.check(m, base, at);
    for (const [k, v] of node.entries) {
      const here = `${at}/${escapePointer(k)}`;
      if (SINGLE.includes(k) || (k === 'items' && v.t !== 'array')) this.walk(v, base, here, true);
      else if (LISTS.includes(k) || (k === 'items' && v.t === 'array')) {
        if (v.t === 'array') {
          this.index.pointer.set(v, here);
          v.items.forEach((s, i) => this.walk(s, base, `${here}/${i}`, true));
        }
      } else if (MAPS.includes(k) || k === 'dependencies') {
        if (v.t === 'object') {
          this.index.pointer.set(v, here);
          this.index.base.set(v, base);
          for (const [name, s] of v.entries) this.walk(s, base, `${here}/${escapePointer(name)}`, k !== 'dependencies' || s.t !== 'array');
        }
      } else this.walk(v, base, here, false);
    }
  }

  private check(m: Map<string, JsonNode>, base: string, at: string) {
    const d = this.draft;
    const known = KEYWORDS[d];
    const isSchema = (v: JsonNode) => v.t === 'object' || v.t === 'boolean';
    for (const [k, v] of m) {
      if (!known.has(k)) {
        this.unknown(k, at);
        continue;
      }
      if (COUNTS.includes(k) && !(v.t === 'number' && isInteger(dec(v.raw)) && !dec(v.raw).neg)) this.must(at, k, MUST.count());
      else if (k === 'multipleOf' && !(v.t === 'number' && !dec(v.raw).neg && dec(v.raw).digits !== 0n)) this.must(at, k, MUST.positive());
      else if ((k === 'maximum' || k === 'minimum') && v.t !== 'number') this.must(at, k, MUST.number());
      else if ((k === 'exclusiveMaximum' || k === 'exclusiveMinimum') && v.t !== (d === '4' ? 'boolean' : 'number')) this.must(at, k, d === '4' ? MUST.boolean() : MUST.number());
      else if (k === 'uniqueItems' && v.t !== 'boolean') this.must(at, k, MUST.boolean());
      else if ((k === 'format' || k === '$ref' || k === '$dynamicRef' || k === '$schema') && v.t !== 'string') this.must(at, k, MUST.string());
      else if (k === '$recursiveRef' && !(v.t === 'string' && v.v === '#')) this.problem(`${at}/${k}`, tm('tools.code.schema.recursiveRef', '$recursiveRef must be "#".'));
      else if (k === '$recursiveAnchor' && v.t !== 'boolean') this.must(at, k, MUST.boolean());
      else if (k === 'enum' && v.t !== 'array') this.must(at, k, MUST.array());
      else if (k === 'required' && !(v.t === 'array' && v.items.every((s) => s.t === 'string'))) this.must(at, k, MUST.strings());
      else if (k === 'type') {
        const names = v.t === 'string' ? [v.v] : v.t === 'array' && v.items.every((s) => s.t === 'string') ? v.items.map((s) => (s as { v: string }).v) : undefined;
        if (!names) this.must(at, k, MUST.strings());
        else
          for (const name of names)
            if (!TYPES.includes(name)) this.problem(`${at}/type`, tm('tools.code.schema.badType', '“{{name}}” is not a JSON Schema type. The types are {{types}}.', { name, types: TYPES.join(', ') }));
      } else if (k === 'pattern') {
        if (v.t !== 'string') this.must(at, k, MUST.string());
        else this.pattern(v.v, `${at}/pattern`);
      } else if (k === 'patternProperties' && v.t === 'object') for (const [p] of v.entries) this.pattern(p, `${at}/patternProperties/${escapePointer(p)}`);
      else if (k === 'items' && v.t === 'array' && d === '2020-12')
        this.problem(`${at}/items`, tm('tools.code.schema.itemsList', 'In 2020-12, items takes one schema, for every item. For a schema for each position, use prefixItems.'));
      else if (k === 'items' && !(isSchema(v) || (v.t === 'array' && v.items.every(isSchema)))) this.must(at, k, MUST.schema());
      else if (SINGLE.includes(k) && !isSchema(v)) this.must(at, k, MUST.schema());
      else if (LISTS.includes(k) && !(v.t === 'array' && (v.items.length > 0 || k === 'prefixItems') && v.items.every(isSchema))) this.must(at, k, MUST.schemas());
      else if (MAPS.includes(k) && !(v.t === 'object' && v.entries.every(([, s]) => isSchema(s)))) this.must(at, k, MUST.object());
      else if (k === 'dependentRequired' && !(v.t === 'object' && v.entries.every(([, s]) => s.t === 'array' && s.items.every((x) => x.t === 'string')))) this.must(at, k, MUST.object());
      else if (k === 'dependencies' && !(v.t === 'object' && v.entries.every(([, s]) => isSchema(s) || (s.t === 'array' && s.items.every((x) => x.t === 'string'))))) this.must(at, k, MUST.object());
      if (k === 'format' && v.t === 'string') this.formatsUsed.add(v.v);
      if ((k === '$ref' || k === '$dynamicRef') && v.t === 'string') this.refs.push({ ref: v.v, base, at: `${at}/${k}` });
      if (k === '$recursiveRef' && v.t === 'string') this.refs.push({ ref: v.v, base, at: `${at}/${k}` });
    }
    if (!atLeast(d, '2019-09') && m.has('$ref')) {
      const ignored = [...m.keys()].filter((k) => k !== '$ref' && known.has(k) && !['$comment', 'title', 'description', 'definitions', 'default', 'examples', '$schema', '$id', 'id', 'readOnly', 'writeOnly'].includes(k));
      if (ignored.length)
        this.warnings.push({ at, message: tm('tools.code.schema.refSiblings', 'In {{draft}}, keywords next to $ref are ignored: {{keywords}}. Put them in an allOf with the $ref, or use 2019-09 or later.', { draft: DRAFT_NAME[d], keywords: ignored.join(', ') }) });
    }
  }

  private pattern(p: string, at: string) {
    const r = regex(p);
    if (typeof r === 'string') this.problem(at, tm('tools.code.schema.badPattern', 'The pattern {{pattern}} is not a valid regular expression: {{reason}}', { pattern: p, reason: r }));
  }

  private unknown(k: string, at: string) {
    if (EXTENSIONS.has(k) || ANNOTATIONS.includes(k) || k.startsWith('x-')) return;
    const other = DRAFTS.find((d) => KEYWORDS[d].has(k));
    if (other) {
      this.warnings.push({ at: `${at}/${escapePointer(k)}`, message: tm('tools.code.schema.otherDraft', '{{keyword}} is not a keyword in {{draft}}, so it is ignored. It is one in {{other}}.', { keyword: k, draft: DRAFT_NAME[this.draft], other: DRAFT_NAME[other] }) });
      return;
    }
    if (k.length < 4) return;
    let best: string | undefined;
    let bestDistance = 3;
    for (const known of KEYWORDS[this.draft]) {
      const dist = distance(k, known);
      if (dist < bestDistance) [best, bestDistance] = [known, dist];
    }
    if (best) this.warnings.push({ at: `${at}/${escapePointer(k)}`, message: tm('tools.code.schema.typo', '{{keyword}} is not a JSON Schema keyword, so it is ignored. Did you mean {{suggestion}}?', { keyword: k, suggestion: best }) });
  }
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

interface Failure {
  /** Where in the data, as $.items[0].id. */
  at: string;
  /** Where in the schema, as #/properties/items/items/minimum. */
  schemaAt: string;
  message: string;
}

interface Result {
  errors: Failure[];
  /** Properties evaluated here, for unevaluatedProperties; true for all. */
  props?: Set<string> | true;
  /** Items evaluated here, for unevaluatedItems: the first n, plus those in itemSet; true for all. */
  items?: number | true;
  itemSet?: Set<number>;
}

function absorb(into: Result, from: Result) {
  into.errors.push(...from.errors);
  if (from.errors.length) return;
  if (from.props === true) into.props = true;
  else if (from.props && into.props !== true) into.props = new Set([...(into.props ?? []), ...from.props]);
  if (from.items === true || into.items === true) into.items = true;
  else if (from.items !== undefined) into.items = Math.max(into.items ?? 0, from.items);
  if (from.itemSet) into.itemSet = new Set([...(into.itemSet ?? []), ...from.itemSet]);
}

const firstReason = (r: Result) => {
  const e = r.errors[0];
  return e ? `${e.at}: ${e.message}` : '';
};

class Validator {
  private readonly active = new Set<string>();
  readonly unknownFormats = new Set<string>();

  constructor(
    private readonly draft: Draft,
    private readonly index: Index,
    private readonly formats: boolean,
  ) {}

  private fail(r: Result, schema: JsonNode, keyword: string, at: string, message: string) {
    const where = this.index.pointer.get(schema) ?? '#';
    r.errors.push({ at, schemaAt: keyword ? `${where}/${escapePointer(keyword)}` : where, message });
  }

  resolve(ref: string, base: string): JsonNode {
    const uri = resolveUri(ref, base);
    if (uri === undefined) throw new SchemaProblem(tm('tools.code.schema.badRef', 'The reference {{ref}} is not a valid URI.', { ref }), '#');
    const [doc, fragment] = splitUri(uri);
    const resource = this.index.resources.get(doc);
    if (!resource)
      throw new SchemaProblem(
        tm('tools.code.schema.remoteRef', 'The reference {{ref}} is to another document, {{doc}}. Unsaid does not fetch other documents: paste the schema with what it refers to in $defs.', {
          ref,
          doc: doc === DEFAULT_BASE ? ref : doc,
        }),
        '#',
      );
    if (fragment === '') return resource;
    if (fragment.startsWith('/')) {
      let node: JsonNode | undefined = resource;
      for (const raw of fragment.slice(1).split('/')) {
        let key: string;
        try {
          key = decodeURIComponent(raw).replace(/~1/g, '/').replace(/~0/g, '~');
        } catch {
          key = raw;
        }
        node = node?.t === 'object' ? members(node).get(key) : node?.t === 'array' && /^(?:0|[1-9]\d*)$/.test(key) ? node.items[Number(key)] : undefined;
      }
      if (node) return node;
    } else {
      const anchored = this.index.anchors.get(`${doc}#${fragment}`);
      if (anchored) return anchored;
    }
    throw new SchemaProblem(tm('tools.code.schema.missingRef', 'The reference {{ref}} points to nothing in the schema.', { ref }), '#');
  }

  /** The base URI a schema reached by a reference is read from. */
  private baseOf(node: JsonNode, fallback: string) {
    return this.index.base.get(node) ?? fallback;
  }

  validate(schema: JsonNode, value: JsonNode, at: string, scope: readonly string[]): Result {
    const r: Result = { errors: [] };
    if (schema.t === 'boolean') {
      if (!schema.v) this.fail(r, schema, '', at, tm('tools.code.schema.falseSchema', 'No value is allowed here: the schema is false.'));
      return r;
    }
    if (schema.t !== 'object') return r;
    const m = members(schema);
    const d = this.draft;
    const base = this.baseOf(schema, DEFAULT_BASE);
    if (this.index.roots.has(schema) && scope[scope.length - 1] !== base) scope = [...scope, base];

    const loopKey = `${this.index.pointer.get(schema)}|${at}`;
    if (this.active.has(loopKey))
      throw new SchemaProblem(tm('tools.code.schema.loop', 'The schema refers back to itself at {{at}} without checking anything in between, so it would never finish.', { at: this.index.pointer.get(schema) ?? '#' }), this.index.pointer.get(schema) ?? '#');
    this.active.add(loopKey);
    try {
      const ref = m.get('$ref');
      if (ref?.t === 'string') {
        const target = this.resolve(ref.v, base);
        absorb(r, this.validate(target, value, at, [...scope, this.baseOf(target, base)]));
        if (!atLeast(d, '2019-09')) return r;
      }
      const dynamic = d === '2020-12' ? m.get('$dynamicRef') : undefined;
      if (dynamic?.t === 'string') {
        let target = this.resolve(dynamic.v, base);
        const fragment = splitUri(resolveUri(dynamic.v, base) ?? '')[1];
        const anchor = target.t === 'object' ? members(target).get('$dynamicAnchor') : undefined;
        if (/^[A-Za-z_]/.test(fragment) && anchor?.t === 'string' && anchor.v === fragment)
          for (const outer of scope) {
            const found = this.index.dynamicAnchors.get(`${outer}#${fragment}`);
            if (found) {
              target = found;
              break;
            }
          }
        absorb(r, this.validate(target, value, at, [...scope, this.baseOf(target, base)]));
      }
      const recursive = d === '2019-09' ? m.get('$recursiveRef') : undefined;
      if (recursive?.t === 'string') {
        let target = this.resolve(recursive.v, base);
        const anchored = (n: JsonNode | undefined) => n?.t === 'object' && members(n).get('$recursiveAnchor')?.t === 'boolean' && (members(n).get('$recursiveAnchor') as { v: boolean }).v;
        if (anchored(target))
          for (const outer of scope) {
            const root = this.index.resources.get(outer);
            if (anchored(root)) {
              target = root!;
              break;
            }
          }
        absorb(r, this.validate(target, value, at, [...scope, this.baseOf(target, base)]));
      }

      this.assertions(r, schema, m, value, at);
      this.applicators(r, schema, m, value, at, scope);
      if (value.t === 'object') this.objectKeywords(r, schema, m, value, at, scope);
      if (value.t === 'array') this.arrayKeywords(r, schema, m, value, at, scope);
      // unevaluated* see what every other keyword of this schema (and the subschemas that passed) covered.
      if (atLeast(d, '2019-09')) this.unevaluated(r, schema, m, value, at, scope);
      return r;
    } finally {
      this.active.delete(loopKey);
    }
  }

  private assertions(r: Result, s: JsonNode, m: Map<string, JsonNode>, value: JsonNode, at: string) {
    const d = this.draft;
    const type = m.get('type');
    if (type) {
      const allowed = type.t === 'string' ? [type.v] : type.t === 'array' ? type.items.map((x) => (x as { v: string }).v) : [];
      const actual = typeOf(value);
      if (!allowed.some((t) => t === actual || (t === 'number' && actual === 'integer')))
        this.fail(r, s, 'type', at, tm('tools.code.schema.type', 'Has type {{actual}}, but the schema allows {{expected}}.', { actual, expected: allowed.join(', ') }));
    }
    const en = m.get('enum');
    if (en?.t === 'array' && !en.items.some((x) => equal(x, value))) {
      const list = en.items.slice(0, 10).map((x) => show(x)).join(', ') + (en.items.length > 10 ? ', …' : '');
      this.fail(r, s, 'enum', at, tm('tools.code.schema.enum', 'Is {{value}}, which is not one of the allowed values: {{values}}.', { value: show(value), values: list }));
    }
    const constant = atLeast(d, '6') ? m.get('const') : undefined;
    if (constant && !equal(constant, value)) this.fail(r, s, 'const', at, tm('tools.code.schema.const', 'Is {{value}}, but must be {{expected}}.', { value: show(value), expected: show(constant) }));

    if (value.t === 'number') {
      const v = dec(value.raw);
      const num = (k: string) => {
        const n = m.get(k);
        return n?.t === 'number' ? n : undefined;
      };
      const mult = num('multipleOf');
      if (mult && dec(mult.raw).digits !== 0n && !isMultiple(v, dec(mult.raw)))
        this.fail(r, s, 'multipleOf', at, tm('tools.code.schema.multipleOf', '{{value}} is not a multiple of {{n}}.', { value: value.raw, n: mult.raw }));
      const flag = (k: string) => m.get(k)?.t === 'boolean' && (m.get(k) as { v: boolean }).v;
      const max = num('maximum');
      if (max) {
        const c = compare(v, dec(max.raw));
        if (d === '4' && flag('exclusiveMaximum') ? c >= 0 : c > 0)
          this.fail(r, s, d === '4' && flag('exclusiveMaximum') ? 'exclusiveMaximum' : 'maximum', at, (d === '4' && flag('exclusiveMaximum') ? this.lessThan : this.atMost)(value.raw, max.raw));
      }
      const min = num('minimum');
      if (min) {
        const c = compare(v, dec(min.raw));
        if (d === '4' && flag('exclusiveMinimum') ? c <= 0 : c < 0)
          this.fail(r, s, d === '4' && flag('exclusiveMinimum') ? 'exclusiveMinimum' : 'minimum', at, (d === '4' && flag('exclusiveMinimum') ? this.moreThan : this.atLeast)(value.raw, min.raw));
      }
      const xmax = d === '4' ? undefined : num('exclusiveMaximum');
      if (xmax && compare(v, dec(xmax.raw)) >= 0) this.fail(r, s, 'exclusiveMaximum', at, this.lessThan(value.raw, xmax.raw));
      const xmin = d === '4' ? undefined : num('exclusiveMinimum');
      if (xmin && compare(v, dec(xmin.raw)) <= 0) this.fail(r, s, 'exclusiveMinimum', at, this.moreThan(value.raw, xmin.raw));
    }

    if (value.t === 'string') {
      const count = (k: string) => {
        const n = m.get(k);
        return n?.t === 'number' ? Number(n.raw) : undefined;
      };
      const maxLength = count('maxLength');
      const minLength = count('minLength');
      if (maxLength !== undefined || minLength !== undefined) {
        const length = codePoints(value.v);
        if (maxLength !== undefined && length > maxLength)
          this.fail(r, s, 'maxLength', at, tmn('tools.code.schema.maxLength', 'Is {{count}} character long; the most allowed is {{n}}.', 'Is {{count}} characters long; the most allowed is {{n}}.', length, { n: maxLength }));
        if (minLength !== undefined && length < minLength)
          this.fail(r, s, 'minLength', at, tmn('tools.code.schema.minLength', 'Is {{count}} character long; the fewest allowed is {{n}}.', 'Is {{count}} characters long; the fewest allowed is {{n}}.', length, { n: minLength }));
      }
      const pattern = m.get('pattern');
      if (pattern?.t === 'string') {
        const re = regex(pattern.v);
        if (typeof re !== 'string' && !re.test(value.v)) this.fail(r, s, 'pattern', at, tm('tools.code.schema.pattern', 'Does not match the pattern {{pattern}}.', { pattern: pattern.v }));
      }
      const format = m.get('format');
      if (format?.t === 'string' && this.formats) {
        const check = FORMATS[format.v];
        if (!check) this.unknownFormats.add(format.v);
        else if (!check(value.v)) this.fail(r, s, 'format', at, tm('tools.code.schema.format', 'Is not a valid {{format}}.', { format: format.v }));
      }
    }
  }

  private readonly atMost = (value: string, n: string) => tm('tools.code.schema.maximum', '{{value}} is more than the maximum, {{n}}.', { value, n });
  private readonly atLeast = (value: string, n: string) => tm('tools.code.schema.minimum', '{{value}} is less than the minimum, {{n}}.', { value, n });
  private readonly lessThan = (value: string, n: string) => tm('tools.code.schema.exclusiveMaximum', '{{value}} must be less than {{n}}.', { value, n });
  private readonly moreThan = (value: string, n: string) => tm('tools.code.schema.exclusiveMinimum', '{{value}} must be more than {{n}}.', { value, n });

  private applicators(r: Result, s: JsonNode, m: Map<string, JsonNode>, value: JsonNode, at: string, scope: readonly string[]) {
    const d = this.draft;
    const list = (k: string) => {
      const v = m.get(k);
      return v?.t === 'array' ? v.items : undefined;
    };
    for (const sub of list('allOf') ?? []) absorb(r, this.validate(sub, value, at, scope));

    const anyOf = list('anyOf');
    if (anyOf) {
      const results = anyOf.map((sub) => this.validate(sub, value, at, scope));
      const passed = results.filter((x) => x.errors.length === 0);
      if (passed.length) passed.forEach((x) => absorb(r, x));
      else this.fail(r, s, 'anyOf', at, this.none('anyOf', results));
    }
    const oneOf = list('oneOf');
    if (oneOf) {
      const results = oneOf.map((sub) => this.validate(sub, value, at, scope));
      const passed = results.flatMap((x, i) => (x.errors.length === 0 ? [i] : []));
      if (passed.length === 1) absorb(r, results[passed[0]!]!);
      else if (passed.length === 0) this.fail(r, s, 'oneOf', at, this.none('oneOf', results));
      else
        this.fail(r, s, 'oneOf', at, tm('tools.code.schema.oneOfMany', 'Matches {{count}} of the schemas in oneOf (numbers {{which}}), but must match exactly one.', { count: passed.length, which: passed.map((i) => i + 1).join(', ') }));
    }
    const not = m.get('not');
    if (not && this.validate(not, value, at, scope).errors.length === 0) this.fail(r, s, 'not', at, tm('tools.code.schema.not', 'Matches the schema in not, which it must not.'));

    const cond = atLeast(d, '7') ? m.get('if') : undefined;
    if (cond) {
      const test = this.validate(cond, value, at, scope);
      if (test.errors.length === 0) {
        absorb(r, test);
        const then = m.get('then');
        if (then) absorb(r, this.validate(then, value, at, scope));
      } else {
        const otherwise = m.get('else');
        if (otherwise) absorb(r, this.validate(otherwise, value, at, scope));
      }
    }
  }

  private none(keyword: string, results: Result[]): string {
    const reasons = results
      .slice(0, 5)
      .map((x, i) => tm('tools.code.schema.option', '{{n}}: {{reason}}', { n: i + 1, reason: firstReason(x) }))
      .join(' · ');
    return tmn('tools.code.schema.none', 'Matches none of the {{count}} schema in {{keyword}}. {{reasons}}', 'Matches none of the {{count}} schemas in {{keyword}}. {{reasons}}', results.length, { keyword, reasons }).trim();
  }

  private objectKeywords(r: Result, s: JsonNode, m: Map<string, JsonNode>, value: JsonNode & { t: 'object' }, at: string, scope: readonly string[]) {
    const d = this.draft;
    const obj = members(value);
    const count = (k: string) => {
      const n = m.get(k);
      return n?.t === 'number' ? Number(n.raw) : undefined;
    };
    const maxP = count('maxProperties');
    if (maxP !== undefined && obj.size > maxP)
      this.fail(r, s, 'maxProperties', at, tmn('tools.code.schema.maxProperties', 'Has {{count}} property; the most allowed is {{n}}.', 'Has {{count}} properties; the most allowed is {{n}}.', obj.size, { n: maxP }));
    const minP = count('minProperties');
    if (minP !== undefined && obj.size < minP)
      this.fail(r, s, 'minProperties', at, tmn('tools.code.schema.minProperties', 'Has {{count}} property; the fewest allowed is {{n}}.', 'Has {{count}} properties; the fewest allowed is {{n}}.', obj.size, { n: minP }));
    const required = m.get('required');
    if (required?.t === 'array')
      for (const name of required.items) if (name.t === 'string' && !obj.has(name.v)) this.fail(r, s, 'required', at, tm('tools.code.schema.required', 'The required property {{name}} is missing.', { name: JSON.stringify(name.v) }));

    const dependentRequired = atLeast(d, '2019-09') ? m.get('dependentRequired') : undefined;
    const dependencies = atLeast(d, '2019-09') ? undefined : m.get('dependencies');
    for (const [source, keyword] of [
      [dependentRequired, 'dependentRequired'],
      [dependencies, 'dependencies'],
    ] as const) {
      if (source?.t !== 'object') continue;
      for (const [key, need] of members(source)) {
        if (!obj.has(key)) continue;
        if (need.t === 'array') {
          for (const name of need.items)
            if (name.t === 'string' && !obj.has(name.v))
              this.fail(r, s, keyword, at, tm('tools.code.schema.dependentRequired', 'Has {{key}}, so it must also have {{name}}.', { key: JSON.stringify(key), name: JSON.stringify(name.v) }));
        } else absorb(r, this.validate(need, value, at, scope));
      }
    }
    const dependentSchemas = atLeast(d, '2019-09') ? m.get('dependentSchemas') : undefined;
    if (dependentSchemas?.t === 'object') for (const [key, sub] of members(dependentSchemas)) if (obj.has(key)) absorb(r, this.validate(sub, value, at, scope));

    const props = m.get('properties');
    const patterns = m.get('patternProperties');
    const additional = m.get('additionalProperties');
    const evaluated = new Set<string>();
    for (const [key, v] of obj) {
      const here = step(at, key);
      let matched = false;
      const p = props?.t === 'object' ? members(props).get(key) : undefined;
      if (p) {
        matched = true;
        r.errors.push(...this.validate(p, v, here, scope).errors);
      }
      if (patterns?.t === 'object')
        for (const [pattern, sub] of members(patterns)) {
          const re = regex(pattern);
          if (typeof re !== 'string' && re.test(key)) {
            matched = true;
            r.errors.push(...this.validate(sub, v, here, scope).errors);
          }
        }
      if (matched) evaluated.add(key);
      else if (additional) {
        evaluated.add(key);
        if (additional.t === 'boolean' && !additional.v) this.fail(r, s, 'additionalProperties', here, tm('tools.code.schema.additionalProperties', 'This property is not allowed: the schema lists the properties an object may have (additionalProperties is false).'));
        else r.errors.push(...this.validate(additional, v, here, scope).errors);
      }
    }
    if (evaluated.size) r.props = r.props === true ? true : new Set([...(r.props ?? []), ...evaluated]);

    const names = atLeast(d, '6') ? m.get('propertyNames') : undefined;
    if (names)
      for (const key of obj.keys()) {
        const res = this.validate(names, { t: 'string', v: key }, step(at, key), scope);
        if (res.errors.length) this.fail(r, s, 'propertyNames', step(at, key), tm('tools.code.schema.propertyName', 'The property name {{name}} is not allowed: {{reason}}', { name: JSON.stringify(key), reason: res.errors[0]!.message }));
      }
  }

  private arrayKeywords(r: Result, s: JsonNode, m: Map<string, JsonNode>, value: JsonNode & { t: 'array' }, at: string, scope: readonly string[]) {
    const d = this.draft;
    const items = value.items;
    const count = (k: string) => {
      const n = m.get(k);
      return n?.t === 'number' ? Number(n.raw) : undefined;
    };
    const maxI = count('maxItems');
    if (maxI !== undefined && items.length > maxI)
      this.fail(r, s, 'maxItems', at, tmn('tools.code.schema.maxItems', 'Has {{count}} item; the most allowed is {{n}}.', 'Has {{count}} items; the most allowed is {{n}}.', items.length, { n: maxI }));
    const minI = count('minItems');
    if (minI !== undefined && items.length < minI)
      this.fail(r, s, 'minItems', at, tmn('tools.code.schema.minItems', 'Has {{count}} item; the fewest allowed is {{n}}.', 'Has {{count}} items; the fewest allowed is {{n}}.', items.length, { n: minI }));
    const unique = m.get('uniqueItems');
    if (unique?.t === 'boolean' && unique.v) {
      const seen = new Map<string, number>();
      for (let i = 0; i < items.length; i++) {
        const key = canonical(items[i]!);
        const first = seen.get(key);
        if (first !== undefined) {
          this.fail(r, s, 'uniqueItems', at, tm('tools.code.schema.uniqueItems', 'Items {{a}} and {{b}} are equal, but every item must be different.', { a: `${at}[${first}]`, b: `${at}[${i}]` }));
          break;
        }
        seen.set(key, i);
      }
    }

    const each = (from: number, sub: JsonNode, keyword: string) => {
      for (let i = from; i < items.length; i++) {
        if (sub.t === 'boolean' && !sub.v) {
          this.fail(r, s, keyword, `${at}[${i}]`, tmn('tools.code.schema.noMoreItems', 'This item is not allowed: the list may have at most {{count}} item ({{keyword}} is false).', 'This item is not allowed: the list may have at most {{count}} items ({{keyword}} is false).', from, { keyword }));
          break;
        }
        r.errors.push(...this.validate(sub, items[i]!, `${at}[${i}]`, scope).errors);
      }
    };
    let covered = 0;
    const prefix = d === '2020-12' ? m.get('prefixItems') : m.get('items')?.t === 'array' ? m.get('items') : undefined;
    if (prefix?.t === 'array') {
      covered = Math.min(prefix.items.length, items.length);
      for (let i = 0; i < covered; i++) r.errors.push(...this.validate(prefix.items[i]!, items[i]!, `${at}[${i}]`, scope).errors);
      r.items = typeof r.items === 'number' ? Math.max(r.items, covered) : (r.items ?? covered);
    }
    const rest = d === '2020-12' ? m.get('items') : prefix ? m.get('additionalItems') : m.get('items');
    if (rest && rest.t !== 'array') {
      each(prefix ? (prefix as { items: JsonNode[] }).items.length : 0, rest, d === '2020-12' || !prefix ? 'items' : 'additionalItems');
      r.items = true;
    }

    const contains = atLeast(d, '6') ? m.get('contains') : undefined;
    if (contains) {
      const matching = new Set<number>();
      items.forEach((item, i) => {
        if (this.validate(contains, item, `${at}[${i}]`, scope).errors.length === 0) matching.add(i);
      });
      const minC = atLeast(d, '2019-09') ? (count('minContains') ?? 1) : 1;
      const maxC = atLeast(d, '2019-09') ? count('maxContains') : undefined;
      if (matching.size < minC)
        this.fail(
          r,
          s,
          m.has('minContains') && atLeast(d, '2019-09') ? 'minContains' : 'contains',
          at,
          matching.size === 0 ? tm('tools.code.schema.containsNone', 'No item matches the schema in contains.') : tmn('tools.code.schema.minContains', '{{count}} item matches the schema in contains; at least {{n}} must.', '{{count}} items match the schema in contains; at least {{n}} must.', matching.size, { n: minC }),
        );
      if (maxC !== undefined && matching.size > maxC)
        this.fail(r, s, 'maxContains', at, tmn('tools.code.schema.maxContains', '{{count}} item matches the schema in contains; at most {{n}} may.', '{{count}} items match the schema in contains; at most {{n}} may.', matching.size, { n: maxC }));
      if (d === '2020-12' && matching.size) r.itemSet = new Set([...(r.itemSet ?? []), ...matching]);
    }
  }

  private unevaluated(r: Result, s: JsonNode, m: Map<string, JsonNode>, value: JsonNode, at: string, scope: readonly string[]) {
    const props = m.get('unevaluatedProperties');
    if (props && value.t === 'object' && r.props !== true) {
      for (const [key, v] of members(value)) {
        if (r.props?.has(key)) continue;
        const here = step(at, key);
        if (props.t === 'boolean' && !props.v) this.fail(r, s, 'unevaluatedProperties', here, tm('tools.code.schema.unevaluatedProperties', 'This property is not allowed: no part of the schema covers it (unevaluatedProperties is false).'));
        else r.errors.push(...this.validate(props, v, here, scope).errors);
      }
      r.props = true;
    }
    const items = m.get('unevaluatedItems');
    if (items && value.t === 'array' && r.items !== true) {
      for (let i = typeof r.items === 'number' ? r.items : 0; i < value.items.length; i++) {
        if (r.itemSet?.has(i)) continue;
        if (items.t === 'boolean' && !items.v) {
          this.fail(r, s, 'unevaluatedItems', `${at}[${i}]`, tm('tools.code.schema.unevaluatedItems', 'This item is not allowed: no part of the schema covers it (unevaluatedItems is false).'));
          continue;
        }
        r.errors.push(...this.validate(items, value.items[i]!, `${at}[${i}]`, scope).errors);
      }
      r.items = true;
    }
  }
}

// ---------------------------------------------------------------------------
// The tool
// ---------------------------------------------------------------------------

export interface SchemaReport {
  draft: Draft;
  /** Where the draft came from. */
  source: 'schema' | 'default' | 'setting' | 'unknown';
  valid: boolean;
  /** Mistakes in the schema itself; when there are any, the data was not checked. */
  problems: Problem[];
  errors: Failure[];
  warnings: Problem[];
  unknownFormats: string[];
  formatsUsed: string[];
}

function pickDraft(root: JsonNode, choice: SchemaOptions['draft']): { draft: Draft; source: SchemaReport['source']; declared?: string } {
  const declared = root.t === 'object' ? members(root).get('$schema') : undefined;
  const uri = declared?.t === 'string' ? declared.v : undefined;
  if (choice !== 'auto') return { draft: choice, source: 'setting', declared: uri };
  if (uri === undefined) return { draft: '2020-12', source: 'default' };
  if (/json-schema\.org\/draft-0[0-3]\/schema/.test(uri)) throw new SchemaProblem(tm('tools.code.schema.oldDraft', 'Draft 3 and earlier are not supported. Choose draft-04 or later in the settings to check it as one of those.'), '#/$schema');
  const known = SCHEMA_URIS.find(([re]) => re.test(uri));
  return known ? { draft: known[1], source: 'schema', declared: uri } : { draft: '2020-12', source: 'unknown', declared: uri };
}

/** Validates the data against the schema, both as parsed JSON (numbers kept as written). */
export function validateSchema(data: JsonNode, schema: JsonNode, options: SchemaOptions): SchemaReport {
  const fail = (draft: Draft, source: SchemaReport['source'], problems: Problem[], warnings: Problem[] = []): SchemaReport => ({ draft, source, valid: false, problems, errors: [], warnings, unknownFormats: [], formatsUsed: [] });
  if (schema.t !== 'object' && schema.t !== 'boolean') return fail('2020-12', 'default', [{ at: '#', message: tm('tools.code.schema.notSchema', 'A schema must be a JSON object, true or false.') }]);
  let picked: ReturnType<typeof pickDraft>;
  try {
    picked = pickDraft(schema, options.draft);
  } catch (e) {
    if (e instanceof SchemaProblem) return fail('4', 'schema', [{ at: e.at, message: e.message }]);
    throw e;
  }
  const { draft, source } = picked;
  const reader = new Reader(draft);
  reader.read(schema);
  const validator = new Validator(draft, reader.index, options.formats);
  const problems = [...reader.problems];
  for (const { ref, base, at } of reader.refs) {
    try {
      validator.resolve(ref, base);
    } catch (e) {
      if (!(e instanceof SchemaProblem)) throw e;
      problems.push({ at, message: e.message });
    }
  }
  if (problems.length) return fail(draft, source, problems, reader.warnings);
  try {
    const result = validator.validate(schema, data, '$', [reader.index.base.get(schema) ?? DEFAULT_BASE]);
    return {
      draft,
      source,
      valid: result.errors.length === 0,
      problems: [],
      errors: result.errors,
      warnings: reader.warnings,
      unknownFormats: [...validator.unknownFormats],
      formatsUsed: [...reader.formatsUsed],
    };
  } catch (e) {
    if (e instanceof SchemaProblem) return fail(draft, source, [{ at: e.at, message: e.message }], reader.warnings);
    if (e instanceof RangeError) return fail(draft, source, [{ at: '#', message: tm('tools.code.schema.tooDeep', 'The schema goes too deep to check: it refers to itself more times than a browser can follow.') }], reader.warnings);
    throw e;
  }
}

const warning = () => tm('tools.code.validate.warning', 'Warning');
export const schemaErrorNote = () => tm('tools.code.schema.schemaError', 'Schema error');

/** The tool: the schema as text (a setting), the data as parsed JSON. */
export function checkSchema(data: JsonNode, schemaText: string, options: SchemaOptions): SummaryItem[] {
  if (schemaText.trim() === '') throw new ToolError(tm('tools.code.schema.empty', 'Paste a JSON Schema in the Schema box to check the JSON against it.'));
  let schema: JsonNode;
  try {
    schema = parseJson(schemaText);
  } catch (e) {
    throw new ToolError(tm('tools.code.schema.schemaJson', 'The schema is not valid JSON. {{message}}', { message: e instanceof Error ? e.message : String(e) }));
  }
  const report = validateSchema(data, schema, options);
  const items: SummaryItem[] = [];
  const draftNote =
    report.source === 'schema'
      ? tm('tools.code.schema.fromSchema', 'From $schema')
      : report.source === 'setting'
        ? tm('tools.code.schema.fromSetting', 'Chosen in the settings')
        : report.source === 'unknown'
          ? tm('tools.code.schema.unknownSchema', '$schema names a dialect Unsaid does not know, so it is read as 2020-12')
          : tm('tools.code.schema.noSchema', 'No $schema, so the latest');
  items.push({ label: tm('tools.code.schema.draft', 'Draft'), value: DRAFT_NAME[report.draft], note: draftNote });
  if (report.formatsUsed.length)
    items.push({
      label: tm('tools.code.schema.formats', 'Formats'),
      value: options.formats ? tm('tools.code.schema.formatsChecked', 'Checked') : tm('tools.code.schema.formatsNotChecked', 'Not checked (turned off in the settings)'),
    });
  for (const p of report.problems) items.push({ label: p.at, value: p.message, note: schemaErrorNote(), tone: 'fail', prose: true });
  if (!report.problems.length) {
    items.push({
      label: tm('tools.code.schema.errors', 'Errors'),
      value: String(report.errors.length),
      tone: report.errors.length ? 'fail' : 'pass',
    });
    for (const e of report.errors.slice(0, MAX_ERRORS)) items.push({ label: e.at, value: e.message, note: e.schemaAt, tone: 'fail', prose: true });
    if (report.errors.length > MAX_ERRORS)
      items.push({ label: '…', value: tmn('tools.code.schema.moreErrors', 'and {{count}} more error', 'and {{count}} more errors', report.errors.length - MAX_ERRORS), tone: 'fail' });
  }
  for (const w of report.warnings) items.push({ label: w.at, value: w.message, note: warning(), tone: 'warn', prose: true });
  for (const f of report.unknownFormats)
    items.push({ label: 'format', value: tm('tools.code.schema.unknownFormat', 'The format “{{format}}” is not one Unsaid knows, so it was not checked.', { format: f }), note: warning(), tone: 'warn', prose: true });
  return items;
}
