import { defineTool } from '../core/types';
import { tableToCsv } from '../core/values';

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
  params: [{ key: 'delimiter', type: 'select', label: 'Delimiter', default: 'comma', options: delimiterOptions }],
  run: (table, params) => tableToCsv(table, DELIMITERS[params.delimiter as keyof typeof DELIMITERS]),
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
    'Follows YAML 1.2, so “yes” and “no” stay text, as in modern parsers. Integers of any size stay exact. Several documents separated by --- become a JSON list. Anchors and aliases are expanded (at most 1,000, so a “billion laughs” file cannot exhaust memory). For YAML files, Unsent converts whole files.',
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
