/** Turning values into text for copying and files for downloading. */
import { stringifyJson } from '../tools/lib/json';
import type { Diff, Table, TypedValue } from './types';

/** RFC 4180 CSV: fields with the delimiter, quotes or line breaks are quoted; lines end with CRLF. */
export function tableToCsv(table: Table, delimiter = ','): string {
  const field = (s: string) => (s.includes(delimiter) || /["\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return (table.columns.length ? [table.columns, ...table.rows] : table.rows).map((row) => row.map(field).join(delimiter)).join('\r\n');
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

/** File extensions for common media types, for naming downloads. */
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'application/pdf': 'pdf', 'text/plain': 'txt' };
export const extensionFor = (type: string) => EXTENSIONS[type] ?? 'bin';

/**
 * What "Copy" puts on the clipboard, or null when the value is not text
 * (bytes: download them instead). Tables are tab-separated, so they paste
 * into spreadsheets as cells.
 */
export function valueToClipboard(v: TypedValue): string | null {
  switch (v.type) {
    case 'text':
      return v.value;
    case 'table':
      return [v.value.columns, ...v.value.rows].map((r) => r.map((c) => c.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
    case 'summary':
      return v.value.map((i) => (i.code ? `${i.label}:\n${i.value}` : `${i.label}: ${i.value}${i.note ? ` (${i.note})` : ''}`)).join('\n');
    case 'diff':
      return diffToText(v.value);
    case 'json':
      return stringifyJson(v.value, { indent: '  ' });
    case 'bytes':
      return null;
  }
}

/** What "Download" saves. */
const TEXT_FORMATS = { csv: 'text/csv;charset=utf-8', json: 'application/json', xml: 'application/xml', yaml: 'application/yaml' } as const;

export function valueToFile(v: TypedValue, baseName: string): { name: string; type: string; content: string | Uint8Array<ArrayBuffer> } {
  switch (v.type) {
    case 'text': {
      // A converter's text is a file of the format it names (csv-to-json gives JSON): name it so, for Download and for Unsent.
      const format = /-to-(csv|json|xml|yaml)$/.exec(baseName)?.[1] as keyof typeof TEXT_FORMATS | undefined;
      return format ? { name: `${baseName}.${format}`, type: TEXT_FORMATS[format], content: v.value } : { name: `${baseName}.txt`, type: 'text/plain;charset=utf-8', content: v.value };
    }
    case 'table':
      return { name: `${baseName}.csv`, type: 'text/csv;charset=utf-8', content: tableToCsv(v.value) };
    case 'summary':
      return { name: `${baseName}.txt`, type: 'text/plain;charset=utf-8', content: valueToClipboard(v)! };
    case 'diff':
      return { name: `${baseName}.${v.value.granularity === 'line' ? 'diff' : 'txt'}`, type: 'text/plain;charset=utf-8', content: diffToText(v.value) };
    case 'json':
      return { name: `${baseName}.json`, type: 'application/json', content: `${stringifyJson(v.value, { indent: '  ' })}\n` };
    case 'bytes':
      return { name: v.value.name ?? `${baseName}.${extensionFor(v.value.type)}`, type: v.value.type || 'application/octet-stream', content: new Uint8Array(v.value.bytes) };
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
