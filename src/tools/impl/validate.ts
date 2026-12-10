/**
 * The CSV and JSON validators (docs/SPEC.md §7.2, §7.3). Both report what
 * they found as labelled results: facts first, then each problem. Problems
 * are "fail" (the input breaks the format's rules) or "warn" (it is valid,
 * but some readers will read it differently). The tool's verdict reads the
 * tones, so the words above the result and the list always agree.
 */
import { tm, tmn } from '../../i18n/messages';
import { ToolError, type SummaryItem } from '../../core/types';
import { detectDelimiter } from '../lib/csv';
import { parseJson, type JsonNode } from '../lib/json';

const error = () => tm('tools.code.validate.error', 'Error');
const warning = () => tm('tools.code.validate.warning', 'Warning');
const warn = (label: string, value: string): SummaryItem => ({ label, value, note: warning(), tone: 'warn', prose: true });

/** Lines with problems listed one by one; past this, one line says how many more. */
const MAX_LINES = 50;
/** Examples listed in one grouped warning (duplicate keys, numbers…). */
const MAX_EXAMPLES = 10;

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export interface CsvCheckOptions {
  /** The delimiter, or null to detect it. */
  delimiter: string | null;
  header: boolean;
}

function delimiterName(d: string): string {
  switch (d) {
    case ',':
      return tm('tools.code.validate.comma', 'Comma ( , )');
    case ';':
      return tm('tools.code.validate.semicolon', 'Semicolon ( ; )');
    case '\t':
      return tm('tools.code.validate.tab', 'Tab');
    default:
      return tm('tools.code.validate.pipe', 'Pipe ( | )');
  }
}

/**
 * Checks CSV against RFC 4180 and the ways real files go wrong, reading it
 * strictly where the CSV viewer is lenient: every problem is reported with
 * its line, not only the first.
 */
export function checkCsv(input: string, options: CsvCheckOptions): SummaryItem[] {
  if (input.trim() === '') throw new ToolError(tm('tools.code.validate.enterSomeCsv', 'Enter some CSV.'));
  const bom = input.charCodeAt(0) === 0xfeff;
  const text = bom ? input.slice(1) : input;
  const delimiter = options.delimiter ?? detectDelimiter(text);

  /** Problems by line: [message, is it an error]. */
  const problems = new Map<number, [string, boolean][]>();
  const report = (line: number, message: string, isError = true) => {
    const list = problems.get(line) ?? [];
    list.push([message, isError]);
    problems.set(line, list);
  };

  const records: { line: number; fields: string[] }[] = [];
  const endings = { crlf: 0, lf: 0, cr: 0 };
  let spaced = 0;
  let firstSpaced = 0;
  let i = 0;
  let line = 1;
  let lineStart = 0;
  const column = (at: number) => at - lineStart + 1;
  /** Reads a line break at i, if there is one, and counts it; returns whether it did. */
  const lineBreak = (count: boolean) => {
    const c = text[i];
    if (c !== '\r' && c !== '\n') return false;
    const crlf = c === '\r' && text[i + 1] === '\n';
    if (count) {
      if (crlf) endings.crlf++;
      else if (c === '\n') endings.lf++;
      else endings.cr++;
    }
    i += crlf ? 2 : 1;
    line++;
    lineStart = i;
    return true;
  };

  read: while (i < text.length) {
    const recordLine = line;
    // A blank line: skipped by most readers, so it is a warning, not a row with one empty field.
    if (text[i] === '\r' || text[i] === '\n') {
      lineBreak(true);
      if (text.slice(i).trim() !== '') report(recordLine, tm('tools.code.validate.blankLine', 'A blank line, which most readers skip but some read as a row with one empty field.'), false);
      continue;
    }
    const fields: string[] = [];
    while (true) {
      let field = '';
      if (text[i] === '"') {
        const open = i;
        const openLine = line;
        const openColumn = column(i);
        i++;
        while (true) {
          if (i >= text.length) {
            report(openLine, tm('tools.code.validate.unclosed', 'A quoted field starts at column {{column}} and is never closed, so the rest of the text is read as part of it.', { column: openColumn }));
            fields.push(text.slice(open + 1));
            records.push({ line: recordLine, fields });
            break read;
          }
          if (text[i] === '"') {
            if (text[i + 1] === '"') {
              field += '"';
              i += 2;
              continue;
            }
            i++;
            break;
          }
          if (!lineBreak(false)) field += text[i++];
          else field += '\n';
        }
        // After the closing quote only a delimiter or a line break may follow.
        if (i < text.length && text[i] !== delimiter && text[i] !== '\r' && text[i] !== '\n') {
          report(line, tm('tools.code.validate.afterQuote', 'Text after a closing quote, at column {{column}}. A quote inside a quoted field is written twice ("").', { column: column(i) }));
          while (i < text.length && text[i] !== delimiter && text[i] !== '\r' && text[i] !== '\n') field += text[i++];
        }
      } else {
        const start = i;
        while (i < text.length && text[i] !== delimiter && text[i] !== '\r' && text[i] !== '\n') i++;
        field = text.slice(start, i);
        const quote = field.indexOf('"');
        if (quote >= 0) {
          if (field.trimStart().startsWith('"')) report(line, tm('tools.code.validate.spaceBeforeQuote', 'A space before the opening quote at column {{column}}, so the quotes are read as part of the value.', { column: column(start + quote) }));
          else report(line, tm('tools.code.validate.quoteInField', 'A quote at column {{column}} in a field that does not start with one. Quote the whole field and write the quote twice ("").', { column: column(start + quote) }));
        } else if (field !== field.trim()) {
          if (spaced++ === 0) firstSpaced = line;
        }
      }
      fields.push(field);
      if (text[i] === delimiter) {
        i++;
        continue;
      }
      break;
    }
    records.push({ line: recordLine, fields });
    lineBreak(true);
  }

  const expected = records[0]?.fields.length ?? 0;
  for (const record of records.slice(1)) {
    if (record.fields.length !== expected) {
      report(
        record.line,
        options.header
          ? tmn('tools.code.validate.fieldsHeader', '{{count}} field, where the header has {{expected}}.', '{{count}} fields, where the header has {{expected}}.', record.fields.length, { expected })
          : tmn('tools.code.validate.fieldsFirst', '{{count}} field, where the first row has {{expected}}.', '{{count}} fields, where the first row has {{expected}}.', record.fields.length, { expected }),
      );
    }
  }

  const items: SummaryItem[] = [];
  items.push({ label: tm('tools.code.validate.delimiter', 'Delimiter'), value: options.delimiter ? delimiterName(delimiter) : tm('tools.code.validate.detected', '{{name}}, detected', { name: delimiterName(delimiter) }) });
  const header = options.header ? records[0]?.fields : undefined;
  items.push({ label: tm('tools.code.validate.columns', 'Columns'), value: header ? `${expected}: ${header.join(', ')}` : String(expected) });
  items.push({ label: tm('tools.code.validate.rows', 'Data rows'), value: String(Math.max(0, records.length - (options.header ? 1 : 0))) });

  const kinds = Object.values(endings).filter((n) => n > 0).length;
  const endingsLabel = tm('tools.code.validate.lineEndings', 'Line endings');
  if (kinds > 1) {
    const counts = (['crlf', 'lf', 'cr'] as const).filter((k) => endings[k] > 0).map((k) => `${endings[k]} ${k.toUpperCase()}`);
    items.push(warn(endingsLabel, tm('tools.code.validate.mixedEndings', 'Mixed: {{counts}}. Most readers accept any of them, but a mix usually means lines were pasted together from different files.', { counts: counts.join(', ') })));
  }
  else if (endings.crlf) items.push({ label: endingsLabel, value: tm('tools.code.validate.crlf', 'CRLF (Windows, as RFC 4180 says)') });
  else if (endings.lf) items.push({ label: endingsLabel, value: tm('tools.code.validate.lf', 'LF (Unix and macOS)') });
  else if (endings.cr) items.push({ label: endingsLabel, value: tm('tools.code.validate.cr', 'CR (classic Mac OS)') });

  if (bom) items.push(warn(tm('tools.code.validate.bomLabel', 'Byte order mark'), tm('tools.code.validate.csvBom', 'The text starts with a byte order mark. Excel writes one; some tools read it as part of the first column’s name.')));

  if (header) {
    const notes: string[] = [];
    const seen = new Map<string, number[]>();
    header.forEach((name, n) => {
      if (name.trim() === '') notes.push(tm('tools.code.validate.emptyName', 'Column {{column}} has no name.', { column: n + 1 }));
      else seen.set(name, [...(seen.get(name) ?? []), n + 1]);
    });
    for (const [name, columns] of seen) if (columns.length > 1) notes.push(tm('tools.code.validate.duplicateName', '“{{name}}” names columns {{columns}}.', { name, columns: columns.join(', ') }));
    if (notes.length) items.push(warn(tm('tools.code.validate.headerLabel', 'Header'), notes.join(' ')));
  }

  if (spaced) {
    items.push(
      warn(
        tm('tools.code.validate.spacesLabel', 'Spaces around values'),
        tmn('tools.code.validate.spaces', '{{count}} value starts or ends with a space (line {{line}}). It is kept as part of the value; some tools trim it.', '{{count}} values start or end with a space (the first on line {{line}}). They are kept as part of the value; some tools trim them.', spaced, { line: firstSpaced }),
      ),
    );
  }

  const lines = [...problems.keys()].sort((a, b) => a - b);
  for (const n of lines.slice(0, MAX_LINES)) {
    const list = problems.get(n)!;
    const isError = list.some(([, e]) => e);
    items.push({ label: tm('tools.code.validate.line', 'Line {{line}}', { line: n }), value: list.map(([m]) => m).join(' '), note: isError ? error() : warning(), tone: isError ? 'fail' : 'warn', prose: true });
  }
  if (lines.length > MAX_LINES) {
    const rest = lines.slice(MAX_LINES);
    const isError = rest.some((n) => problems.get(n)!.some(([, e]) => e));
    items.push({ label: tm('tools.code.validate.moreLabel', 'More lines'), value: tmn('tools.code.validate.more', '{{count}} more line has problems.', '{{count}} more lines have problems.', rest.length), note: isError ? error() : warning(), tone: isError ? 'fail' : 'warn', prose: true });
  }
  return items;
}

// ---------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------

/** A JSONPath-style location: $.items[0].id, or $["a b"] for keys that are not plain names. */
const step = (path: string, key: string) => (/^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`);

/** A decimal number written as sign, digits without leading or trailing zeros, and the exponent of its last digit. */
function decimal(s: string): string {
  const m = /^(-?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) return s;
  const [, sign, whole = '', fraction = '', exp = '0'] = m;
  let digits = (whole + fraction).replace(/^0+/, '');
  if (digits === '') return '0';
  let e = Number(exp) - fraction.length;
  const trailing = digits.length - digits.replace(/0+$/, '').length;
  digits = digits.slice(0, digits.length - trailing);
  e += trailing;
  return `${sign}${digits}e${e}`;
}

/** The number JavaScript's JSON.parse reads from this literal, if it is not the number written. */
export function jsReads(raw: string): string | undefined {
  const n = Number(raw);
  if (!Number.isFinite(n)) return String(n);
  const js = String(n);
  if (n === 0) return decimal(raw) === '0' ? undefined : js;
  return decimal(js) === decimal(raw) ? undefined : js;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

const examples = (list: string[]) =>
  list.length > MAX_EXAMPLES ? `${list.slice(0, MAX_EXAMPLES).join('; ')}; ${tmn('tools.code.validate.andMore', 'and {{count}} more', 'and {{count}} more', list.length - MAX_EXAMPLES)}` : list.join('; ');

/**
 * Checks JSON (RFC 8259) and describes it. A syntax error is thrown, with
 * its line and column; valid JSON gets its facts and three warnings that
 * matter in practice: duplicate keys, numbers that JavaScript would change,
 * and strings that are not valid Unicode.
 */
export function checkJson(text: string): SummaryItem[] {
  const root = parseJson(text);
  const counts = { object: 0, array: 0, string: 0, number: 0, boolean: 0, null: 0 };
  let depth = 0;
  const duplicates: string[] = [];
  const numbers: string[] = [];
  const unicode: string[] = [];
  const walk = (node: JsonNode, path: string, level: number) => {
    counts[node.t]++;
    depth = Math.max(depth, level);
    switch (node.t) {
      case 'object': {
        const seen = new Map<string, number>();
        for (const [key, value] of node.entries) {
          seen.set(key, (seen.get(key) ?? 0) + 1);
          const at = step(path, key);
          if (LONE_SURROGATE.test(key)) unicode.push(tm('tools.code.validate.keyAt', 'a key in {{path}}', { path }));
          walk(value, at, level + 1);
        }
        for (const [key, n] of seen) if (n > 1) duplicates.push(tm('tools.code.validate.duplicateKey', '“{{key}}” {{count}} times in {{path}}', { key, count: n, path }));
        break;
      }
      case 'array':
        node.items.forEach((item, n) => walk(item, `${path}[${n}]`, level + 1));
        break;
      case 'number': {
        const js = jsReads(node.raw);
        if (js !== undefined) numbers.push(tm('tools.code.validate.numberAt', '{{raw}} at {{path}} is read as {{js}}', { raw: node.raw, path, js }));
        break;
      }
      case 'string':
        if (LONE_SURROGATE.test(node.v)) unicode.push(path);
        break;
    }
  };
  walk(root, '$', 0);

  const items: SummaryItem[] = [];
  const top = () => {
    switch (root.t) {
      case 'object':
        return tmn('tools.code.validate.topObject', 'An object with {{count}} key', 'An object with {{count}} keys', root.entries.length);
      case 'array':
        return tmn('tools.code.validate.topArray', 'A list of {{count}} item', 'A list of {{count}} items', root.items.length);
      case 'string':
        return tm('tools.code.validate.topString', 'A string');
      case 'number':
        return tm('tools.code.validate.topNumber', 'A number');
      case 'boolean':
        return tm('tools.code.validate.topBoolean', 'true or false');
      case 'null':
        return 'null';
    }
  };
  items.push({ label: tm('tools.code.validate.topLevel', 'Top level'), value: top() });
  items.push({ label: tm('tools.code.validate.depth', 'Nesting depth'), value: String(depth) });
  items.push({ label: tm('tools.code.validate.objects', 'Objects'), value: String(counts.object) });
  items.push({ label: tm('tools.code.validate.lists', 'Lists'), value: String(counts.array) });
  items.push({ label: tm('tools.code.validate.strings', 'Strings'), value: String(counts.string) });
  items.push({ label: tm('tools.code.validate.numbers', 'Numbers'), value: String(counts.number) });
  items.push({ label: tm('tools.code.validate.booleans', 'True or false'), value: String(counts.boolean) });
  items.push({ label: 'null', value: String(counts.null) });
  items.push({ label: tm('tools.code.validate.bytes', 'Size in UTF-8 (bytes)'), value: String(new TextEncoder().encode(text).length) });

  if (text.charCodeAt(0) === 0xfeff) items.push(warn(tm('tools.code.validate.bomLabel', 'Byte order mark'), tm('tools.code.validate.jsonBom', 'RFC 8259 says JSON must not start with a byte order mark. Most parsers skip it; some, such as Python’s json.loads, refuse it.')));
  if (duplicates.length) items.push(warn(tm('tools.code.validate.duplicatesLabel', 'Duplicate keys'), `${examples(duplicates)}. ${tm('tools.code.validate.duplicates', 'JSON allows it, but parsers disagree: most keep the last value, some the first, and some refuse the JSON.')}`));
  if (numbers.length) items.push(warn(tm('tools.code.validate.numbersLabel', 'Numbers JavaScript changes'), `${examples(numbers)}. ${tm('tools.code.validate.numbersNote', 'JavaScript’s JSON.parse and many other parsers keep numbers as 64-bit floating point, which holds about 16 significant digits. Send such values as strings if they must stay exact.')}`));
  if (unicode.length) items.push(warn(tm('tools.code.validate.unicodeLabel', 'Invalid Unicode'), `${examples(unicode)}. ${tm('tools.code.validate.unicode', 'These strings hold half of a surrogate pair (\\uD800 to \\uDFFF on its own), which is not a character. Many tools refuse it or replace it with �.')}`));
  return items;
}
