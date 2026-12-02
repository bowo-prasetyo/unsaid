import { defineTool, ToolError, type Table } from '../core/types';
import { tableToCsv } from '../core/values';
import { detectDelimiter, parseCsv } from './lib/csv';
import { nodeToCell, parseJson, type JsonNode } from './lib/json';

const DELIMITERS = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' } as const;
const delimiterOptions = [
  { value: 'comma', label: 'Comma ( , )' },
  { value: 'semicolon', label: 'Semicolon ( ; )' },
  { value: 'tab', label: 'Tab' },
  { value: 'pipe', label: 'Pipe ( | )' },
];

/** Make every row as wide as the header, padding short rows and naming extra columns. */
function rectangular(columns: string[], rows: string[][]): Table {
  const width = Math.max(columns.length, ...rows.map((r) => r.length));
  const cols = [...columns];
  for (let i = cols.length; i < width; i++) cols.push(`Column ${i + 1}`);
  return { columns: cols, rows: rows.map((r) => (r.length === width ? r : [...r, ...Array<string>(width - r.length).fill('')])) };
}

export function jsonToTable(text: string): Table {
  const root = parseJson(text);
  const records: JsonNode[] = root.t === 'array' ? root.items : [root];
  if (records.length === 0) return { columns: [], rows: [] };
  if (records.every((r) => r.t === 'array')) {
    return rectangular([], records.map((r) => (r.t === 'array' ? r.items.map(nodeToCell) : [])));
  }
  if (!records.every((r) => r.t === 'object')) throw new ToolError('To make a table, the JSON must be an object, a list of objects or a list of lists.');
  // Columns: every key, in the order first seen.
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const r of records) if (r.t === 'object') for (const [k] of r.entries) if (!seen.has(k)) seen.add(k), columns.push(k);
  const rows = records.map((r) => {
    const map = new Map(r.t === 'object' ? r.entries : []);
    return columns.map((c) => {
      const v = map.get(c);
      return v ? nodeToCell(v) : '';
    });
  });
  return { columns, rows };
}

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
  run: (text) => jsonToTable(text),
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
  run: (text, params) => {
    const delimiter = params.delimiter === 'auto' ? detectDelimiter(text) : DELIMITERS[params.delimiter as keyof typeof DELIMITERS];
    const rows = parseCsv(text, delimiter);
    if (rows.length === 0) return { columns: [], rows: [] };
    return params.header ? rectangular(rows[0]!, rows.slice(1)) : rectangular([], rows);
  },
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

const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

export function tableToJson(table: Table, detectTypes: boolean): string {
  const cell = (v: string) => {
    if (detectTypes) {
      if (JSON_NUMBER.test(v)) return v;
      if (v === 'true' || v === 'false') return v;
      if (v === '') return 'null';
    }
    return JSON.stringify(v);
  };
  const lines = table.rows.map((r) => `  {${table.columns.map((c, i) => `${JSON.stringify(c)}: ${cell(r[i] ?? '')}`).join(', ')}}`);
  return lines.length === 0 ? '[]' : `[\n${lines.join(',\n')}\n]`;
}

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
  run: (table, params) => tableToJson(table, params.detectTypes === true),
});
