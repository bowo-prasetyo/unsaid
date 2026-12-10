// A CSS formatter that changes only whitespace that has no meaning, plus the optional ";" at the
// end of a block. CSS is read into tokens the way CSS Syntax Level 3 reads it, then into rules,
// at-rules and declarations. Whether a space between two tokens means something is decided from
// the tokens around it, never from the whitespace itself, so the formatted CSS can be read again
// and compared with the original token for token: if anything other than meaningless whitespace
// differs, nothing is returned.
import { tm } from '../../i18n/messages';
import { ToolError } from '../../core/types';
import { lineColumn } from '../lib/json';

export interface CssFormatOptions {
  /** Spaces, '\t', or '' to minify. */
  indent: string;
  removeComments: boolean;
  /** In pretty mode, put each selector of a list on its own line. */
  selectorsPerLine: boolean;
}

// ---------------------------------------------------------------------------
// Tokens (CSS Syntax Level 3, §4)
// ---------------------------------------------------------------------------

type Kind = 'ws' | 'comment' | 'string' | 'url' | 'ident' | 'function' | 'at' | 'hash' | 'number' | 'percentage' | 'dimension' | 'delim' | 'cdo' | 'cdc';

interface Token {
  kind: Kind;
  text: string;
  at: number;
}

class CssSyntaxError extends Error {
  constructor(
    readonly problem: string,
    readonly at: number,
  ) {
    super(problem);
  }
}

const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';
const isHex = (c: string | undefined) => c !== undefined && /^[0-9a-fA-F]$/.test(c);
const isNameStart = (c: string | undefined) => c !== undefined && (/^[a-zA-Z_]$/.test(c) || c.charCodeAt(0) >= 0x80);
const isName = (c: string | undefined) => c !== undefined && (isNameStart(c) || isDigit(c) || c === '-');
const isWs = (c: string | undefined) => c === ' ' || c === '\t' || c === '\n';
const validEscape = (a: string | undefined, b: string | undefined) => a === '\\' && b !== undefined && b !== '\n';
const startsIdent = (a: string | undefined, b: string | undefined, c: string | undefined) =>
  a === '-' ? isNameStart(b) || b === '-' || validEscape(b, c) : isNameStart(a) || validEscape(a, b);
const startsNumber = (a: string | undefined, b: string | undefined, c: string | undefined) =>
  a === '+' || a === '-' ? isDigit(b) || (b === '.' && isDigit(c)) : a === '.' ? isDigit(b) : isDigit(a);

export function tokenize(s: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const escape = () => {
    // At a backslash that starts a valid escape: skip it and what it stands for.
    i++;
    if (isHex(s[i])) {
      let n = 0;
      while (n < 6 && isHex(s[i])) (i++, n++);
      if (isWs(s[i])) i++;
    } else i += s.codePointAt(i)! > 0xffff ? 2 : 1;
  };
  const name = () => {
    for (;;) {
      if (isName(s[i])) i++;
      else if (validEscape(s[i], s[i + 1])) escape();
      else return;
    }
  };
  const number = () => {
    if (s[i] === '+' || s[i] === '-') i++;
    while (isDigit(s[i])) i++;
    if (s[i] === '.' && isDigit(s[i + 1])) {
      i++;
      while (isDigit(s[i])) i++;
    }
    if ((s[i] === 'e' || s[i] === 'E') && (isDigit(s[i + 1]) || ((s[i + 1] === '+' || s[i + 1] === '-') && isDigit(s[i + 2])))) {
      i += 2;
      while (isDigit(s[i])) i++;
    }
  };
  while (i < s.length) {
    const start = i;
    const c = s[i];
    let kind: Kind;
    if (c === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      if (end < 0) throw new CssSyntaxError(tm('tools.code.css.unclosedComment', 'a comment is never closed with */'), start);
      i = end + 2;
      kind = 'comment';
    } else if (isWs(c)) {
      while (isWs(s[i])) i++;
      kind = 'ws';
    } else if (c === '"' || c === "'") {
      i++;
      for (;;) {
        const d = s[i];
        if (d === undefined) throw new CssSyntaxError(tm('tools.code.css.unclosedString', 'a string is never closed'), start);
        if (d === '\n') throw new CssSyntaxError(tm('tools.code.css.newlineInString', 'a string runs over the end of a line (write \\ before the line break to continue it)'), start);
        if (d === c) {
          i++;
          break;
        }
        if (d === '\\') i += s[i + 1] === undefined ? 1 : s.codePointAt(i + 1)! > 0xffff ? 3 : 2;
        else i++;
      }
      kind = 'string';
    } else if (isDigit(c) || (c === '.' && isDigit(s[i + 1])) || ((c === '+' || c === '-') && startsNumber(c, s[i + 1], s[i + 2]))) {
      number();
      if (startsIdent(s[i], s[i + 1], s[i + 2])) {
        name();
        kind = 'dimension';
      } else if (s[i] === '%') {
        i++;
        kind = 'percentage';
      } else kind = 'number';
    } else if (c === '-' && s.startsWith('-->', i)) {
      i += 3;
      kind = 'cdc';
    } else if (startsIdent(c, s[i + 1], s[i + 2])) {
      name();
      const word = s.slice(start, i);
      if (s[i] === '(' && /^url$/i.test(word)) {
        let j = i + 1;
        while (isWs(s[j])) j++;
        if (s[j] === '"' || s[j] === "'") {
          i++;
          kind = 'function';
        } else {
          // An unquoted url( ) is one token, closed by the first ")".
          i = j;
          for (;;) {
            const d = s[i];
            if (d === undefined) throw new CssSyntaxError(tm('tools.code.css.unclosedUrl', 'url( is never closed with )'), start);
            if (d === ')') {
              i++;
              break;
            }
            if (isWs(d)) {
              while (isWs(s[i])) i++;
              if (s[i] === ')' || s[i] === undefined) continue;
              throw new CssSyntaxError(tm('tools.code.css.badUrl', 'an unquoted url( ) can’t have a space, a quote or a ( inside it (put the address in quotes)'), start);
            }
            if (d === '"' || d === "'" || d === '(') throw new CssSyntaxError(tm('tools.code.css.badUrl', 'an unquoted url( ) can’t have a space, a quote or a ( inside it (put the address in quotes)'), start);
            if (d === '\\') {
              if (!validEscape(d, s[i + 1])) throw new CssSyntaxError(tm('tools.code.css.badUrl', 'an unquoted url( ) can’t have a space, a quote or a ( inside it (put the address in quotes)'), start);
              escape();
            } else i++;
          }
          kind = 'url';
        }
      } else if (s[i] === '(') {
        i++;
        kind = 'function';
      } else kind = 'ident';
    } else if (c === '#' && (isName(s[i + 1]) || validEscape(s[i + 1], s[i + 2]))) {
      i++;
      name();
      kind = 'hash';
    } else if (c === '@' && startsIdent(s[i + 1], s[i + 2], s[i + 3])) {
      i++;
      name();
      kind = 'at';
    } else if (c === '<' && s.startsWith('<!--', i)) {
      i += 4;
      kind = 'cdo';
    } else {
      i += s.codePointAt(i)! > 0xffff ? 2 : 1;
      kind = 'delim';
    }
    out.push({ kind, text: s.slice(start, i), at: start });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Structure: rules, at-rules, declarations
// ---------------------------------------------------------------------------

/** How the spaces in a run of tokens are read. */
type Context = 'selector' | 'at' | 'decl' | 'custom' | 'raw';

type Item =
  | { kind: 'comment'; text: string; trailing: boolean; blankBefore: boolean }
  | { kind: 'statement'; ctx: Context; toks: Token[]; blankBefore: boolean }
  | { kind: 'block'; ctx: Context; toks: Token[]; items: Item[]; blankBefore: boolean };

const isDelim = (t: Token | undefined, c: string) => t !== undefined && t.kind === 'delim' && t.text === c;
const opens = (t: Token) => t.kind === 'function' || isDelim(t, '(') || isDelim(t, '[') || isDelim(t, '{');
const closerOf = (t: Token) => (t.kind === 'function' || t.text === '(' ? ')' : t.text === '[' ? ']' : '}');

function trim(toks: Token[]): Token[] {
  let a = 0;
  let b = toks.length;
  while (a < b && toks[a]!.kind === 'ws') a++;
  while (b > a && toks[b - 1]!.kind === 'ws') b--;
  return toks.slice(a, b);
}

function parse(text: string): Item[] {
  const toks = tokenize(text);
  let i = 0;
  const neverClosed = (t: Token) => new CssSyntaxError(tm('tools.code.css.neverClosed', '“{{open}}” is never closed', { open: t.text }), t.at);
  const unexpected = (t: Token) => new CssSyntaxError(tm('tools.code.css.unexpected', 'unexpected “{{close}}”', { close: t.text }), t.at);

  /** Moves i to the first of the stop characters outside brackets (or the end); brackets must match. */
  const scan = (stops: string, bracesNest: boolean) => {
    const stack: Token[] = [];
    for (; i < toks.length; i++) {
      const t = toks[i]!;
      if (stack.length === 0 && t.kind === 'delim' && stops.includes(t.text) && !(bracesNest && t.text === '{')) return;
      if (opens(t)) stack.push(t);
      else if (isDelim(t, ')') || isDelim(t, ']') || isDelim(t, '}')) {
        const top = stack.pop();
        if (!top) throw unexpected(t);
        if (closerOf(top) !== t.text) throw t.text === '}' ? neverClosed(top) : unexpected(t);
      }
    }
    if (stack.length) throw neverClosed(stack[stack.length - 1]!);
  };

  const significant = (from: number) => {
    // The next token that is not whitespace or a comment.
    let j = from;
    while (j < toks.length && (toks[j]!.kind === 'ws' || toks[j]!.kind === 'comment')) j++;
    return toks[j]!;
  };

  const block = (open: Token | null): Item[] => {
    const items: Item[] = [];
    let gap = '';
    for (;;) {
      if (i < toks.length && toks[i]!.kind === 'ws') gap += toks[i++]!.text;
      if (i >= toks.length) {
        if (open) throw neverClosed(open);
        return items;
      }
      const t = toks[i]!;
      const blankBefore = (gap.match(/\n/g)?.length ?? 0) >= 2;
      const newlineBefore = gap.includes('\n');
      gap = '';
      if (isDelim(t, '}')) {
        if (!open) throw unexpected(t);
        i++;
        return items;
      }
      if (isDelim(t, ';') || t.kind === 'cdo' || t.kind === 'cdc') {
        // An empty statement, or the <!-- --> HTML once allowed around a style sheet: kept only as written.
        if (t.kind !== 'delim') items.push({ kind: 'comment', text: t.text, trailing: !newlineBefore && items[items.length - 1]?.kind === 'statement', blankBefore });
        i++;
        continue;
      }
      if (t.kind === 'comment') {
        items.push({ kind: 'comment', text: t.text, trailing: !newlineBefore && items[items.length - 1]?.kind === 'statement', blankBefore });
        i++;
        continue;
      }
      const start = i;
      const custom = t.kind === 'ident' && t.text.startsWith('--') && isDelim(significant(i + 1), ':') && open !== null;
      scan(t.kind === 'at' ? ';{}' : custom ? ';}' : '{;}', custom);
      const end = toks[i]!;
      const body = trim(toks.slice(start, i));
      if (end && isDelim(end, '{')) {
        i++;
        const ctx: Context = t.kind === 'at' ? 'at' : 'selector';
        items.push({ kind: 'block', ctx, toks: body, items: block(end), blankBefore });
        continue;
      }
      if (end && isDelim(end, ';')) i++;
      let ctx: Context = 'raw';
      if (t.kind === 'at') ctx = 'at';
      else if (open && t.kind === 'ident' && isDelim(significant(start + 1), ':')) ctx = custom ? 'custom' : 'decl';
      items.push({ kind: 'statement', ctx, toks: body, blankBefore });
    }
  };

  return block(null);
}

// ---------------------------------------------------------------------------
// Which spaces mean something
// ---------------------------------------------------------------------------

interface Run {
  toks: Token[];
  /** ws[k]: the whitespace written before toks[k]! ('' for none); ws[0] is always ''. */
  ws: string[];
}

/** Drops whitespace (and comments, if asked), remembering where whitespace was. */
function run(toks: Token[], dropComments: boolean, keepNeeded: boolean): Run {
  const out: Run = { toks: [], ws: [] };
  let pending = '';
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k]!;
    if (t.kind === 'ws') {
      pending += t.text;
      continue;
    }
    if (t.kind === 'comment' && dropComments) {
      // A comment with no space on either side may be all that keeps two tokens apart (a/**/b).
      const prev = out.toks[out.toks.length - 1]!;
      const next = toks.slice(k + 1).find((n) => n.kind !== 'comment');
      const touching = pending === '' && next !== undefined && next.kind !== 'ws';
      if (!(keepNeeded && touching && prev && mergeWould(prev, next))) continue;
    }
    out.toks.push(t);
    out.ws.push(out.toks.length === 1 ? '' : pending);
    pending = '';
  }
  return out;
}

/** Whether writing a right after b, with nothing between, would read as different tokens. */
function mergeWould(a: Token, b: Token): boolean {
  try {
    const again = tokenize(a.text + b.text);
    return !(again.length === 2 && again[0]!.text === a.text && again[1]!.text === b.text);
  } catch {
    return true;
  }
}

/** For each gap (k = 1…), whether a space there could change what the CSS means. */
/** Where each token sits: its bracket depth, the innermost bracket it is in, and a declaration's ":". */
function layout(r: Run, ctx: Context): { depthAt: number[]; inside: (Token | undefined)[]; colon: number } {
  const stack: Token[] = [];
  let colon = -1;
  const depthAt: number[] = [];
  const inside: (Token | undefined)[] = [];
  r.toks.forEach((t, k) => {
    if (isDelim(t, ')') || isDelim(t, ']') || isDelim(t, '}')) stack.pop();
    depthAt[k] = stack.length;
    inside[k] = stack[stack.length - 1];
    if (colon < 0 && stack.length === 0 && isDelim(t, ':') && (ctx === 'decl' || ctx === 'custom')) colon = k;
    if (opens(t)) stack.push(t);
  });
  return { depthAt, inside, colon };
}

const COMBINATORS = ['>', '+', '~'];
const closes = (t: Token) => isDelim(t, ')') || isDelim(t, ']') || isDelim(t, '}');
const isImportant = (t: Token | undefined) => t !== undefined && t.kind === 'ident' && /^important$/i.test(t.text);
/** Stands for a line break followed by the current indentation. */
const BREAK = '\n';

/**
 * For each gap between tokens (k = 1…): null where a space could change what the CSS means, or
 * else the spacing pretty-printing uses there. Decided from the tokens alone.
 */
function gaps(r: Run, ctx: Context, selectorsPerLine: boolean): (string | null)[] {
  const { depthAt, inside, colon } = layout(r, ctx);
  const out: (string | null)[] = [null];
  for (let k = 1; k < r.toks.length; k++) {
    const a = r.toks[k - 1]!;
    const b = r.toks[k]!;
    let gap: string | null = null;
    if (ctx === 'custom') {
      // A custom property keeps its value as written, apart from the spaces around the ":".
      if (k === colon) gap = '';
      else if (k === colon + 1) gap = ' ';
    } else if (ctx !== 'raw') {
      const parenColon = (t: Token, at: number) => ctx === 'at' && isDelim(t, ':') && inside[at] !== undefined && isDelim(inside[at], '(');
      if (isDelim(b, ',')) gap = '';
      else if (isDelim(a, ',')) gap = ctx === 'selector' && depthAt[k] === 0 && selectorsPerLine ? BREAK : ' ';
      else if (opens(a) && !isDelim(a, '{')) gap = '';
      else if (closes(b) && !isDelim(b, '}')) gap = '';
      else if ((ctx === 'decl' && k === colon) || parenColon(b, k)) gap = '';
      else if ((ctx === 'decl' && k === colon + 1) || parenColon(a, k - 1)) gap = ' ';
      else if (ctx === 'selector' && ((depthAt[k - 1] === 0 && COMBINATORS.some((c) => isDelim(a, c))) || (depthAt[k] === 0 && COMBINATORS.some((c) => isDelim(b, c))))) gap = ' ';
      else if (ctx === 'at' && k === 1 && a.kind === 'at') gap = ' ';
      else if (ctx === 'decl' && isDelim(b, '!') && isImportant(r.toks[k + 1])) gap = ' ';
      else if (ctx === 'decl' && isDelim(a, '!') && isImportant(b)) gap = '';
    }
    out.push(gap);
  }
  return out;
}

function inline(toks: Token[], ctx: Context, o: CssFormatOptions, pad: string): string {
  const r = run(toks, o.removeComments, true);
  const spacing = gaps(r, ctx, o.selectorsPerLine);
  const { colon } = layout(r, ctx);
  const pretty = o.indent !== '';
  let out = '';
  r.toks.forEach((t, k) => {
    if (k > 0) {
      const a = r.toks[k - 1]!;
      const free = spacing[k];
      const ws = r.ws[k]!;
      let gap: string;
      if (free === null || free === undefined) {
        // A line break inside a value is kept (grid-template-areas is often written one row a line).
        gap = ws === '' ? '' : pretty && ws.includes('\n') && colon >= 0 && k > colon ? '\n' + pad + o.indent : ' ';
      } else gap = !pretty ? '' : free === BREAK ? '\n' + pad : free;
      if (gap === '' && mergeWould(a, t)) gap = ' ';
      out += gap;
    }
    out += t.text;
  });
  return out;
}

function write(items: Item[], o: CssFormatOptions, level: number, inStyleRule: boolean): string {
  const kept = o.removeComments ? items.filter((it) => it.kind !== 'comment') : items;
  if (o.indent === '') {
    return kept
      .map((it, n) => {
        if (it.kind === 'comment') return it.text;
        const head = inline(it.toks, it.ctx, o, '');
        if (it.kind === 'block') return head + '{' + write(it.items, o, level + 1, it.ctx === 'selector' || inStyleRule) + '}';
        // The last declaration of a block needs no ";" (a statement at the top level keeps it). Before a comment it stays, or the comment would join the declaration.
        const last = n === kept.length - 1;
        return head + (last && level > 0 ? '' : ';');
      })
      .join('');
  }
  const pad = o.indent.repeat(level);
  let out = '';
  kept.forEach((it, n) => {
    if (n > 0) {
      let m = n - 1;
      while (m > 0 && kept[m]!.kind === 'comment' && (kept[m]! as { trailing: boolean }).trailing) m--;
      const prev = kept[m]!;
      if (it.kind === 'comment' && it.trailing) out += ' ';
      else {
        // At the top level and in @media and the like, rules get a blank line between them; a comment just before a rule stays with it.
        const spaced = !inStyleRule && (prev.kind === 'block' || (it.kind === 'block' && prev.kind === 'statement'));
        out += it.blankBefore || spaced ? '\n\n' : '\n';
      }
    }
    if (it.kind === 'comment' && it.trailing && n > 0) {
      out += it.text;
      return;
    }
    out += pad;
    if (it.kind === 'comment') out += it.text;
    else if (it.kind === 'statement') out += inline(it.toks, it.ctx, o, pad) + ';';
    else {
      out += inline(it.toks, it.ctx, o, pad);
      const inner = write(it.items, o, level + 1, it.ctx === 'selector' || inStyleRule);
      out += inner === '' ? ' {}' : ' {\n' + inner + '\n' + pad + '}';
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// The check, and the tool
// ---------------------------------------------------------------------------

/** What must stay the same: every token, and every space that means something. */
function shape(items: Item[], dropComments: boolean, out: string[] = []): string[] {
  for (const it of items) {
    if (it.kind === 'comment') {
      if (!dropComments) out.push(it.text);
      continue;
    }
    const r = run(it.toks, dropComments, false);
    const sig = gaps(r, it.ctx, false).map((g) => g === null);
    out.push(it.kind + ':' + it.ctx);
    r.toks.forEach((t, k) => {
      if (k > 0 && sig[k] && r.ws[k] !== '') out.push(' ');
      out.push(t.text);
    });
    if (it.kind === 'block') {
      out.push('{');
      shape(it.items, dropComments, out);
      out.push('}');
    } else out.push(';');
  }
  return out;
}

function firstDifference(a: string[], b: string[]): number {
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  return k === a.length && k === b.length ? -1 : k;
}

/** Whether formatted CSS has the same tokens, and the same meaningful spaces, as the original. */
export function sameCss(original: Item[] | string, formatted: string, dropComments: boolean): boolean {
  let again: Item[];
  try {
    again = parse(formatted);
  } catch {
    return false;
  }
  const before = typeof original === 'string' ? parse(original) : original;
  return firstDifference(shape(before, dropComments), shape(again, dropComments)) < 0;
}

export function formatCss(input: string, options: CssFormatOptions): string {
  // CSS reads every line break, \r\n, \r or \f, as \n (CSS Syntax §3.3); a byte order mark is not part of it.
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?|\f/g, '\n');
  if (text.trim() === '') throw new ToolError(tm('tools.code.css.enterSomeCss', 'Enter some CSS.'));
  let items: Item[];
  try {
    items = parse(text);
  } catch (e) {
    if (!(e instanceof CssSyntaxError)) throw e;
    const { line, column } = lineColumn(text, e.at);
    throw new ToolError(tm('tools.code.css.invalidCssLine', 'Invalid CSS: {{problem}} (line {{line}}, column {{column}}).', { problem: e.problem, line, column }));
  }
  const out = write(items, options, 0, false);
  if (!sameCss(items, out, options.removeComments)) {
    throw new ToolError(tm('tools.code.css.wouldChange', 'Formatting would have changed more than whitespace, so nothing was changed. Please report the CSS that caused this.'));
  }
  return out;
}
