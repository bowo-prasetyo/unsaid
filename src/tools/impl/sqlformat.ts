// SQL formatting with sql-formatter, one dialect at a time, and a check that formatting changed
// only whitespace: the formatted SQL is read again into tokens (with the dialect's own quoting and
// comment rules) and must match the original token for token, or nothing is returned.
import { formatDialect, type DialectOptions } from 'sql-formatter';
import { tm } from '../../i18n/messages';
import { ToolError } from '../../core/types';
import { lineColumn } from '../lib/json';

/** Each dialect in its own chunk (src/tools/impl/sql/), loaded when first used. */
export const SQL_DIALECTS: Record<string, () => Promise<{ default: DialectOptions }>> = {
  sql: () => import('./sql/sql'),
  postgresql: () => import('./sql/postgresql'),
  mysql: () => import('./sql/mysql'),
  mariadb: () => import('./sql/mariadb'),
  sqlite: () => import('./sql/sqlite'),
  transactsql: () => import('./sql/transactsql'),
  plsql: () => import('./sql/plsql'),
  bigquery: () => import('./sql/bigquery'),
  snowflake: () => import('./sql/snowflake'),
  redshift: () => import('./sql/redshift'),
  duckdb: () => import('./sql/duckdb'),
  spark: () => import('./sql/spark'),
  trino: () => import('./sql/trino'),
};

export interface SqlFormatOptions {
  dialect: string;
  /** Spaces, or '\t'. */
  indent: string;
  keywordCase: 'preserve' | 'upper' | 'lower';
}

// ---------------------------------------------------------------------------
// Reading SQL into tokens, the way the dialect quotes and comments
// ---------------------------------------------------------------------------

type QuoteType = string | { quote: string; prefixes: string[]; requirePrefix?: boolean } | { regex: string };

const Q_STRING = (() => {
  const pairs: [string, string][] = [
    ['<', '>'],
    ['[', ']'],
    ['(', ')'],
    ['{', '}'],
  ];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const special = pairs.map(([l, r]) => `${esc(l)}(?:(?!${esc(r)}').)*?${esc(r)}`);
  return `[Qq]'(?:(?<qtag>[^\\s<[({])(?:(?!\\k<qtag>').)*?\\k<qtag>|${special.join('|')})'`;
})();

/** The quoting styles the dialects use, as in sql-formatter's own tokenizer. */
const QUOTES: Record<string, string> = {
  '``': '(?:`[^`]*`)+',
  '[]': String.raw`(?:\[[^\]]*\])(?:\][^\]]*\])*`,
  '""-qq': String.raw`(?:"[^"]*")+`,
  '""-bs': String.raw`(?:"[^"\\]*(?:\\.[^"\\]*)*")`,
  '""-qq-bs': String.raw`(?:"[^"\\]*(?:\\.[^"\\]*)*")+`,
  '""-raw': String.raw`(?:"[^"]*")`,
  "''-qq": String.raw`(?:'[^']*')+`,
  "''-bs": String.raw`(?:'[^'\\]*(?:\\.[^'\\]*)*')`,
  "''-qq-bs": String.raw`(?:'[^'\\]*(?:\\.[^'\\]*)*')+`,
  "''-raw": String.raw`(?:'[^']*')`,
  $$: String.raw`(?<dtag>\$\w*\$)[\s\S]*?\k<dtag>`,
  "'''..'''": String.raw`'''[^\\]*?(?:\\.[^\\]*?)*?'''`,
  '""".."""': String.raw`"""[^\\]*?(?:\\.[^\\]*?)*?"""`,
  '{}': String.raw`(?:\{[^}]*\})`,
  "q''": Q_STRING,
};

const anyCase = (prefix: string) =>
  prefix
    .split('')
    .map((c) => (/[a-z]/i.test(c) ? `[${c.toUpperCase()}${c.toLowerCase()}]` : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('');

function quotePattern(q: QuoteType): string | undefined {
  if (typeof q === 'string') return QUOTES[q];
  if ('regex' in q) return q.regex;
  const body = QUOTES[q.quote];
  return body && `(?:${q.prefixes.map(anyCase).join('|')}${q.requirePrefix ? '' : '|'})${body}`;
}

/** Named groups may appear once in a pattern: number the repeats. */
function uniqueGroups(patterns: string[]): string {
  let n = 0;
  return patterns
    .map((p) => {
      const i = n++;
      return p.replace(/\(\?<(\w+)>/g, `(?<$1${i}>`).replace(/\\k<(\w+)>/g, `\\k<$1${i}>`);
    })
    .join('|');
}

/** Operators of two or more characters, which must not be split apart or joined. */
const COMMON_OPERATORS = ['<>', '<=', '>=', '!=', '==', '||', '::', ':=', '=>', '->', '->>', '<<', '>>', '**', '&&', '<=>', '!~', '~*', '!~*', '@>', '<@', '#>', '#>>', '..'];

interface SqlToken {
  text: string;
  kind: 'word' | 'quoted' | 'comment' | 'other';
  /** Offset in the text it was read from. */
  at: number;
  /** Whether whitespace or a comment came just before it. */
  spaced: boolean;
}

interface Reader {
  quoted: RegExp;
  lineComment: RegExp;
  nested: boolean;
  operators: Set<string>;
}

export function readerFor(dialect: DialectOptions): Reader {
  const t = dialect.tokenizerOptions as unknown as {
    stringTypes: QuoteType[];
    identTypes: QuoteType[];
    variableTypes?: QuoteType[];
    lineCommentTypes?: string[];
    nestedBlockComments?: boolean;
    operators?: string[];
  };
  const patterns = [...(t.variableTypes ?? []), ...t.stringTypes, ...t.identTypes].map(quotePattern).filter((p): p is string => !!p);
  const comments = (t.lineCommentTypes ?? ['--']).map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return {
    quoted: new RegExp(uniqueGroups(patterns), 'uy'),
    lineComment: new RegExp(`(?:${comments.join('|')}).*?(?=\\r\\n|\\r|\\n|$)`, 'uy'),
    nested: t.nestedBlockComments === true,
    operators: new Set([...COMMON_OPERATORS, ...(t.operators ?? [])].filter((o) => o.length > 1)),
  };
}

const WORD = /[\p{L}\p{N}_$]+/uy;
const SPACE = /\s+/uy;

export function sqlTokens(text: string, reader: Reader): SqlToken[] {
  const tokens: SqlToken[] = [];
  let pos = 0;
  let spaced = true;
  const take = (re: RegExp) => {
    re.lastIndex = pos;
    const m = re.exec(text);
    return m && m[0].length ? m[0] : undefined;
  };
  const push = (kind: SqlToken['kind'], s: string) => {
    tokens.push({ text: s, kind, at: pos, spaced });
    pos += s.length;
    spaced = kind === 'comment';
  };
  while (pos < text.length) {
    const space = take(SPACE);
    if (space) {
      pos += space.length;
      spaced = true;
      continue;
    }
    if (text.startsWith('/*', pos)) {
      let depth = 0;
      let end = pos;
      do {
        if (text.startsWith('/*', end)) {
          depth = reader.nested || depth === 0 ? depth + 1 : depth;
          end += 2;
        } else if (text.startsWith('*/', end)) {
          depth--;
          end += 2;
        } else end++;
      } while (depth > 0 && end < text.length);
      push('comment', text.slice(pos, end));
      continue;
    }
    const comment = take(reader.lineComment);
    if (comment) {
      push('comment', comment);
      continue;
    }
    const quoted = take(reader.quoted);
    if (quoted) {
      push('quoted', quoted);
      continue;
    }
    const word = take(WORD);
    if (word) {
      push('word', word);
      continue;
    }
    push('other', String.fromCodePoint(text.codePointAt(pos)!));
  }
  return tokens;
}

/** Where the formatted SQL first differs from the original other than in whitespace, or -1. */
export function firstDifference(original: string, formatted: string, reader: Reader, ignoreWordCase: boolean): number {
  const a = sqlTokens(original, reader);
  const b = sqlTokens(formatted, reader);
  const squash = (s: string) => s.replace(/\s+/g, ' ');
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) return x ? x.at : original.length;
    if (x.kind !== y.kind) return x.at;
    if (x.kind === 'comment' ? squash(x.text) !== squash(y.text) : x.kind === 'word' && ignoreWordCase ? x.text.toLowerCase() !== y.text.toLowerCase() : x.text !== y.text) return x.at;
    // Two words, or the characters of an operator such as >=, must stay apart or together as they were.
    const prev = a[i - 1];
    if (prev && x.spaced !== y.spaced) {
      if (prev.kind === 'word' && x.kind === 'word') return x.at;
      if (prev.kind === 'other' && x.kind === 'other' && [...reader.operators].some((o) => o.includes(prev.text + x.text))) return x.at;
    }
  }
  return -1;
}

// ---------------------------------------------------------------------------
// The tool
// ---------------------------------------------------------------------------

/** sql-formatter's message, shortened to what it could not read and where. */
function readError(e: unknown): ToolError {
  const message = e instanceof Error ? e.message : String(e);
  const at = /at line (\d+) column (\d+)/.exec(message);
  const near = /Unexpected "([^"]*)"/.exec(message)?.[1] ?? /at token: (\S+)/.exec(message)?.[1];
  if (!at) return new ToolError(tm('tools.code.sql.cannotFormat', 'Could not format this SQL: {{message}}', { message: message.split('\n')[0]! }));
  const ending = near === '«EOF»' || near === undefined;
  return new ToolError(
    ending
      ? tm('tools.code.sql.endsEarly', 'Could not format this SQL: it seems to end too early, at line {{line}}, column {{column}}. Check for a missing closing bracket or quote.', { line: at[1], column: at[2] })
      : tm('tools.code.sql.unexpected', 'Could not format this SQL: it does not expect {{near}} at line {{line}}, column {{column}}. Check the dialect, or for a missing quote.', {
          near: JSON.stringify(near.trim().slice(0, 30)),
          line: at[1],
          column: at[2],
        }),
  );
}

export async function formatSql(text: string, options: SqlFormatOptions): Promise<string> {
  if (text.trim() === '') return '';
  const load = SQL_DIALECTS[options.dialect] ?? SQL_DIALECTS.sql!;
  const dialect = (await load()).default;
  let formatted: string;
  try {
    formatted = formatDialect(text, {
      dialect,
      tabWidth: options.indent === '\t' ? 2 : options.indent.length,
      useTabs: options.indent === '\t',
      keywordCase: options.keywordCase,
      dataTypeCase: options.keywordCase,
      // Function names keep their case: some databases match user-defined ones exactly.
      functionCase: 'preserve',
      identifierCase: 'preserve',
      linesBetweenQueries: 1,
    });
  } catch (e) {
    throw readError(e);
  }
  const at = firstDifference(text, formatted, readerFor(dialect), options.keywordCase !== 'preserve');
  if (at >= 0) {
    const { line, column } = lineColumn(text, at);
    throw new ToolError(tm('tools.code.sql.changed', 'Formatting would have changed more than whitespace at line {{line}}, column {{column}}, so the SQL is left as it is. Try another dialect.', { line, column }));
  }
  return formatted.endsWith('\n') ? formatted : `${formatted}\n`;
}
