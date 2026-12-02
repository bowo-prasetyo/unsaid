/** Turning values into text for copying and files for downloading. */
import type { Diff, Table, TypedValue } from './types';

/** RFC 4180 CSV: fields with the delimiter, quotes or line breaks are quoted; lines end with CRLF. */
export function tableToCsv(table: Table, delimiter = ','): string {
  const field = (s: string) => (s.includes(delimiter) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [table.columns, ...table.rows].map((row) => row.map(field).join(delimiter)).join('\r\n');
}

/**
 * A diff as text. Line diffs use the unified-diff line prefixes ("+", "-",
 * and a space); word and character diffs mark changes inline the way
 * `git diff --word-diff` does: [-removed-]{+added+}.
 */
export function diffToText(diff: Diff): string {
  if (diff.granularity !== 'line') {
    return diff.ops.map((o) => (o.op === 'equal' ? o.text : o.op === 'delete' ? `[-${o.text}-]` : `{+${o.text}+}`)).join('');
  }
  const prefix = { equal: ' ', insert: '+', delete: '-' } as const;
  return diff.ops
    .flatMap((o) => o.text.replace(/\n$/, '').split('\n').map((line) => prefix[o.op] + line))
    .join('\n');
}

/** What "Copy" puts on the clipboard. Tables are tab-separated, so they paste into spreadsheets as cells. */
export function valueToClipboard(v: TypedValue): string {
  switch (v.type) {
    case 'text':
      return v.value;
    case 'table':
      return [v.value.columns, ...v.value.rows].map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
    case 'summary':
      return v.value.map((i) => (i.code ? `${i.label}:\n${i.value}` : `${i.label}: ${i.value}${i.note ? ` (${i.note})` : ''}`)).join('\n');
    case 'diff':
      return diffToText(v.value);
  }
}

/** What "Download" saves. */
export function valueToFile(v: TypedValue, baseName: string): { name: string; type: string; content: string } {
  switch (v.type) {
    case 'text':
      return { name: `${baseName}.txt`, type: 'text/plain;charset=utf-8', content: v.value };
    case 'table':
      return { name: `${baseName}.csv`, type: 'text/csv;charset=utf-8', content: tableToCsv(v.value) };
    case 'summary':
      return { name: `${baseName}.txt`, type: 'text/plain;charset=utf-8', content: valueToClipboard(v) };
    case 'diff':
      return { name: `${baseName}.${v.value.granularity === 'line' ? 'diff' : 'txt'}`, type: 'text/plain;charset=utf-8', content: diffToText(v.value) };
  }
}

/**
 * Numbers for display: at most 12 significant digits, so binary floating
 * point noise (0.30000000000000004) never shows. Fixed locale so the output
 * is the same everywhere and in tests.
 */
export function formatNumber(n: number, maxSignificant = 12): string {
  if (!Number.isFinite(n)) return String(n);
  if (n !== 0 && (Math.abs(n) >= 1e21 || Math.abs(n) < 1e-9)) return n.toPrecision(Math.min(maxSignificant, 21)).replace(/\.?0+e/, 'e');
  return new Intl.NumberFormat('en-US', { maximumSignificantDigits: maxSignificant }).format(n);
}
