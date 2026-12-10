import { describe, expect, it } from 'vitest';
import type { SummaryItem } from '../core/types';
import { csvValidator } from './data';
import { jsonValidator } from './developer';
import { checkCsv, checkJson, jsReads, type CsvCheckOptions } from './impl/validate';

const csv = (text: string, options: Partial<CsvCheckOptions> = {}) => checkCsv(text, { delimiter: null, header: true, ...options });
const byLabel = (items: SummaryItem[]) => Object.fromEntries(items.map((i) => [i.label, i]));
const problems = (items: SummaryItem[]) => items.filter((i) => i.tone).map((i) => [i.label, i.tone, i.value]);
const signal = new AbortController().signal;

describe('CSV validator', () => {
  it('describes valid CSV, with the delimiter, columns, rows and line endings', () => {
    expect(csv('id;name\r\n00123;"Ada; Lovelace"\r\n00124;"Grace\r\nHopper"\r\n')).toEqual([
      { label: 'Delimiter', value: 'Semicolon ( ; ), detected' },
      { label: 'Columns', value: '2: id, name' },
      { label: 'Data rows', value: '2' },
      { label: 'Line endings', value: 'CRLF (Windows, as RFC 4180 says)' },
    ]);
    expect(byLabel(csv('a\tb\n1\t2', { delimiter: '\t', header: false }))).toMatchObject({ Delimiter: { value: 'Tab' }, Columns: { value: '2' }, 'Data rows': { value: '2' } });
  });

  it('lists every problem with its line, not only the first', () => {
    expect(problems(csv('id,name,city\n1,Ada,"London, UK"\n2,Grace,New "York"\n3,Linus\n4, "x",y\n5,"a"b,c\n'))).toEqual([
      ['Line 3', 'fail', 'A quote at column 13 in a field that does not start with one. Quote the whole field and write the quote twice ("").'],
      ['Line 4', 'fail', '2 fields, where the header has 3.'],
      ['Line 5', 'fail', 'A space before the opening quote at column 4, so the quotes are read as part of the value.'],
      ['Line 6', 'fail', 'Text after a closing quote, at column 6. A quote inside a quoted field is written twice ("").'],
    ]);
  });

  it('puts problems inside a multi-line field on their own line, and row counts on the row’s first line', () => {
    expect(problems(csv('a,b\n"one\ntwo"x,2\n3\n'))).toEqual([
      ['Line 3', 'fail', 'Text after a closing quote, at column 5. A quote inside a quoted field is written twice ("").'],
      ['Line 4', 'fail', '1 field, where the header has 2.'],
    ]);
    expect(problems(csv('a,b\n1', { header: false }))).toEqual([['Line 2', 'fail', '1 field, where the first row has 2.']]);
  });

  it('reports a quote that is never closed, and stops there', () => {
    expect(problems(csv('a,b\n1,"never\n2,3\n'))).toEqual([['Line 2', 'fail', 'A quoted field starts at column 3 and is never closed, so the rest of the text is read as part of it.']]);
  });

  it('warns about what is valid but read differently', () => {
    const items = csv('\uFEFFa,b,a,\r\n1,2,3,4\n\n5, 6 ,7,8\n9,10,11,12 \n');
    expect(problems(items)).toEqual([
      ['Line endings', 'warn', 'Mixed: 1 CRLF, 4 LF. Most readers accept any of them, but a mix usually means lines were pasted together from different files.'],
      ['Byte order mark', 'warn', 'The text starts with a byte order mark. Excel writes one; some tools read it as part of the first column’s name.'],
      ['Header', 'warn', 'Column 4 has no name. “a” names columns 1, 3.'],
      ['Spaces around values', 'warn', '2 values start or end with a space (the first on line 4). They are kept as part of the value; some tools trim them.'],
      ['Line 3', 'warn', 'A blank line, which most readers skip but some read as a row with one empty field.'],
    ]);
    // The byte order mark is not part of the first column's name.
    expect(byLabel(items).Columns!.value).toBe('4: a, b, a, ');
  });

  it('accepts a final line break and blank lines at the end', () => {
    expect(problems(csv('a,b\n1,2\n\n\n'))).toEqual([]);
  });

  it('lists at most 50 lines, then says how many more', () => {
    const items = csv(`a,b\n${'1\n'.repeat(60)}`);
    expect(items.filter((i) => i.label.startsWith('Line ') && i.tone === 'fail')).toHaveLength(50);
    expect(byLabel(items)['More lines']).toEqual({ label: 'More lines', value: '10 more lines have problems.', note: 'Error', tone: 'fail', prose: true });
  });

  it('gives a verdict that agrees with the list', async () => {
    const run = (text: string) => csvValidator.run(text, { delimiter: 'auto', header: true }, { signal }) as Promise<SummaryItem[]>;
    expect(csvValidator.verdict!(await run('a,b\n1,2\n'))).toEqual({ ok: true, text: 'Valid CSV.' });
    expect(csvValidator.verdict!(await run('a,b\n\n1,2\n'))).toEqual({ ok: true, text: 'Valid CSV, with warnings below.' });
    expect(csvValidator.verdict!(await run(csvValidator.example!))).toEqual({ ok: false, text: 'Not valid CSV: see the problems below.' });
    await expect(run('  ')).rejects.toThrow('Enter some CSV.');
  });
});

describe('JSON validator', () => {
  it('describes valid JSON', () => {
    expect(checkJson('{"a": [1, "x", true, null, {"b": 2.50}]}')).toEqual([
      { label: 'Top level', value: 'An object with 1 key' },
      { label: 'Nesting depth', value: '3' },
      { label: 'Objects', value: '2' },
      { label: 'Lists', value: '1' },
      { label: 'Strings', value: '1' },
      { label: 'Numbers', value: '2' },
      { label: 'True or false', value: '1' },
      { label: 'null', value: '1' },
      { label: 'Size in UTF-8 (bytes)', value: '40' },
    ]);
    expect(checkJson('"é"')[0]).toEqual({ label: 'Top level', value: 'A string' });
    expect(byLabel(checkJson('"é"'))['Size in UTF-8 (bytes)']!.value).toBe('4');
  });

  it('reports a syntax error with its line and column', () => {
    expect(() => checkJson('{\n  "a": 1,\n}')).toThrow('Invalid JSON: trailing comma before "}" at line 3, column 1.');
    expect(() => checkJson('// comment\n{}')).toThrow('line 1, column 1');
  });

  it('warns about duplicate keys, numbers JavaScript changes, invalid Unicode and a byte order mark', () => {
    const items = checkJson('\uFEFF{"id": 12345678901234567890, "a b": {"x": 1, "x": 2, "x": 3}, "s": "\\ud800", "\\udc00": 1e400, "ok": [0.1, 1.50, -0, 1E2, "\\ud83d\\ude00"]}');
    expect(problems(items).map(([label, tone]) => [label, tone])).toEqual([
      ['Byte order mark', 'warn'],
      ['Duplicate keys', 'warn'],
      ['Numbers JavaScript changes', 'warn'],
      ['Invalid Unicode', 'warn'],
    ]);
    const found = byLabel(items);
    expect(found['Duplicate keys']!.value).toMatch(/^“x” 3 times in \$\["a b"\]\. JSON allows it/);
    expect(found['Numbers JavaScript changes']!.value).toMatch(/^12345678901234567890 at \$\.id is read as 12345678901234567000; 1e400 at \$\["\\udc00"\] is read as Infinity\. /);
    expect(found['Invalid Unicode']!.value).toMatch(/^\$\.s; a key in \$\. These strings/);
  });

  it('lists at most 10 examples in a warning', () => {
    const json = `[${Array.from({ length: 12 }, () => '{"a":1,"a":2}').join(',')}]`;
    expect(byLabel(checkJson(json))['Duplicate keys']!.value).toMatch(/“a” 2 times in \$\[9\]; and 2 more\. /);
  });

  it.each([
    ['1.50', undefined],
    ['1E2', undefined],
    ['0.1', undefined],
    ['-0', undefined],
    ['0.000', undefined],
    ['9007199254740992', undefined],
    ['9007199254740993', '9007199254740992'],
    ['0.10000000000000000555', '0.1'],
    ['1e400', 'Infinity'],
    ['1e-400', '0'],
  ])('JavaScript reads %s as %s', (raw, js) => {
    expect(jsReads(raw)).toBe(js);
  });

  it('gives a verdict that agrees with the list', async () => {
    const run = (text: string) => jsonValidator.run(text, {}, { signal }) as Promise<SummaryItem[]>;
    expect(jsonValidator.verdict!(await run('{"a": 1}'))).toEqual({ ok: true, text: 'Valid JSON.' });
    expect(jsonValidator.verdict!(await run(jsonValidator.example!))).toEqual({ ok: true, text: 'Valid JSON, with warnings below.' });
  });
});
