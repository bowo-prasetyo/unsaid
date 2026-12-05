/**
 * A small, documented JSON path language (a subset of JSONPath):
 *   items[0].name      keys and indexes (negative indexes count from the end)
 *   ["key with spaces"]  quoted keys
 *   items[*].name      every element or value
 *   items[1:3]         a slice (end not included)
 *   ..id               every "id" at any depth
 * A leading $ is optional. A path with *, .. or a slice returns a list of
 * every match; a plain path returns the one value it names.
 */
import { tm } from '../../i18n/messages';
import { ToolError } from '../../core/types';
import type { JsonNode } from '../lib/json';

type Segment = { kind: 'key'; key: string } | { kind: 'index'; index: number } | { kind: 'all' } | { kind: 'slice'; start?: number; end?: number } | { kind: 'deep'; key: string | null };

export function parsePath(path: string): Segment[] {
  const p = path.trim().replace(/^\$/, '');
  const segments: Segment[] = [];
  let i = 0;
  const fail = (msg: string): never => {
    throw new ToolError(tm('tools.code.jsonquery.pathCharacter', 'Path: {{problem}} at character {{position}}.', { problem: msg, position: i + 1 + (path.length - path.trimStart().length) + (path.trim().startsWith('$') ? 1 : 0) }));
  };
  const ident = /[^.[\]\s]+/y;
  while (i < p.length) {
    if (p.startsWith('..', i)) {
      i += 2;
      if (p[i] === '*') {
        i++;
        segments.push({ kind: 'deep', key: null });
        continue;
      }
      ident.lastIndex = i;
      const m = ident.exec(p);
      if (!m) fail(tm('tools.code.jsonquery.keyAfterDots', 'expected a key after ".."'));
      segments.push({ kind: 'deep', key: m![0] });
      i += m![0].length;
    } else if (p[i] === '.') {
      i++;
      if (p[i] === '*') {
        i++;
        segments.push({ kind: 'all' });
        continue;
      }
      ident.lastIndex = i;
      const m = ident.exec(p);
      if (!m) fail(tm('tools.code.jsonquery.keyAfterDot', 'expected a key after "."'));
      segments.push({ kind: 'key', key: m![0] });
      i += m![0].length;
    } else if (p[i] === '[') {
      const close = p.indexOf(']', i);
      if (close < 0) fail(tm('tools.code.jsonquery.notClosed', '"[" is never closed'));
      const inner = p.slice(i + 1, close).trim();
      if (inner === '*') segments.push({ kind: 'all' });
      else if (/^-?\d+$/.test(inner)) segments.push({ kind: 'index', index: Number(inner) });
      else if (/^(-?\d+)?:(-?\d+)?$/.test(inner)) {
        const [a, b] = inner.split(':');
        segments.push({ kind: 'slice', ...(a ? { start: Number(a) } : {}), ...(b ? { end: Number(b) } : {}) });
      } else if (/^(["']).*\1$/s.test(inner)) segments.push({ kind: 'key', key: inner.slice(1, -1).replace(/\\(.)/g, '$1') });
      else fail(tm('tools.code.jsonquery.badBracket', '"[{{inner}}]" is not an index, a slice, * or a quoted key', { inner }));
      i = close + 1;
    } else if (i === 0 && p[0] === '*') {
      i++;
      segments.push({ kind: 'all' });
    } else if (i === 0) {
      ident.lastIndex = 0;
      const m = ident.exec(p);
      if (!m) fail(tm('tools.code.jsonquery.unexpected', 'unexpected character'));
      segments.push({ kind: 'key', key: m![0] });
      i += m![0].length;
    } else fail(tm('tools.code.jsonquery.unexpectedChar', 'unexpected "{{character}}"', { character: p[i] }));
  }
  return segments;
}

const children = (n: JsonNode): JsonNode[] => (n.t === 'array' ? n.items : n.t === 'object' ? n.entries.map(([, v]) => v) : []);

function step(nodes: JsonNode[], s: Segment): JsonNode[] {
  const out: JsonNode[] = [];
  for (const n of nodes) {
    switch (s.kind) {
      case 'key':
        if (n.t === 'object') for (const [k, v] of n.entries) if (k === s.key) out.push(v);
        break;
      case 'index':
        if (n.t === 'array') {
          const v = n.items[s.index < 0 ? n.items.length + s.index : s.index];
          if (v) out.push(v);
        }
        break;
      case 'all':
        out.push(...children(n));
        break;
      case 'slice':
        if (n.t === 'array') {
          const len = n.items.length;
          const norm = (x: number | undefined, d: number) => (x === undefined ? d : x < 0 ? Math.max(0, len + x) : Math.min(len, x));
          out.push(...n.items.slice(norm(s.start, 0), norm(s.end, len)));
        }
        break;
      case 'deep': {
        const visit = (x: JsonNode) => {
          if (s.key === null) out.push(...children(x));
          else if (x.t === 'object') for (const [k, v] of x.entries) if (k === s.key) out.push(v);
          for (const c of children(x)) visit(c);
        };
        visit(n);
        break;
      }
    }
  }
  return out;
}

export function queryJson(root: JsonNode, path: string): JsonNode {
  const segments = parsePath(path);
  const many = segments.some((s) => s.kind === 'all' || s.kind === 'slice' || s.kind === 'deep');
  let nodes = [root];
  for (const [i, s] of segments.entries()) {
    nodes = step(nodes, s);
    if (!many && nodes.length === 0) {
      const where = segments.slice(0, i + 1).map((x) => (x.kind === 'key' ? `.${x.key}` : x.kind === 'index' ? `[${x.index}]` : '')).join('');
      throw new ToolError(tm('tools.code.jsonquery.nothingKeyIndex', 'Nothing at {{path}}: that key or index does not exist.', { path: where.replace(/^\./, '') }));
    }
  }
  return many ? { t: 'array', items: nodes } : nodes[0]!;
}
