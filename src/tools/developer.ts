import { defineTool, ToolError, type Table } from '../core/types';
import { parseJson, stringifyJson } from './lib/json';

export const jsonFormatter = defineTool({
  id: 'developer.json-format',
  slug: 'json-formatter',
  category: 'developer',
  title: 'JSON formatter',
  summary: 'Validate, pretty-print or minify JSON, with errors pointing to the line and column.',
  about:
    'Numbers are kept exactly as written: 12345678901234567890 and 1.50 stay as they are, where many formatters round them. Key order is preserved unless you choose to sort keys. Comments and trailing commas are not JSON and are reported as errors.',
  keywords: ['json validator', 'json beautifier', 'json minifier', 'pretty print'],
  input: 'text',
  output: 'text',
  example: '{"name":"Ada","id":12345678901234567890,"price":1.50,"tags":["math","engines"],"active":true}',
  params: [
    {
      key: 'indent',
      type: 'select',
      label: 'Indentation',
      default: '2',
      options: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
        { value: 'tab', label: 'Tabs' },
        { value: 'minify', label: 'Minify (no whitespace)' },
      ],
    },
    { key: 'sortKeys', type: 'boolean', label: 'Sort keys', default: false },
  ],
  run: (text, params) => {
    const indent = params.indent === 'minify' ? '' : params.indent === 'tab' ? '\t' : ' '.repeat(Number(params.indent));
    return stringifyJson(parseJson(text), { indent, sortKeys: params.sortKeys === true });
  },
});

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function base64Encode(text: string, urlSafe: boolean): string {
  const b64 = bytesToBase64(new TextEncoder().encode(text));
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

export function base64Decode(text: string): string {
  // Accept both alphabets, any whitespace (wrapped lines) and missing padding.
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const invalid = /[^A-Za-z0-9+/=]/.exec(clean);
  if (invalid) throw new ToolError(`Not Base64: "${invalid[0]}" is not a Base64 character.`);
  const body = clean.replace(/=+$/, '');
  if (body.includes('=')) throw new ToolError('Not Base64: "=" padding can only appear at the end.');
  if (body.length % 4 === 1) throw new ToolError('Not Base64: the length is wrong, so some characters are missing.');
  const binary = atob(body + '='.repeat((4 - (body.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ToolError(`The decoded data (${bytes.length} bytes) is not UTF-8 text, so it may be a file or an image rather than text.`);
  }
}

export const base64 = defineTool({
  id: 'developer.base64',
  slug: 'base64-encode-decode',
  category: 'developer',
  title: 'Base64 encoder and decoder',
  summary: 'Encode text to Base64 or decode Base64 to text, including the URL-safe variant.',
  about: 'Text is encoded as UTF-8 first, so any language and emoji round-trip correctly. Decoding accepts both the standard and URL-safe alphabets, wrapped lines and missing “=” padding.',
  keywords: ['base64 encode', 'base64 decode', 'base64url'],
  input: 'text',
  output: 'text',
  example: 'Hello, world! 👋',
  params: [
    {
      key: 'mode',
      type: 'select',
      label: 'Direction',
      default: 'encode',
      options: [
        { value: 'encode', label: 'Encode text → Base64' },
        { value: 'decode', label: 'Decode Base64 → text' },
      ],
    },
    { key: 'urlSafe', type: 'boolean', label: 'URL-safe alphabet (- and _, no padding)', default: false, help: 'Used when encoding.' },
  ],
  run: (text, params) => (params.mode === 'decode' ? base64Decode(text) : base64Encode(text, params.urlSafe === true)),
});

export const urlEncoder = defineTool({
  id: 'developer.url-encode',
  slug: 'url-encode-decode',
  category: 'developer',
  title: 'URL encoder and decoder',
  summary: 'Percent-encode text for a URL, or decode it back.',
  about:
    '“Component” encodes everything except letters, digits and - _ . ! ~ * \' ( ), which is right for a single query value or path segment. “Full URL” leaves characters such as / ? & = alone so a whole address stays usable. Form decoding also turns “+” into a space, as HTML forms send it.',
  keywords: ['percent encoding', 'urlencode', 'urldecode', 'query string'],
  input: 'text',
  output: 'text',
  example: 'name=Zoë & friends/2026?',
  params: [
    {
      key: 'mode',
      type: 'select',
      label: 'Mode',
      default: 'component',
      options: [
        { value: 'component', label: 'Encode a component (query value, path segment)' },
        { value: 'uri', label: 'Encode a full URL' },
        { value: 'decode', label: 'Decode' },
        { value: 'decode-form', label: 'Decode form data (+ is a space)' },
      ],
    },
  ],
  run: (text, params) => {
    switch (params.mode) {
      case 'uri':
        return encodeURI(text);
      case 'decode':
      case 'decode-form':
        try {
          return decodeURIComponent(params.mode === 'decode-form' ? text.replace(/\+/g, ' ') : text);
        } catch {
          const bad = /%(?![0-9a-fA-F]{2})/.exec(text);
          throw new ToolError(bad ? `Cannot decode: "%" at position ${bad.index + 1} is not followed by two hex digits.` : 'Cannot decode: the percent-encoded bytes are not valid UTF-8.');
        }
      default:
        return encodeURIComponent(text);
    }
  },
});

const MAX_MATCHES = 10_000;

export function regexMatches(text: string, pattern: string, flags: string): Table {
  if (pattern === '') throw new ToolError('Enter a pattern.');
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`);
  } catch (error) {
    throw new ToolError(`Invalid pattern: ${error instanceof Error ? error.message.replace(/^Invalid regular expression: /, '') : String(error)}`);
  }
  const rows: string[][] = [];
  let groupNames: string[] = [];
  let groupCount = 0;
  for (const m of text.matchAll(re)) {
    if (rows.length === 0) {
      groupCount = m.length - 1;
      groupNames = m.groups ? Object.keys(m.groups) : [];
    }
    rows.push([String(rows.length + 1), String(m.index), m[0], ...m.slice(1).map((g) => g ?? '')]);
    if (rows.length >= MAX_MATCHES) break;
  }
  // Named groups are also numbered; label each numbered column with its name where it has one.
  const names = new Map<number, string>();
  if (rows.length > 0 && groupNames.length > 0) {
    const source = re.source;
    let n = 0;
    for (const g of source.matchAll(/\\.|\[(?:\\.|[^\]])*\]|\((\?<([A-Za-z_$][\w$]*)>|\?[:=!]|\?<[=!])?/g)) {
      if (!g[0].startsWith('(')) continue;
      if (g[1] === undefined || g[2] !== undefined) n++;
      if (g[2] !== undefined) names.set(n, g[2]);
    }
  }
  const columns = ['#', 'Index', 'Match', ...Array.from({ length: groupCount }, (_, i) => names.get(i + 1) ?? `Group ${i + 1}`)];
  return { columns, rows };
}

export const regexTester = defineTool({
  id: 'developer.regex',
  slug: 'regex-tester',
  category: 'developer',
  title: 'Regex tester',
  summary: 'Test a JavaScript regular expression and list every match with its position and groups.',
  about:
    'Runs the browser’s own regular expression engine, so results match what your JavaScript code will do. Matching runs in a separate worker and stops after 2 seconds, so a pattern that backtracks catastrophically, such as (a+)+$, cannot freeze the page. At most 10,000 matches are listed.',
  keywords: ['regular expression', 'regexp', 'pattern matching'],
  input: 'text',
  output: 'table',
  inputLabel: 'Test text',
  example: 'Contact ada@example.com or grace@example.org before 2026-12-31.',
  isolate: { timeoutMs: 2000 },
  params: [
    { key: 'pattern', type: 'text', label: 'Pattern', default: '(?<user>[\\w.+-]+)@(?<domain>[\\w-]+\\.[\\w.]+)', code: true, placeholder: '[a-z]+' },
    { key: 'ignoreCase', type: 'boolean', label: 'Ignore case (i)', default: false },
    { key: 'multiline', type: 'boolean', label: '^ and $ match at line breaks (m)', default: false },
    { key: 'dotAll', type: 'boolean', label: '. matches line breaks (s)', default: false },
    { key: 'unicode', type: 'boolean', label: 'Unicode (u)', default: true },
  ],
  run: (text, params) =>
    regexMatches(
      text,
      String(params.pattern),
      (params.ignoreCase ? 'i' : '') + (params.multiline ? 'm' : '') + (params.dotAll ? 's' : '') + (params.unicode ? 'u' : ''),
    ),
});
