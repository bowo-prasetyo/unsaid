import { tm } from '../i18n/messages';
import { defineTool, ToolError } from '../core/types';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/developer');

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
  run: async (text, params) => {
    const indent = params.indent === 'minify' ? '' : params.indent === 'tab' ? '\t' : ' '.repeat(Number(params.indent));
    return (await impl()).formatJson(text, indent, params.sortKeys === true);
  },
});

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
  run: async (text, params) => {
    const { base64Decode, base64Encode } = await impl();
    return params.mode === 'decode' ? base64Decode(text) : base64Encode(text, params.urlSafe === true);
  },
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
          throw new ToolError(
            bad
              ? tm('tools.code.developer.badPercent', 'Cannot decode: "%" at position {{position}} is not followed by two hex digits.', { position: bad.index + 1 })
              : tm('tools.code.developer.notUtf8', 'Cannot decode: the percent-encoded bytes are not valid UTF-8.'),
          );
        }
      default:
        return encodeURIComponent(text);
    }
  },
});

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
  run: async (text, params) =>
    (await impl()).regexMatches(
      text,
      String(params.pattern),
      (params.ignoreCase ? 'i' : '') + (params.multiline ? 'm' : '') + (params.dotAll ? 's' : '') + (params.unicode ? 'u' : ''),
    ),
});

export const uuidGenerator = defineTool({
  id: 'developer.uuid',
  slug: 'uuid-generator',
  category: 'developer',
  title: 'UUID generator',
  summary: 'Generate random (version 4) or time-ordered (version 7) UUIDs, one or many at a time.',
  about:
    'Version 4 UUIDs are 122 random bits from the browser’s cryptographic random number generator. Version 7 UUIDs start with the current time in milliseconds, so they sort in creation order, which keeps database indexes compact; within one batch they are strictly increasing. Both follow RFC 9562.',
  keywords: ['guid', 'uuid v4', 'uuid v7', 'random id', 'unique id'],
  input: null,
  output: 'text',
  random: true,
  params: [
    { key: 'version', type: 'select', label: 'Version', default: 'v4', options: [{ value: 'v4', label: 'Version 4 (random)' }, { value: 'v7', label: 'Version 7 (time-ordered)' }] },
    { key: 'count', type: 'number', label: 'How many', default: 1, min: 1, max: 1000, integer: true },
    { key: 'uppercase', type: 'boolean', label: 'Upper case', default: false },
    { key: 'hyphens', type: 'boolean', label: 'Hyphens', default: true },
  ],
  run: async (_input, params) => {
    const { uuidV4, uuidV7Batch } = await impl();
    const count = Number(params.count);
    const ids = params.version === 'v7' ? uuidV7Batch(count) : Array.from({ length: count }, () => uuidV4());
    return ids.map((id) => (params.uppercase ? id.toUpperCase() : id)).map((id) => (params.hyphens ? id : id.replace(/-/g, ''))).join('\n');
  },
});

export const jwtDecoder = defineTool({
  id: 'developer.jwt',
  slug: 'jwt-decoder',
  category: 'developer',
  title: 'JWT decoder',
  summary: 'Decode a JSON Web Token to read its header, payload and expiry time.',
  about:
    'Shows the header and payload as formatted JSON and turns the iat, nbf and exp times into dates. The signature is not verified: decoding only reads what the token says, and anyone can write a token that says anything. Tokens are decoded on this page and never sent anywhere, but treat real tokens as passwords.',
  keywords: ['jwt', 'json web token', 'decode token', 'bearer token'],
  input: 'text',
  output: 'summary',
  inputLabel: 'Token',
  secretInput: true,
  example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTc2NzIyNTYwMCwiZXhwIjoxNzY3MjI5MjAwfQ.c2lnbmF0dXJl',
  params: [],
  run: async (text) => (await impl()).decodeJwt(text),
});

export const numberBaseConverter = defineTool({
  id: 'developer.number-base',
  slug: 'number-base-converter',
  category: 'developer',
  title: 'Number base converter',
  summary: 'Convert whole numbers between decimal, hexadecimal, octal, binary and any base from 2 to 36.',
  about:
    'Works with integers of any size, exactly (BigInt), so 2^128 converts without rounding. With “Detect”, a 0x prefix means hexadecimal, 0b binary and 0o octal; anything else is decimal. Spaces, underscores and apostrophes between digits are ignored.',
  keywords: ['hex to decimal', 'binary to decimal', 'decimal to hex', 'radix', 'base converter'],
  input: 'text',
  output: 'summary',
  inputLabel: 'Number',
  example: '0xFF_FF',
  params: [
    {
      key: 'from',
      type: 'select',
      label: 'Input base',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Detect (0x, 0b, 0o prefixes)' },
        { value: '2', label: 'Binary (2)' },
        { value: '8', label: 'Octal (8)' },
        { value: '10', label: 'Decimal (10)' },
        { value: '16', label: 'Hexadecimal (16)' },
        { value: '36', label: 'Base 36' },
      ],
    },
    { key: 'custom', type: 'number', label: 'Also show base', default: 36, min: 2, max: 36, integer: true },
  ],
  run: async (text, params) => (await impl()).convertBase(text, params.from === 'auto' ? 'auto' : Number(params.from), Number(params.custom)),
});

/** This category's tools, in catalogue order. */
export default [jsonFormatter, base64, urlEncoder, regexTester, jwtDecoder, uuidGenerator, numberBaseConverter];
