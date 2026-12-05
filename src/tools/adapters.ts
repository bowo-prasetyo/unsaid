/**
 * Building a tool's input from what people type, paste or drop, with the
 * same rules on tool pages and at the start of a workflow (docs/SPEC.md §5.2).
 */
import { tm } from '../i18n/messages';
import { ToolError, type Bytes, type ValueType } from '../core/types';
import { parseJson, stringifyJson, type JsonNode } from './lib/json';

/** Text to the value a tool reads: a table from CSV (delimiter detected, first row the header), or parsed JSON. */
export async function fromText(type: ValueType, text: string): Promise<unknown> {
  switch (type) {
    case 'text':
      return text;
    case 'table':
      if (text.trim() === '') throw new ToolError(tm('tools.code.adapters.pasteTableCsv', 'Paste a table as CSV or tab-separated text, with a header row.'));
      return (await import('./impl/data')).csvToTable(text, null, true);
    case 'json':
      return parseJson(text);
    default:
      throw new ToolError(tm('tools.code.adapters.typedText', 'A {{type}} cannot be typed as text.', { type }));
  }
}

/** Convert a step's output for a step that reads text (the one implicit conversion, see canFeed). */
export const jsonAsText = (node: JsonNode) => stringifyJson(node, { indent: '  ' });

/** Bytes from a data: URL, as tool examples give them. */
export function fromDataUrl(url: string, name?: string): Bytes {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) throw new ToolError(tm('tools.code.adapters.dataUrl', 'Not a data: URL.'));
  const bytes = m[2] ? Uint8Array.from(atob(m[3]!), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[3]!));
  return { bytes, type: m[1] || 'application/octet-stream', ...(name ? { name } : {}) };
}
