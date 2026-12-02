/**
 * Myers' O(ND) difference algorithm ("An O(ND) Difference Algorithm and Its
 * Variations", 1986) over lines, words or characters. The common prefix and
 * suffix are trimmed first, which is where most real edits leave the texts
 * alike. When the texts differ in more than MAX_EDITS places the middle is
 * reported as one replacement, so memory stays bounded.
 */
import type { Diff, DiffOp } from '../../core/types';

export const MAX_EDITS = 3000;

export type Granularity = Diff['granularity'];

export function tokenize(text: string, granularity: Granularity): string[] {
  if (text === '') return [];
  switch (granularity) {
    case 'line':
      return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    case 'word':
      return text.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];
    case 'char':
      return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment);
  }
}

export interface DiffOptions {
  granularity: Granularity;
  ignoreCase?: boolean;
  ignoreWhitespace?: boolean;
}

export function diffTexts(before: string, after: string, options: DiffOptions): Diff & { truncated: boolean } {
  const a = tokenize(before, options.granularity);
  const b = tokenize(after, options.granularity);
  const key = (t: string) => {
    let k = options.ignoreWhitespace ? t.trim().replace(/\s+/g, ' ') : t;
    if (options.ignoreCase) k = k.toLowerCase();
    return k;
  };
  const ka = a.map(key);
  const kb = b.map(key);

  let start = 0;
  while (start < a.length && start < b.length && ka[start] === kb[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && ka[endA - 1] === kb[endB - 1]) endA--, endB--;

  const ops: DiffOp[] = [];
  const push = (op: DiffOp['op'], text: string) => {
    if (text === '') return;
    const last = ops[ops.length - 1];
    if (last && last.op === op) last.text += text;
    else ops.push({ op, text });
  };

  // Equal runs show the new text, which is what the user has now.
  for (let i = 0; i < start; i++) push('equal', b[i]!);
  const middle = myers(ka.slice(start, endA), kb.slice(start, endB));
  let truncated = false;
  if (middle === null) {
    truncated = true;
    push('delete', a.slice(start, endA).join(''));
    push('insert', b.slice(start, endB).join(''));
  } else {
    let i = start;
    let j = start;
    for (const step of middle) {
      if (step === 'equal') push('equal', b[j++]!), i++;
      else if (step === 'delete') push('delete', a[i++]!);
      else push('insert', b[j++]!);
    }
  }
  for (let j = endB; j < b.length; j++) push('equal', b[j]!);
  // Within a change, show what was removed before what was added.
  return { granularity: options.granularity, ops: orderChanges(ops), truncated };
}

function orderChanges(ops: DiffOp[]): DiffOp[] {
  const out: DiffOp[] = [];
  let del = '';
  let ins = '';
  const flush = () => {
    if (del) out.push({ op: 'delete', text: del });
    if (ins) out.push({ op: 'insert', text: ins });
    del = ins = '';
  };
  for (const op of ops) {
    if (op.op === 'delete') del += op.text;
    else if (op.op === 'insert') ins += op.text;
    else {
      flush();
      out.push({ ...op });
    }
  }
  flush();
  return out;
}

type Step = 'equal' | 'delete' | 'insert';

/** The shortest edit script from a to b, or null when it needs more than MAX_EDITS edits. */
function myers(a: string[], b: string[]): Step[] | null {
  const n = a.length;
  const m = b.length;
  if (n === 0) return Array<Step>(m).fill('insert');
  if (m === 0) return Array<Step>(n).fill('delete');
  const max = Math.min(n + m, MAX_EDITS);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) x++, y++;
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, d, n, m, a, b);
    }
  }
  return null;
}

function backtrack(trace: Int32Array[], dEnd: number, n: number, m: number, a: string[], b: string[]): Step[] {
  const steps: Step[] = [];
  let x = n;
  let y = m;
  for (let d = dEnd; d > 0; d--) {
    const v = trace[d]!; // values of V before round d, indexed k + d + 1
    const at = (k: number) => v[k + d + 1]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) steps.push('equal'), x--, y--;
    steps.push(x === prevX ? 'insert' : 'delete');
    x = prevX;
    y = prevY;
  }
  while (x > 0 && y > 0 && a[x - 1] === b[y - 1]) steps.push('equal'), x--, y--;
  return steps.reverse();
}
