import { describe, expect, it } from 'vitest';
import { tableToCsv } from '../core/values';
import { csvToTable } from './data';
import { jsonToTable, tableToJson } from './impl/data';
import { detectDelimiter, parseCsv } from './lib/csv';

const signal = new AbortController().signal;

describe('JSON to table', () => {
  it('uses every key as a column, in first-seen order', () => {
    expect(jsonToTable('[{"a":1,"b":"x"},{"c":true,"a":null}]')).toEqual({
      columns: ['a', 'b', 'c'],
      rows: [
        ['1', 'x', ''],
        ['', '', 'true'],
      ],
    });
  });

  it('keeps big numbers and nested values', () => {
    expect(jsonToTable('{"id":12345678901234567890,"n":{"x":[1,2]}}').rows).toEqual([['12345678901234567890', '{"x":[1,2]}']]);
  });

  it('accepts a list of lists', () => {
    expect(jsonToTable('[[1,2],[3]]')).toEqual({ columns: ['Column 1', 'Column 2'], rows: [['1', '2'], ['3', '']] });
  });

  it('rejects scalars', () => {
    expect(() => jsonToTable('[1, 2]')).toThrow('list of objects');
  });
});

describe('CSV', () => {
  it('parses quotes, escaped quotes and line breaks in fields', () => {
    expect(parseCsv('a,"b ""q"", c","line\nbreak"\r\n1,2,3\n', ',')).toEqual([
      ['a', 'b "q", c', 'line\nbreak'],
      ['1', '2', '3'],
    ]);
  });

  it('reports an unclosed quote', () => {
    expect(() => parseCsv('a\n"b,c', ',')).toThrow('line 2');
  });

  it('detects the delimiter', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(detectDelimiter('a,b\n"x;y",2')).toBe(',');
  });

  it('pads ragged rows and keeps leading zeros', async () => {
    const t = await csvToTable.run('id,name\n00123\n7,b,extra', { delimiter: 'auto', header: true }, { signal });
    expect(t).toEqual({ columns: ['id', 'name', 'Column 3'], rows: [['00123', '', ''], ['7', 'b', 'extra']] });
  });

  it('round-trips through CSV', () => {
    const table = { columns: ['a', 'b'], rows: [['x,y', 'say "hi"'], [' padded', 'line\nbreak']] };
    expect(parseCsv(tableToCsv(table), ',')).toEqual([table.columns, ...table.rows]);
  });
});

describe('table to JSON', () => {
  const table = { columns: ['id', 'n', 'ok', 'e'], rows: [['00123', '12345678901234567890', 'true', '']] };
  it('detects types without changing numbers or codes', () => {
    expect(tableToJson(table, true)).toBe('[\n  {"id": "00123", "n": 12345678901234567890, "ok": true, "e": null}\n]');
  });
  it('can keep everything as strings', () => {
    expect(JSON.parse(tableToJson(table, false))).toEqual([{ id: '00123', n: '12345678901234567890', ok: 'true', e: '' }]);
  });
});
