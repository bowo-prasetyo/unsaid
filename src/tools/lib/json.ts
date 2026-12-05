/**
 * A small JSON parser that keeps numbers exactly as written.
 *
 * JSON.parse turns 12345678901234567890 into 12345678901234567000 and 1.0
 * into 1, so a formatter built on it silently changes data. This parser
 * keeps each number's source text, reports errors with line and column in
 * the same words in every browser, and preserves key order and duplicates.
 */
import { tm } from '../../i18n/messages';
import { ToolError } from '../../core/types';

export type JsonNode =
  | { t: 'object'; entries: [string, JsonNode][] }
  | { t: 'array'; items: JsonNode[] }
  | { t: 'string'; v: string }
  | { t: 'number'; raw: string }
  | { t: 'boolean'; v: boolean }
  | { t: 'null' };

const MAX_DEPTH = 1000;
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

export function lineColumn(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let start = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      start = i + 1;
    }
  }
  return { line, column: offset - start + 1 };
}

export function parseJson(text: string): JsonNode {
  let pos = 0;

  const fail = (message: string, at = pos): never => {
    const { line, column } = lineColumn(text, at);
    throw new ToolError(tm('tools.code.json.invalidJsonLine', 'Invalid JSON: {{message}} at line {{line}}, column {{column}}.', { message, line, column }));
  };
  const describe = (at: number) => (at >= text.length ? tm('tools.code.json.endOfInput', 'end of input') : `"${text[at]}"`);

  const skip = () => {
    while (pos < text.length) {
      const c = text.charCodeAt(pos);
      if (c === 32 || c === 9 || c === 10 || c === 13) pos++;
      else break;
    }
  };

  const string = (): string => {
    const start = pos;
    pos++; // opening quote
    let out = '';
    let chunk = pos;
    while (true) {
      if (pos >= text.length) fail(tm('tools.code.json.unterminated', 'unterminated string'), start);
      const c = text.charCodeAt(pos);
      if (c === 34) break;
      if (c < 32) fail(tm('tools.code.json.controlCharacter', 'line break or control character inside a string (use \\n)'));
      if (c === 92) {
        out += text.slice(chunk, pos);
        const e = text[pos + 1];
        const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
        if (e !== undefined && e in simple) {
          out += simple[e];
          pos += 2;
        } else if (e === 'u') {
          const hex = text.slice(pos + 2, pos + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail(tm('tools.code.json.invalidUnicode', 'invalid \\u escape'));
          out += String.fromCharCode(parseInt(hex, 16));
          pos += 6;
        } else {
          fail(tm('tools.code.json.invalidEscape', 'invalid escape "\\{{escape}}"', { escape: e ?? '' }));
        }
        chunk = pos;
      } else {
        pos++;
      }
    }
    out += text.slice(chunk, pos);
    pos++; // closing quote
    return out;
  };

  const value = (depth: number): JsonNode => {
    if (depth > MAX_DEPTH) fail(tm('tools.code.json.tooDeep', 'nested more than {{max}} levels deep', { max: MAX_DEPTH }));
    skip();
    const c = text[pos];
    if (c === '{') {
      pos++;
      const entries: [string, JsonNode][] = [];
      skip();
      if (text[pos] === '}') {
        pos++;
        return { t: 'object', entries };
      }
      while (true) {
        skip();
        if (text[pos] !== '"') fail(tm('tools.code.json.expectedName', 'expected a property name in double quotes but found {{found}}', { found: describe(pos) }));
        const key = string();
        skip();
        if (text[pos] !== ':') fail(tm('tools.code.json.expectedColon', 'expected ":" but found {{found}}', { found: describe(pos) }));
        pos++;
        entries.push([key, value(depth + 1)]);
        skip();
        if (text[pos] === ',') {
          pos++;
          skip();
          if (text[pos] === '}') fail(tm('tools.code.json.trailingObject', 'trailing comma before "}"'));
          continue;
        }
        if (text[pos] === '}') {
          pos++;
          return { t: 'object', entries };
        }
        fail(tm('tools.code.json.expectedObject', 'expected "," or "}" but found {{found}}', { found: describe(pos) }));
      }
    }
    if (c === '[') {
      pos++;
      const items: JsonNode[] = [];
      skip();
      if (text[pos] === ']') {
        pos++;
        return { t: 'array', items };
      }
      while (true) {
        items.push(value(depth + 1));
        skip();
        if (text[pos] === ',') {
          pos++;
          skip();
          if (text[pos] === ']') fail(tm('tools.code.json.trailingArray', 'trailing comma before "]"'));
          continue;
        }
        if (text[pos] === ']') {
          pos++;
          return { t: 'array', items };
        }
        fail(tm('tools.code.json.expectedArray', 'expected "," or "]" but found {{found}}', { found: describe(pos) }));
      }
    }
    if (c === '"') return { t: 'string', v: string() };
    if (text.startsWith('true', pos)) {
      pos += 4;
      return { t: 'boolean', v: true };
    }
    if (text.startsWith('false', pos)) {
      pos += 5;
      return { t: 'boolean', v: false };
    }
    if (text.startsWith('null', pos)) {
      pos += 4;
      return { t: 'null' };
    }
    NUMBER.lastIndex = pos;
    const m = NUMBER.exec(text);
    if (m) {
      pos += m[0].length;
      return { t: 'number', raw: m[0] };
    }
    if (c === "'") return fail(tm('tools.code.json.doubleQuotes', 'strings must use double quotes'));
    return fail(tm('tools.code.json.unexpected', 'unexpected {{found}}', { found: describe(pos) }));
  };

  if (text.trim() === '') throw new ToolError(tm('tools.code.json.enterSomeJson', 'Enter some JSON.'));
  // A byte order mark is not JSON, but files often start with one.
  if (text.charCodeAt(0) === 0xfeff) pos = 1;
  const root = value(0);
  skip();
  if (pos < text.length) fail(tm('tools.code.json.afterEnd', 'unexpected {{found}} after the end of the JSON value', { found: describe(pos) }));
  return root;
}

export interface StringifyOptions {
  /** Spaces or "\t" per level; "" for minified output. */
  indent: string;
  sortKeys?: boolean;
}

export function stringifyJson(node: JsonNode, options: StringifyOptions): string {
  const { indent } = options;
  const nl = indent ? '\n' : '';
  const colon = indent ? ': ' : ':';
  const write = (n: JsonNode, level: number): string => {
    switch (n.t) {
      case 'null':
        return 'null';
      case 'boolean':
        return String(n.v);
      case 'number':
        return n.raw;
      case 'string':
        return JSON.stringify(n.v);
      case 'array': {
        if (n.items.length === 0) return '[]';
        const pad = indent.repeat(level + 1);
        return `[${nl}${n.items.map((i) => pad + write(i, level + 1)).join(`,${nl}`)}${nl}${indent.repeat(level)}]`;
      }
      case 'object': {
        if (n.entries.length === 0) return '{}';
        const pad = indent.repeat(level + 1);
        const entries = options.sortKeys ? [...n.entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) : n.entries;
        return `{${nl}${entries.map(([k, v]) => pad + JSON.stringify(k) + colon + write(v, level + 1)).join(`,${nl}`)}${nl}${indent.repeat(level)}}`;
      }
    }
  };
  return write(node, 0);
}

/** A scalar as table cell text; objects and arrays as compact JSON. */
export function nodeToCell(node: JsonNode): string {
  switch (node.t) {
    case 'null':
      return '';
    case 'string':
      return node.v;
    case 'number':
      return node.raw;
    case 'boolean':
      return String(node.v);
    default:
      return stringifyJson(node, { indent: '' });
  }
}
