import { tm } from '../i18n/messages';
import { defineTool, ToolError } from '../core/types';
import { verdictFromTones } from './verdict';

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
  verdict: () => ({ ok: true, text: tm('tools.code.developer.validJson', 'Valid JSON.') }),
  run: async (text, params) => (await impl()).formatJson(text, indentText(params.indent), params.sortKeys === true),
});

export const jsonValidator = defineTool({
  id: 'developer.json-validate',
  slug: 'json-validator',
  category: 'developer',
  title: 'JSON validator',
  summary: 'Check whether JSON is valid, with the line and column of any error, and catch duplicate keys and numbers that JavaScript would change.',
  about:
    'Checks JSON against RFC 8259, the JSON standard. An error names what is wrong and where, in the same words in every browser: comments, trailing commas and single quotes are not JSON. Valid JSON is described (what is at the top level, how deeply it nests, how many values of each kind) and checked for what is valid but read differently by different software. Duplicate keys: JSON allows them, but most parsers keep the last value, some the first, and some refuse the JSON. Numbers that JavaScript would change: JSON.parse keeps about 16 significant digits, so 12345678901234567890 becomes 12345678901234567000. Strings that are not valid Unicode, such as half of a surrogate pair written as \\uD800. And a byte order mark at the start, which some parsers refuse. Locations are written as paths such as $.items[0].id. To pretty-print or minify JSON, use the JSON formatter.',
  keywords: ['json checker', 'json lint', 'validate json', 'json syntax checker', 'duplicate keys'],
  input: 'text',
  output: 'summary',
  inputLabel: 'JSON',
  example: '{"id": 12345678901234567890, "name": "Ada", "name": "Ada Lovelace", "price": 1.50, "tags": ["math", "engines"]}',
  params: [],
  verdict: (items) =>
    verdictFromTones(items, {
      valid: () => tm('tools.code.developer.validJson', 'Valid JSON.'),
      warnings: () => tm('tools.code.developer.validJsonWarnings', 'Valid JSON, with warnings below.'),
      invalid: () => tm('tools.code.developer.invalidJson', 'Not valid JSON.'),
    }),
  run: async (text) => (await import('./impl/validate')).checkJson(text),
});

const SCHEMA_EXAMPLE = "{\n  \"$schema\": \"https://json-schema.org/draft/2020-12/schema\",\n  \"title\": \"Order\",\n  \"type\": \"object\",\n  \"required\": [\"id\", \"email\", \"items\"],\n  \"properties\": {\n    \"id\": { \"type\": \"integer\", \"minimum\": 1 },\n    \"email\": { \"type\": \"string\", \"format\": \"email\" },\n    \"items\": { \"type\": \"array\", \"minItems\": 1, \"items\": { \"$ref\": \"#/$defs/item\" } },\n    \"status\": { \"enum\": [\"new\", \"paid\", \"shipped\"] }\n  },\n  \"additionalProperties\": false,\n  \"$defs\": {\n    \"item\": {\n      \"type\": \"object\",\n      \"required\": [\"sku\", \"qty\"],\n      \"properties\": {\n        \"sku\": { \"type\": \"string\", \"pattern\": \"^[A-Z]{3}-\\\\d{3}$\" },\n        \"qty\": { \"type\": \"integer\", \"minimum\": 1 },\n        \"price\": { \"type\": \"number\", \"multipleOf\": 0.01 }\n      }\n    }\n  }\n}";

export const jsonSchemaValidator = defineTool({
  id: 'developer.json-schema',
  slug: 'json-schema-validator',
  category: 'developer',
  title: 'JSON Schema validator',
  summary: 'Check JSON against a JSON Schema (draft-04 to 2020-12), with every error’s place in the JSON and in the schema.',
  about:
    'Follows the JSON Schema specifications, drafts 4, 6 and 7, 2019-09 and 2020-12: the draft is read from $schema, or 2020-12 if there is none. Every error is listed, each with where it is in the JSON (such as $.items[1].qty) and which keyword of the schema it breaks (such as #/$defs/item/properties/qty/minimum). When none of the options in anyOf or oneOf match, the first reason each one fails is given. Numbers are compared exactly as written, so 1.005 is not a multiple of 0.01 and 20-digit integers are not rounded. $ref, $anchor, $dynamicRef, $recursiveRef and unevaluatedProperties work as the drafts say. References to other documents are not fetched, since nothing leaves your device: put what they refer to in $defs. The schema is checked first, so a mistyped type or a pattern that is not a regular expression is reported instead of being silently ignored, and so are likely typos in keywords (maxLenght) and keywords from another draft. Formats are checked as assertions when the setting is on (the drafts leave this to the validator): date-time, date, time, duration, email, idn-email, hostname, idn-hostname, ipv4, ipv6, uri, uri-reference, iri, iri-reference, uri-template, uuid, json-pointer, relative-json-pointer and regex. idn-hostname and idn-email are checked for their shape, not for every IDNA rule.',
  keywords: ['json schema', 'schema validator', 'validate json schema', 'openapi schema', 'ajv'],
  input: 'json',
  output: 'summary',
  example: '{"id": 42, "email": "ada(at)example.com", "items": [{"sku": "ABC-123", "qty": 2, "price": 9.99}, {"sku": "abc-9", "qty": 0, "price": 1.005}], "status": "sent", "note": "gift"}',
  exampleParams: { schema: SCHEMA_EXAMPLE },
  isolate: { timeoutMs: 5000 },
  params: [
    { key: 'schema', type: 'text', multiline: true, code: true, label: 'JSON Schema', default: '', placeholder: 'Paste the schema here' },
    {
      key: 'draft',
      type: 'select',
      label: 'Draft',
      default: 'auto',
      options: [
        { value: 'auto', label: 'From $schema' },
        { value: '2020-12', label: '2020-12' },
        { value: '2019-09', label: '2019-09' },
        { value: '7', label: 'draft-07' },
        { value: '6', label: 'draft-06' },
        { value: '4', label: 'draft-04' },
      ],
    },
    { key: 'formats', type: 'boolean', label: 'Check formats (email, date, uri…)', default: true },
  ],
  verdict: (items) =>
    items.some((i) => i.note === tm('tools.code.schema.schemaError', 'Schema error'))
      ? { ok: false, text: tm('tools.code.developer.schemaHasErrors', 'The schema has errors, so the JSON was not checked.') }
      : verdictFromTones(items, {
          valid: () => tm('tools.code.developer.validSchema', 'Valid against the schema.'),
          warnings: () => tm('tools.code.developer.validSchemaWarnings', 'Valid against the schema, with warnings below.'),
          invalid: () => tm('tools.code.developer.invalidSchema', 'Not valid against the schema.'),
        }),
  run: async (json, params) =>
    (await import('./impl/jsonschema')).checkSchema(json, String(params.schema), { draft: params.draft as 'auto', formats: params.formats === true }),
});

/** The indentation setting of the formatters as text: spaces, a tab, or nothing to minify. */
const indentText = (value: unknown) => (value === 'minify' ? '' : value === 'tab' ? '\t' : ' '.repeat(Number(value)));

export const sqlFormatter = defineTool({
  id: 'developer.sql-format',
  slug: 'sql-formatter',
  category: 'developer',
  title: 'SQL formatter',
  summary: 'Pretty-print SQL for PostgreSQL, MySQL, SQL Server, Oracle, SQLite, BigQuery and more, changing only whitespace and, if you ask, the case of keywords.',
  about:
    'Uses sql-formatter with the dialect you choose, which decides how quotes, comments and operators are read: MySQL’s # comments and backslash escapes, PostgreSQL’s $$ strings and ::casts, SQL Server’s [names], Oracle’s q\'[…]\' strings, BigQuery’s triple-quoted strings. Every clause starts a new line and each part of a list or condition is indented under it. Before showing the result, it is read again and compared with your SQL token for token: strings, quoted names, numbers, operators and comments must all be unchanged, and only whitespace may differ (and the case of keywords and data types, if you choose UPPER or lower). If anything else would change, you get an error instead of different SQL. Function names and table and column names always keep their case, because some databases match them exactly. It is a formatter, not a validator: SQL it can read is formatted even if the database would refuse it.',
  keywords: ['sql beautifier', 'sql pretty print', 'format sql query', 'postgresql formatter', 'mysql formatter', 't-sql formatter'],
  input: 'text',
  output: 'text',
  inputLabel: 'SQL',
  example:
    "select o.id, c.name as \"Customer\", sum(i.qty * i.price) total from orders o join customers c on c.id = o.customer_id left join items i on i.order_id = o.id where o.status in ('paid', 'shipped') and o.created_at >= '2026-01-01' -- this year\ngroup by o.id, c.name having sum(i.qty) > 1 order by total desc limit 10;",
  params: [
    {
      key: 'dialect',
      type: 'select',
      label: 'Dialect',
      default: 'sql',
      options: [
        { value: 'sql', label: 'Standard SQL' },
        { value: 'postgresql', label: 'PostgreSQL' },
        { value: 'mysql', label: 'MySQL' },
        { value: 'mariadb', label: 'MariaDB' },
        { value: 'sqlite', label: 'SQLite' },
        { value: 'transactsql', label: 'SQL Server (T-SQL)' },
        { value: 'plsql', label: 'Oracle (PL/SQL)' },
        { value: 'bigquery', label: 'BigQuery' },
        { value: 'snowflake', label: 'Snowflake' },
        { value: 'redshift', label: 'Amazon Redshift' },
        { value: 'duckdb', label: 'DuckDB' },
        { value: 'spark', label: 'Spark SQL' },
        { value: 'trino', label: 'Trino and Presto' },
      ],
    },
    {
      key: 'indent',
      type: 'select',
      label: 'Indentation',
      default: '2',
      options: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
        { value: 'tab', label: 'Tabs' },
      ],
    },
    {
      key: 'keywordCase',
      type: 'select',
      label: 'Keywords',
      default: 'preserve',
      options: [
        { value: 'preserve', label: 'As written' },
        { value: 'upper', label: 'UPPER CASE' },
        { value: 'lower', label: 'lower case' },
      ],
    },
  ],
  run: async (text, params) =>
    (await import('./impl/sqlformat')).formatSql(text, {
      dialect: String(params.dialect),
      indent: indentText(params.indent),
      keywordCase: params.keywordCase === 'upper' || params.keywordCase === 'lower' ? params.keywordCase : 'preserve',
    }),
});

export const xmlFormatter = defineTool({
  id: 'developer.xml-format',
  slug: 'xml-formatter',
  category: 'developer',
  title: 'XML formatter',
  summary: 'Check that XML is well-formed, then pretty-print or minify it, with errors pointing to the line and column.',
  about:
    'Only whitespace that no XML reader gives meaning to is changed: between the declaration, the DOCTYPE, comments and the root element, between elements that hold only other elements, and between attributes. An element with text in it, such as <p>a <b>b</b> c</p>, a CDATA section or xml:space="preserve" is kept exactly as written, so the formatted XML means the same as the original. Comments, entity references, quotes and empty elements (<a></a> or <a/>) are kept as written, and line breaks become a plain line feed, as every XML reader reads them. Well-formed means the XML follows XML’s own rules: one root element, matching tags, quoted attributes, and only entities that are defined. It is not checked against a DTD or an XML Schema.',
  keywords: ['xml validator', 'xml beautifier', 'xml pretty print', 'xml minifier', 'xml lint'],
  input: 'text',
  output: 'text',
  inputLabel: 'XML',
  example:
    '<?xml version="1.0" encoding="UTF-8"?><!-- Two books --><catalog lang="en"><book id="b1"><title>Emma</title><price currency="GBP">08.95</price></book><book id="b2"><title>Dune &amp; more</title><blurb>A <em>desert</em> planet.</blurb></book></catalog>',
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
    { key: 'removeComments', type: 'boolean', label: 'Remove comments', default: false },
  ],
  verdict: () => ({ ok: true, text: tm('tools.code.developer.wellFormedXml', 'Well-formed XML.') }),
  run: async (text, params) => (await import('./impl/xmlformat')).formatXml(text, { indent: indentText(params.indent), removeComments: params.removeComments === true }),
});

export const cssFormatter = defineTool({
  id: 'developer.css-format',
  slug: 'css-formatter',
  category: 'developer',
  title: 'CSS formatter',
  summary: 'Pretty-print or minify CSS, changing only whitespace, with errors pointing to the line and column.',
  about:
    'Only whitespace that CSS gives no meaning to is changed: around { } ; and commas, after the : of a declaration, around the > + ~ combinators between selectors, and just inside brackets. Every other space is kept, so a .b (an element inside a) stays different from a.b, and calc(100% - 2rem) keeps the spaces it needs. Values, numbers, colours, quotes and comments are kept exactly as written; the only other change is the optional ; at the end of a block, which is added when pretty-printing and dropped when minifying. Line breaks inside a value, as in grid-template-areas, are kept. Nested rules, @media, @supports, @font-face, @keyframes and @layer are all formatted. Before the result is shown, it is read again and compared with the original token by token. This is plain CSS: Sass, SCSS and Less are not, and // does not start a comment in CSS.',
  keywords: ['css beautifier', 'css minifier', 'css pretty print', 'css prettify', 'minify css', 'css lint'],
  input: 'text',
  output: 'text',
  inputLabel: 'CSS',
  example:
    '/* Layout */\n:root{--gap:8px;--brand:#0a7}\n.card,.panel>h2+p{display:grid;gap:var(--gap) calc(var(--gap)*2);grid-template-areas:\n    "head head"\n    "side main";color:var(--brand)!important}\n@media screen and (min-width:600px){.card:hover{color:rgb(0 0 0 / 50%)}.card .title::after{content:"; {"}}\n.nav{display:flex;& a{color:inherit}>li{margin:0}}',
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
    { key: 'selectorsPerLine', type: 'boolean', label: 'Each selector on its own line', default: true },
    { key: 'removeComments', type: 'boolean', label: 'Remove comments', default: false },
  ],
  run: async (text, params) =>
    (await import('./impl/cssformat')).formatCss(text, {
      indent: indentText(params.indent),
      removeComments: params.removeComments === true,
      selectorsPerLine: params.selectorsPerLine === true,
    }),
});

export const yamlValidator = defineTool({
  id: 'developer.yaml-format',
  slug: 'yaml-validator',
  category: 'developer',
  title: 'YAML validator and formatter',
  summary: 'Check YAML for errors and duplicate keys, then re-indent it, keeping comments and every value as written.',
  about:
    'Follows YAML 1.2, as current parsers do, and reports syntax errors, duplicate keys and aliases with no anchor, with the line and column. Formatting keeps comments, anchors, tags, document markers and how every value was written: 010, 1.50 and yes stay as they are, quoted text keeps its quotes, and { } and [ ] stay on one line unless you choose to expand them. Long lines are never folded. YAML 1.1, which PyYAML, Go’s yaml.v2 and many older tools still read, gives some plain values another meaning: yes, no, on and off are true or false, 010 is 8, 1:30 is 90 and 2026-01-01 is a date, which is how the country code NO turns into false. With “Make it mean the same to YAML 1.1 parsers”, text that YAML 1.1 would read as something else gets quotes, and numbers are written so that both read the same value (010 becomes 10). Merge keys (<<) are left alone.',
  keywords: ['yaml lint', 'yaml checker', 'yml validator', 'yaml formatter', 'yaml beautifier', 'yaml pretty print'],
  input: 'text',
  output: 'text',
  inputLabel: 'YAML',
  example: '# A deployment\nname:   web\nreplicas: 3\nports: [80, 443]\nenv:\n- name: COUNTRY\n  value: NO     # Norway\n- name: DEBUG\n  value: off\nversion: 010\n',
  params: [
    {
      key: 'indent',
      type: 'select',
      label: 'Indentation',
      default: '2',
      options: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
      ],
    },
    { key: 'indentLists', type: 'boolean', label: 'Indent lists under a key', default: true },
    { key: 'expandFlow', type: 'boolean', label: 'Write { } and [ ] as indented blocks', default: false },
    {
      key: 'yaml11',
      type: 'boolean',
      label: 'Make it mean the same to YAML 1.1 parsers',
      default: false,
      help: 'For PyYAML, Go’s yaml.v2 and other tools that read YAML 1.1: quotes yes, no, on, off, 1:30 and dates, and writes 010 as 10.',
    },
  ],
  verdict: () => ({ ok: true, text: tm('tools.code.developer.validYaml', 'Valid YAML.') }),
  run: async (text, params) =>
    (await import('./impl/yaml')).formatYaml(text, {
      indent: Number(params.indent),
      indentLists: params.indentLists === true,
      expandFlow: params.expandFlow === true,
      yaml11: params.yaml11 === true,
    }),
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
export default [jsonFormatter, jsonValidator, jsonSchemaValidator, xmlFormatter, sqlFormatter, cssFormatter, yamlValidator, base64, urlEncoder, regexTester, jwtDecoder, uuidGenerator, numberBaseConverter];
