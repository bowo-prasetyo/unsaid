/** Data tool implementations, loaded when a data tool first runs. */
import { tm } from '../../i18n/messages';
import { ToolError, type Table } from "../../core/types";
import { detectDelimiter, parseCsv } from "../lib/csv";
import { nodeToCell, parseJson, type JsonNode } from "../lib/json";

export function csvToTable(text: string, delimiterChoice: string | null, header: boolean): Table {
  const delimiter = delimiterChoice ?? detectDelimiter(text);
  const rows = parseCsv(text, delimiter);
  if (rows.length === 0) return { columns: [], rows: [] };
  return header ? rectangular(rows[0]!, rows.slice(1)) : rectangular([], rows);
}

/** Make every row as wide as the header, padding short rows and naming extra columns. */
export function rectangular(columns: string[], rows: string[][]): Table {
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
  if (!records.every((r) => r.t === 'object')) throw new ToolError(tm('tools.code.data.makeTableJson', 'To make a table, the JSON must be an object, a list of objects or a list of lists.'));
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

export const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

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

/** Find a column by name (any case) or by number (1 is the first). */
export function findColumn(table: Table, ref: string, what: string): number {
  const r = ref.trim();
  const byName = table.columns.findIndex((c) => c.toLowerCase() === r.toLowerCase());
  if (byName >= 0) return byName;
  if (/^\d+$/.test(r) && Number(r) >= 1 && Number(r) <= table.columns.length) return Number(r) - 1;
  throw new ToolError(tm('tools.code.data.noColumn', '{{what}}: there is no column “{{column}}”. Columns: {{columns}}.', { what, column: r, columns: table.columns.map((c, i) => c || `#${i + 1}`).join(', ') }));
}

export const numeric = (s: string) => (/^\s*-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(s) ? Number(s) : null);

export interface TableQuery {
  columns: string;
  filterColumn: string;
  operator: string;
  value: string;
  sortColumn: string;
  sortOrder: 'asc' | 'desc';
  limit: number;
}

export function queryTable(table: Table, q: TableQuery): Table {
  let rows = table.rows;
  if (q.filterColumn.trim()) {
    const col = findColumn(table, q.filterColumn, tm('tools.code.data.filter', 'Filter'));
    const v = q.value.toLowerCase();
    const target = numeric(q.value);
    const compare = (cell: string, test: (a: number, b: number) => boolean) => {
      const n = numeric(cell);
      if (target === null) throw new ToolError(tm('tools.code.data.notNumber', '“{{text}}” is not a number, so it cannot be compared with {{operator}}.', { text: q.value, operator: q.operator }));
      return n !== null && test(n, target);
    };
    const tests: Record<string, (cell: string) => boolean> = {
      contains: (c) => c.toLowerCase().includes(v),
      'not-contains': (c) => !c.toLowerCase().includes(v),
      equals: (c) => (target !== null && numeric(c) !== null ? numeric(c) === target : c.toLowerCase() === v),
      'not-equals': (c) => !(target !== null && numeric(c) !== null ? numeric(c) === target : c.toLowerCase() === v),
      'starts-with': (c) => c.toLowerCase().startsWith(v),
      'ends-with': (c) => c.toLowerCase().endsWith(v),
      '>': (c) => compare(c, (a, b) => a > b),
      '>=': (c) => compare(c, (a, b) => a >= b),
      '<': (c) => compare(c, (a, b) => a < b),
      '<=': (c) => compare(c, (a, b) => a <= b),
      empty: (c) => c.trim() === '',
      'not-empty': (c) => c.trim() !== '',
    };
    const test = tests[q.operator];
    if (!test) throw new ToolError(tm('tools.code.data.unknownCondition', 'Unknown condition “{{operator}}”.', { operator: q.operator }));
    rows = rows.filter((r) => test(r[col] ?? ''));
  }
  if (q.sortColumn.trim()) {
    const col = findColumn(table, q.sortColumn, tm('tools.code.data.sort', 'Sort'));
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    const dir = q.sortOrder === 'desc' ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      const x = a[col] ?? '';
      const y = b[col] ?? '';
      const nx = numeric(x);
      const ny = numeric(y);
      // Numbers by value; empty cells last in either order.
      if (x.trim() === '' || y.trim() === '') return (x.trim() === '' ? 1 : 0) - (y.trim() === '' ? 1 : 0);
      return dir * (nx !== null && ny !== null ? nx - ny : collator.compare(x, y));
    });
  }
  if (q.limit > 0) rows = rows.slice(0, q.limit);
  if (!q.columns.trim()) return { columns: table.columns, rows };
  const keep = q.columns.split(',').map((c) => findColumn(table, c, tm('tools.code.data.columns', 'Columns')));
  return { columns: keep.map((i) => table.columns[i]!), rows: rows.map((r) => keep.map((i) => r[i] ?? '')) };
}
