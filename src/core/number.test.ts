import { describe, expect, it } from 'vitest';
import { readNumber } from './number';

describe('readNumber', () => {
  it('reads plain numbers without a note', () => {
    for (const [text, value] of [
      ['1', 1],
      ['1.5', 1.5],
      ['1.234', 1.234],
      ['.5', 0.5],
      ['5.', 5],
      ['-2.5', -2.5],
      ['+3', 3],
      ['−4', -4],
      ['1e3', 1000],
      ['2.5E-3', 0.0025],
      ['  42  ', 42],
      ['0', 0],
    ] as const) {
      expect(readNumber(text), text).toEqual({ value });
    }
  });

  it('reads a decimal comma, and says so', () => {
    expect(readNumber('1,5')).toEqual({ value: 1.5, note: 'Read as 1.5.' });
    expect(readNumber('1,50')).toEqual({ value: 1.5, note: 'Read as 1.50.' });
    expect(readNumber('0,250')).toEqual({ value: 0.25, note: 'Read as 0.250.' });
    expect(readNumber('1234,5')).toEqual({ value: 1234.5, note: 'Read as 1234.5.' });
    expect(readNumber('1,2345')).toEqual({ value: 1.2345, note: 'Read as 1.2345.' });
    expect(readNumber(',5')).toEqual({ value: 0.5, note: 'Read as 0.5.' });
    expect(readNumber('-1,5')).toEqual({ value: -1.5, note: 'Read as -1.5.' });
  });

  it('reads thousands separators where the decimal mark is clear', () => {
    expect(readNumber('1,234.5')).toEqual({ value: 1234.5, note: 'Read as 1234.5.' });
    expect(readNumber('1,234,567')).toEqual({ value: 1234567, note: 'Read as 1234567.' });
    expect(readNumber('1.234,5')).toEqual({ value: 1234.5, note: 'Read as 1234.5.' });
    expect(readNumber('1.234.567')).toEqual({ value: 1234567, note: 'Read as 1234567.' });
    expect(readNumber('1.234.567,89')).toEqual({ value: 1234567.89, note: 'Read as 1234567.89.' });
    expect(readNumber('1 234')).toEqual({ value: 1234, note: 'Read as 1234.' });
    expect(readNumber('1 234,5')).toEqual({ value: 1234.5, note: 'Read as 1234.5.' });
    expect(readNumber('1 234.5')).toEqual({ value: 1234.5, note: 'Read as 1234.5.' });
  });

  it('reads "1,234" as thousands, the way results are written, and says how to write the decimal', () => {
    expect(readNumber('1,234')).toEqual({ value: 1234, note: 'Read as 1234. For a decimal, type 1.234.' });
    expect(readNumber('12,345')).toEqual({ value: 12345, note: 'Read as 12345. For a decimal, type 12.345.' });
  });

  it('refuses text whose separators make no sense, rather than guessing', () => {
    for (const text of ['', ' ', '-', 'abc', '5 ft', '1,23,4', '1,234,5', '1.2.3', '1.23.456', '01,234.5', '1,,5', '1..5', '1,5.5', '1e', '١٢']) {
      expect(readNumber(text).value, text).toBeNaN();
      expect(readNumber(text).note, text).toBeUndefined();
    }
  });
});
