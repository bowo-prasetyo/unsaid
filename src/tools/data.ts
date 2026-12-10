import { defineTool } from '../core/types';
import { tableToCsv } from '../core/values';
import { tm, tmn } from '../i18n/messages';
import { verdictFromTones } from './verdict';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/data');

const DELIMITERS = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' } as const;
const delimiterOptions = [
  { value: 'comma', label: 'Comma ( , )' },
  { value: 'semicolon', label: 'Semicolon ( ; )' },
  { value: 'tab', label: 'Tab' },
  { value: 'pipe', label: 'Pipe ( | )' },
];

export const jsonToTableTool = defineTool({
  id: 'data.json-to-table',
  slug: 'json-to-table',
  category: 'data',
  title: 'JSON to table',
  summary: 'Turn a JSON list of objects into a table, ready to copy into a spreadsheet or save as CSV.',
  about: 'Every key becomes a column, in the order it first appears; missing keys leave empty cells. Nested objects and lists are kept as compact JSON in their cell. Numbers are kept exactly as written.',
  keywords: ['json to csv', 'json to excel', 'json table viewer'],
  input: 'text',
  output: 'table',
  inputLabel: 'JSON',
  example: '[\n  {"id": "00123", "name": "Ada", "score": 98.50},\n  {"id": "00124", "name": "Grace", "tags": ["navy", "cobol"]}\n]',
  params: [],
  run: async (text) => (await impl()).jsonToTable(text),
});

export const csvToTable = defineTool({
  id: 'data.csv-to-table',
  slug: 'csv-viewer',
  category: 'data',
  title: 'CSV viewer',
  summary: 'Read CSV or tab-separated text into a table you can inspect, copy or convert.',
  about: 'Handles quoted fields, quotes inside quotes and line breaks inside fields (RFC 4180). The delimiter is detected from the first lines unless you choose one. Every value stays text, so codes such as 00123 keep their leading zeros.',
  keywords: ['csv parser', 'tsv', 'csv to table'],
  input: 'text',
  output: 'table',
  inputLabel: 'CSV',
  example: 'id;name;city\n00123;Ada;"London; UK"\n00124;Grace;"New York"',
  params: [
    { key: 'delimiter', type: 'select', label: 'Delimiter', default: 'auto', options: [{ value: 'auto', label: 'Detect' }, ...delimiterOptions] },
    { key: 'header', type: 'boolean', label: 'First row is a header', default: true },
  ],
  run: async (text, params) => (await impl()).csvToTable(text, params.delimiter === 'auto' ? null : DELIMITERS[params.delimiter as keyof typeof DELIMITERS], params.header === true),
});

export const csvValidator = defineTool({
  id: 'data.csv-validate',
  slug: 'csv-validator',
  category: 'data',
  title: 'CSV validator',
  summary: 'Check CSV for unclosed quotes, stray quotes and rows with the wrong number of fields, with every problem listed by line.',
  about:
    'Reads CSV strictly, as RFC 4180 describes, and lists every problem with its line instead of stopping at the first: a quoted field that is never closed, text after a closing quote, a quote inside a field that does not start with one, a space before an opening quote, and rows with a different number of fields than the header (or the first row), reported on the line where the row starts. It also warns about what is valid but read differently by different tools: blank lines, a byte order mark, mixed line endings, empty or repeated column names, and spaces around values. Line breaks inside quoted fields are allowed. The delimiter is detected from the first lines unless you choose one. To see the data as a table, use the CSV viewer, which reads the same text leniently.',
  keywords: ['csv checker', 'csv lint', 'validate csv', 'csv format check', 'tsv validator'],
  input: 'text',
  output: 'summary',
  inputLabel: 'CSV',
  example: 'id,name,city\n00123,Ada,"London, UK"\n00124,Grace,New "York"\n00125,Linus\n',
  params: [
    { key: 'delimiter', type: 'select', label: 'Delimiter', default: 'auto', options: [{ value: 'auto', label: 'Detect' }, ...delimiterOptions] },
    { key: 'header', type: 'boolean', label: 'First row is a header', default: true },
  ],
  verdict: (items) =>
    verdictFromTones(items, {
      valid: () => tm('tools.code.data.validCsv', 'Valid CSV.'),
      warnings: () => tm('tools.code.data.validCsvWarnings', 'Valid CSV, with warnings below.'),
      invalid: () => tm('tools.code.data.invalidCsv', 'Not valid CSV: see the problems below.'),
    }),
  run: async (text, params) =>
    (await import('./impl/validate')).checkCsv(text, { delimiter: params.delimiter === 'auto' ? null : DELIMITERS[params.delimiter as keyof typeof DELIMITERS], header: params.header === true }),
});

export const ibanValidator = defineTool({
  id: 'data.iban-validate',
  slug: 'iban-validator',
  category: 'data',
  title: 'IBAN validator',
  summary: 'Check an IBAN, or a list of them, and see its country, bank code and account number.',
  about:
    'Checks what an IBAN itself can prove, as ISO 13616 and the SWIFT IBAN Registry define it: a country that uses IBANs, its exact length, which places hold digits or letters, and the two check digits after the country code, which catch nearly every mistyped character or swapped pair. For 15 countries it also checks the national check digits inside the account number (Belgium, Bosnia and Herzegovina, Czechia, Estonia, France, Monaco, Montenegro, North Macedonia, Norway, Poland, Portugal, Serbia, Slovakia, Slovenia and Spain), which catch an IBAN made from a mistyped account number. It cannot tell whether the account exists or is open: only the bank can. Spaces and an “IBAN” label in front are ignored; lower case is accepted, with a warning. Check digits 00, 01 and 99 are refused, though the arithmetic alone would allow them. Territories that use another country’s IBANs are named: accounts in Jersey start with GB, in Réunion with FR. Paste a list, one per line, to check many at once. Nothing you type leaves your device.',
  keywords: ['iban checker', 'iban check', 'validate iban', 'bank account number', 'bban', 'sepa'],
  input: 'text',
  output: 'summary',
  inputLabel: 'IBAN',
  example: 'FR76 3000 6000 0112 3456 7890 189',
  params: [{ key: 'national', type: 'boolean', label: 'Check national check digits where known', default: true }],
  verdict: (items) => {
    // A list is one item a line, each labelled with its line; one IBAN starts with the IBAN itself.
    const list = items.length > 0 && items[0]!.label !== tm('tools.code.iban.iban', 'IBAN');
    if (!list) {
      return verdictFromTones(items, {
        valid: () => tm('tools.code.data.validIban', 'Valid IBAN.'),
        warnings: () => tm('tools.code.data.validIbanWarning', 'Valid IBAN, with a warning below.'),
        invalid: () => tm('tools.code.data.invalidIban', 'Not a valid IBAN: see below.'),
      });
    }
    const failed = items.filter((i) => i.tone === 'fail').length;
    return failed > 0
      ? { ok: false, text: tmn('tools.code.data.invalidIbans', '{{count}} of {{total}} IBANs is not valid.', '{{count}} of {{total}} IBANs are not valid.', failed, { total: items.length }) }
      : { ok: true, text: tmn('tools.code.data.validIbans', 'The IBAN is valid.', 'All {{count}} IBANs are valid.', items.length) };
  },
  run: async (text, params) => (await import('./impl/iban')).checkIbans(text, { national: params.national !== false }),
});

export const tableToCsvTool = defineTool({
  id: 'data.table-to-csv',
  slug: 'table-to-csv',
  category: 'data',
  title: 'Table to CSV',
  summary: 'Write a table as CSV text with the delimiter you choose.',
  about: 'Fields that contain the delimiter, quotes or line breaks are quoted, as RFC 4180 describes. Lines end with CRLF, which every spreadsheet reads.',
  keywords: ['export csv'],
  input: 'table',
  output: 'text',
  params: [
    { key: 'delimiter', type: 'select', label: 'Delimiter', default: 'comma', options: delimiterOptions },
    { key: 'header', type: 'boolean', label: 'Start with the header row', default: true },
  ],
  run: (table, params) => tableToCsv(params.header === false ? { columns: [], rows: table.rows } : table, DELIMITERS[params.delimiter as keyof typeof DELIMITERS]),
});

export const tableToJsonTool = defineTool({
  id: 'data.table-to-json',
  slug: 'table-to-json',
  category: 'data',
  title: 'Table to JSON',
  summary: 'Write a table as a JSON list of objects, one per row.',
  about: 'With type detection on, cells that are valid JSON numbers, true or false are written without quotes and empty cells become null. Values with leading zeros such as 00123 are not valid JSON numbers, so they stay strings. Numbers are written exactly as they appear in the cell.',
  keywords: ['csv to json'],
  input: 'table',
  output: 'text',
  params: [{ key: 'detectTypes', type: 'boolean', label: 'Detect numbers, true/false and empty cells', default: true }],
  run: async (table, params) => (await impl()).tableToJson(table, params.detectTypes === true),
});

const indentOptions = [
  { value: '2', label: '2 spaces' },
  { value: '4', label: '4 spaces' },
];

export const yamlToJsonTool = defineTool({
  id: 'data.yaml-to-json',
  slug: 'yaml-to-json',
  category: 'data',
  title: 'YAML to JSON',
  summary: 'Convert YAML (Kubernetes manifests, CI configs, front matter) to JSON, with errors pointing to the line.',
  about:
    'Follows YAML 1.2, so “yes” and “no” stay text, as in modern parsers. Integers of any size stay exact. Several documents separated by --- become a JSON list. Anchors and aliases are expanded (at most 1,000, so a “billion laughs” file cannot exhaust memory).',
  keywords: ['yml to json', 'yaml parser', 'yaml converter'],
  input: 'text',
  output: 'text',
  inputLabel: 'YAML',
  example: 'name: everyday-tools\nversion: 2\nid: 12345678901234567890\nsteps:\n  - checkout\n  - run: npm test\n    env: { CI: true }\nenabled: yes',
  params: [{ key: 'indent', type: 'select', label: 'Indentation', default: '2', options: [...indentOptions, { value: 'minify', label: 'Minify' }] }],
  run: async (text, params) => (await import('./impl/yaml')).yamlToJson(text, params.indent === 'minify' ? '' : ' '.repeat(Number(params.indent))),
});

export const jsonToYamlTool = defineTool({
  id: 'data.json-to-yaml',
  slug: 'json-to-yaml',
  category: 'data',
  title: 'JSON to YAML',
  summary: 'Convert JSON to readable YAML.',
  about: 'Strings that YAML would otherwise read as something else (“true”, “1.0”, “null”, “2026-01-01”) are quoted so the YAML means exactly what the JSON did. Whole numbers of any size stay exact; long lines are never folded.',
  keywords: ['json to yml', 'yaml converter'],
  input: 'text',
  output: 'text',
  inputLabel: 'JSON',
  example: '{"name":"everyday-tools","version":"1.0","id":12345678901234567890,"tags":["data","yaml"],"nested":{"enabled":true,"note":null}}',
  params: [{ key: 'indent', type: 'select', label: 'Indentation', default: '2', options: indentOptions }],
  run: async (text, params) => (await import('./impl/yaml')).jsonToYaml(text, Number(params.indent)),
});

export const tableQuery = defineTool({
  id: 'data.table-query',
  slug: 'table-filter-sort',
  category: 'data',
  title: 'Filter and sort a table',
  summary: 'Keep the rows that match a condition, sort by a column, and choose which columns to keep.',
  about:
    'Columns can be named (in any case) or numbered from 1. Numbers are compared and sorted by value, so 9 comes before 10; text is compared without regard to case. Empty cells always sort last. Use it in a workflow after the CSV viewer or JSON to table, then save the result as CSV or JSON.',
  keywords: ['csv filter', 'sort csv', 'select columns', 'table query'],
  input: 'table',
  output: 'table',
  params: [
    { key: 'filterColumn', type: 'text', label: 'Filter on column', default: '', placeholder: 'Name or number (empty for no filter)' },
    {
      key: 'operator',
      type: 'select',
      label: 'Condition',
      default: 'contains',
      options: [
        { value: 'contains', label: 'contains' },
        { value: 'not-contains', label: 'does not contain' },
        { value: 'equals', label: 'equals' },
        { value: 'not-equals', label: 'does not equal' },
        { value: 'starts-with', label: 'starts with' },
        { value: 'ends-with', label: 'ends with' },
        { value: '>', label: 'is greater than' },
        { value: '>=', label: 'is at least' },
        { value: '<', label: 'is less than' },
        { value: '<=', label: 'is at most' },
        { value: 'empty', label: 'is empty' },
        { value: 'not-empty', label: 'is not empty' },
      ],
    },
    { key: 'value', type: 'text', label: 'Value', default: '' },
    { key: 'sortColumn', type: 'text', label: 'Sort by column', default: '', placeholder: 'Name or number (empty to keep the order)' },
    { key: 'sortOrder', type: 'select', label: 'Sort order', default: 'asc', options: [{ value: 'asc', label: 'Ascending (A → Z, 1 → 9)' }, { value: 'desc', label: 'Descending (Z → A, 9 → 1)' }] },
    { key: 'columns', type: 'text', label: 'Keep columns', default: '', placeholder: 'e.g. name, city (empty for all)' },
    { key: 'limit', type: 'number', label: 'Keep the first rows (0 for all)', default: 0, min: 0, integer: true },
  ],
  run: async (table, params) =>
    (await impl()).queryTable(table, {
      columns: String(params.columns),
      filterColumn: String(params.filterColumn),
      operator: String(params.operator),
      value: String(params.value),
      sortColumn: String(params.sortColumn),
      sortOrder: params.sortOrder === 'desc' ? 'desc' : 'asc',
      limit: Number(params.limit),
    }),
});

export const jsonQuery = defineTool({
  id: 'data.json-query',
  slug: 'json-query',
  category: 'data',
  title: 'JSON query',
  summary: 'Pick values out of JSON with a path such as items[*].name, and get JSON back.',
  about:
    'Paths use a small part of JSONPath: keys (items.name or ["key with spaces"]), indexes (items[0], items[-1] for the last), every element (items[*]), slices (items[1:3], end not included) and “..id” for every id at any depth. A leading $ is optional. A path with *, .. or a slice gives a list of all matches; a plain path gives the one value it names, or says where it stopped. Numbers are kept exactly as written. In a workflow, follow it with JSON to table to get a table.',
  keywords: ['jsonpath', 'json path', 'extract json', 'jq', 'json filter'],
  input: 'json',
  output: 'json',
  example: '{"store":{"books":[{"title":"Emma","price":8.95,"id":"b1"},{"title":"Dune","price":12.50,"id":"b2"}],"owner":{"name":"Ada","id":"o1"}}}',
  params: [{ key: 'path', type: 'text', label: 'Path', default: 'store.books[*].title', code: true, placeholder: 'e.g. items[*].name' }],
  run: async (json, params) => (await import('./impl/jsonquery')).queryJson(json, String(params.path)),
});

export const xmlToJsonTool = defineTool({
  id: 'data.xml-to-json',
  slug: 'xml-to-json',
  category: 'data',
  title: 'XML to JSON',
  summary: 'Convert XML to JSON: attributes become “@name” keys, and repeated elements become lists.',
  about:
    'Attributes are written as keys starting with @ (id="1" becomes "@id": "1"), and the text of an element that also has attributes or children as "#text". Every value stays text, as it is in XML, so 08.95 is not turned into 8.95. An element that appears more than once becomes a list; choose “Lists for records” so every element that contains other elements is a list, and the shape does not depend on how many there are. Text mixed with elements (<p>a <b>b</b> c</p>) loses its order. Entity definitions (<!ENTITY>) are refused rather than expanded.',
  keywords: ['xml parser', 'xml converter', 'xml to json online'],
  input: 'text',
  output: 'json',
  inputLabel: 'XML',
  example: '<?xml version="1.0"?>\n<catalog lang="en">\n  <book id="b1"><title>Emma</title><price>08.95</price></book>\n  <book id="b2"><title>Dune &amp; more</title></book>\n</catalog>',
  params: [{ key: 'alwaysLists', type: 'boolean', label: 'Lists for records (elements that contain elements)', default: false }],
  run: async (text, params) => (await import('./impl/xml')).xmlToJson(text, params.alwaysLists === true),
});

export const jsonToXmlTool = defineTool({
  id: 'data.json-to-xml',
  slug: 'json-to-xml',
  category: 'data',
  title: 'JSON to XML',
  summary: 'Convert JSON to indented XML, with “@name” keys as attributes.',
  about:
    'Follows the same conventions as XML to JSON, so the two round-trip: keys starting with @ become attributes, "#text" becomes element text, and a list becomes repeated elements. Numbers are written exactly as in the JSON. If the JSON is an object with a single key, that key is the root element; otherwise everything is wrapped in a root element you name. Keys that cannot be XML names (such as “2nd” or “a b”) are reported.',
  keywords: ['json to xml online', 'xml builder'],
  input: 'json',
  output: 'text',
  example: '{"catalog":{"@lang":"en","book":[{"@id":"b1","title":"Emma","price":8.95},{"@id":"b2","title":"Dune & more"}]}}',
  params: [
    { key: 'declaration', type: 'boolean', label: 'Start with an XML declaration', default: true },
    { key: 'root', type: 'text', label: 'Root element (when one is needed)', default: 'root', code: true },
  ],
  run: async (json, params) => (await import('./impl/xml')).jsonToXml(json, params.declaration === true, String(params.root)),
});

export const tableToXmlTool = defineTool({
  id: 'data.table-to-xml',
  slug: 'table-to-xml',
  category: 'data',
  title: 'Table to XML',
  summary: 'Write a table as XML: one element per row, one child element per column.',
  about:
    'Each row becomes an <item> element (or the name you choose) inside a root element, and each column a child element named after its header. Headers that cannot be XML names are adjusted: “first name” becomes first_name, “2024” becomes _2024, and an empty header becomes column_3 after its position. Every value is written as text, exactly as in the cell, so 00123 keeps its zeros; &, < and > are escaped.',
  keywords: ['csv to xml', 'spreadsheet to xml', 'export xml'],
  input: 'table',
  output: 'text',
  params: [
    { key: 'declaration', type: 'boolean', label: 'Start with an XML declaration', default: true },
    { key: 'root', type: 'text', label: 'Root element', default: 'root', code: true },
    { key: 'row', type: 'text', label: 'Element for each row', default: 'item', code: true },
  ],
  run: async (table, params) => (await import('./impl/xml')).tableToXml(table, params.declaration === true, String(params.root), String(params.row)),
});

/** This category's tools, in catalogue order. */
export default [jsonQuery, jsonToTableTool, csvToTable, csvValidator, ibanValidator, tableQuery, tableToCsvTool, tableToJsonTool, tableToXmlTool, yamlToJsonTool, jsonToYamlTool, xmlToJsonTool, jsonToXmlTool];
