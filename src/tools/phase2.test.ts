import { describe, expect, it } from 'vitest';
import { diffToText } from '../core/values';
import { describeColor, parseColor, rgbToOklch } from './impl/color';
import { queryTable } from './impl/data';
import { convertTimeZone, dateDifference, describeTimestamp } from './impl/datetime';
import { convertBase, decodeJwt, parseBigInt } from './impl/developer';
import { calculate } from './impl/calc';
import { diffTexts } from './impl/diff';
import { md5 } from './impl/md5';
import { jsonToYaml, yamlToJson } from './impl/yaml';
import { calendarDifference, fromDays, instantsForWallClock, resolveTimeZone, toDays, weekdaysBetween } from './lib/dates';
import { parseNumbers, statistics } from './impl/math';
import { decodeKey, hmac, toHex } from './impl/security';
import { findReplace, lorem, slugify } from './impl/text';
import { convertLinear, DURATION_UNITS, ENERGY_UNITS, PRESSURE_UNITS } from './units';
import { formatNumber } from '../core/values';

const value = (items: { label: string; value: string }[], label: string) => items.find((i) => i.label === label)?.value;

describe('text compare', () => {
  it('finds word changes and rebuilds both sides', () => {
    const before = 'The quick brown fox jumps.';
    const after = 'The quick red fox jumped.';
    const diff = diffTexts(before, after, { granularity: 'word' });
    expect(diff.ops.filter((o) => o.op !== 'insert').map((o) => o.text).join('')).toBe(before);
    expect(diff.ops.filter((o) => o.op !== 'delete').map((o) => o.text).join('')).toBe(after);
    expect(diffToText(diff)).toBe('The quick [-brown-]{+red+} fox [-jumps-]{+jumped+}.');
  });

  it('diffs lines as a unified diff', () => {
    const diff = diffTexts('a\nb\nc\n', 'a\nB\nc\nd\n', { granularity: 'line' });
    expect(diffToText(diff)).toBe(' a\n-b\n+B\n c\n+d');
  });

  it('can ignore case and spacing', () => {
    expect(diffTexts('Hello  World', 'hello world', { granularity: 'word', ignoreCase: true, ignoreWhitespace: true }).ops.every((o) => o.op === 'equal')).toBe(true);
  });

  it('finds the minimal edit on shuffled input', () => {
    const a = 'abcabba'.split('').join('\n');
    const b = 'cbabac'.split('').join('\n');
    const changes = diffTexts(a, b, { granularity: 'char' }).ops.filter((o) => o.op !== 'equal');
    // Myers' paper example: the shortest edit script has 5 edits.
    expect(changes.reduce((n, o) => n + o.text.replace(/\n/g, '').length, 0)).toBe(5);
  });

  it('stays bounded on completely different texts', () => {
    const a = Array.from({ length: 5000 }, (_, i) => `a${i}`).join('\n');
    const b = Array.from({ length: 5000 }, (_, i) => `b${i}`).join('\n');
    const diff = diffTexts(a, b, { granularity: 'line' });
    expect(diff.truncated).toBe(true);
    expect(diff.ops.map((o) => o.op)).toEqual(['delete', 'insert']);
  });
});

describe('find and replace', () => {
  it('replaces plain text literally', () => {
    expect(findReplace('a.b.c', '.', '$1', 'plain', false)).toBe('a$1b$1c');
  });
  it('matches whole words only', () => {
    expect(findReplace('cat category Cat', 'cat', 'dog', 'word', true)).toBe('dog category dog');
  });
  it('supports regex groups', () => {
    expect(findReplace('2026-12-31', '(\\d+)-(\\d+)-(\\d+)', '$3/$2/$1', 'regex', false)).toBe('31/12/2026');
    expect(() => findReplace('x', '(', '', 'regex', false)).toThrow('Invalid pattern');
  });
});

describe('slug generator', () => {
  const o = { separator: '-', lowercase: true, asciiOnly: true, maxLength: 0 };
  it.each([
    ['My First Post: Hello, World!', 'my-first-post-hello-world'],
    ['Crème brûlée — the 10 best', 'creme-brulee-the-10-best'],
    ['Straße & Øresund', 'strasse-oresund'],
    ["Don't stop", 'dont-stop'],
  ])('%s', (input, slug) => expect(slugify(input, o)).toBe(slug));
  it('cuts at a word boundary', () => expect(slugify('one two three four', { ...o, maxLength: 10 })).toBe('one-two'));
});

describe('lorem ipsum', () => {
  it('starts with the classic sentence and makes the requested amount', () => {
    let i = 0;
    const pick = (n: number) => i++ % n;
    expect(lorem('paragraphs', 3, true, pick).split('\n\n')).toHaveLength(3);
    expect(lorem('sentences', 2, true, pick)).toMatch(/^Lorem ipsum dolor sit amet, consectetur/);
    expect(lorem('words', 7, true, pick).split(' ')).toHaveLength(7);
  });
});

describe('MD5 and HMAC', () => {
  it.each([
    ['', 'd41d8cd98f00b204e9800998ecf8427e'],
    ['abc', '900150983cd24fb0d6963f7d28e17f72'],
    ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
    ['12345678901234567890123456789012345678901234567890123456789012345678901234567890', '57edf4a22be3c955ac49da2e2107b67a'],
  ])('MD5 %j (RFC 1321)', (text, hex) => expect(toHex(md5(new TextEncoder().encode(text)))).toBe(hex));

  it('HMAC-SHA-256 (RFC 4231, test case 2)', async () => {
    expect(await hmac('what do ya want for nothing?', decodeKey('Jefe', 'utf8'), 'SHA-256', 'hex')).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
    expect(await hmac('what do ya want for nothing?', decodeKey('4a656665', 'hex'), 'SHA-256', 'hex')).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });

  it('rejects bad keys', async () => {
    expect(() => decodeKey('xyz', 'hex')).toThrow('not hexadecimal');
    await expect(hmac('x', new Uint8Array(0), 'SHA-256', 'hex')).rejects.toThrow('Enter a key');
  });
});

describe('JWT decoder', () => {
  const token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTc2NzIyNTYwMCwiZXhwIjoxNzY3MjI5MjAwfQ.c2lnbmF0dXJl';
  it('shows header, payload and times', () => {
    const out = decodeJwt(token, Date.parse('2026-06-01T00:00:00Z'));
    expect(value(out, 'Algorithm')).toBe('HS256');
    expect(value(out, 'Payload')).toContain('"name": "Ada Lovelace"');
    expect(out.find((i) => i.label === 'Expires')).toMatchObject({ value: expect.stringContaining('2026-01-01T01:00:00Z'), note: 'Expired' });
    expect(value(out, 'Signature')).toBe('Present, not verified');
  });
  it('rejects non-tokens and explains encrypted ones', () => {
    expect(() => decodeJwt('abc')).toThrow('three parts');
    expect(() => decodeJwt('a.b.c.d.e')).toThrow('encrypted');
  });
});

describe('number base converter', () => {
  it('converts exactly at any size', () => {
    expect(value(convertBase('0xFF_FF', 'auto', 36), 'Decimal (base 10)')).toBe('65,535');
    expect(value(convertBase('340282366920938463463374607431768211456', 10, 36), 'Hexadecimal (base 16)')).toBe('0x100000000000000000000000000000000');
    expect(value(convertBase('-10', 'auto', 36), 'Binary (base 2)')).toBe('-0b1010');
    expect(value(convertBase('zz', 36, 36), 'Decimal (base 10)')).toBe('1,295');
  });
  it('rejects digits outside the base', () => {
    expect(() => parseBigInt('0b102', 'auto')).toThrow('"2" at position 3 is not a digit in base 2');
  });
});

describe('calculator', () => {
  const calc = (text: string, degrees = true) => calculate(text, degrees, (n) => formatNumber(n).replace(/,/g, ''));
  it.each([
    ['2 + 3 * 4', '14'],
    ['-2^2', '-4'],
    ['2^3^2', '512'],
    ['(1 + 2) * 3', '9'],
    ['50% * 80', '40'],
    ['5!', '120'],
    ['7 mod 3', '1'],
    ['-7 mod 3', '2'],
    ['2pi', '6.28318530718'],
    ['sin(30)', '0.5'],
    ['sin(180)', '0'],
    ['sqrt(2)^2', '2'],
    ['0.1 + 0.2', '0.3'],
    ['max(3, 9, 4)', '9'],
    ['1_000 * 2e3', '2000000'],
    ['10 × 3 ÷ 2 − 1', '14'],
  ])('%s = %s', (expr, result) => expect(calc(expr)).toBe(`${expr} = ${result}`));

  it('supports variables, ans and comments', () => {
    expect(calc('r = 2  # radius\npi r^2\nans / pi')).toBe('r = 2 = 2  # radius\npi r^2 = 12.5663706144\nans / pi = 4');
  });

  it('uses radians when asked', () => expect(calc('sin(pi / 2)', false)).toBe('sin(pi / 2) = 1'));

  it('reports errors on their line with the column', () => {
    expect(calc('1 / 0\n2 +\nfoo + 1\n3')).toBe('1 / 0  ⚠ division by zero at column 3\n2 +  ⚠ expression ends too early at column 4\nfoo + 1  ⚠ unknown name "foo" at column 1\n3 = 3');
    expect(calc('171!')).toContain('too large');
    expect(calc('(-8)^(1/3)')).toContain('no real result');
  });
});

describe('statistics', () => {
  it('computes the usual measures', () => {
    const out = statistics(parseNumbers('2, 4, 4, 4, 5, 5, 7, 9', false));
    expect(value(out, 'Mean')).toBe('5');
    expect(value(out, 'Median')).toBe('4.5');
    expect(value(out, 'Mode')).toBe('4');
    expect(value(out, 'Standard deviation (population)')).toBe('2');
    expect(value(out, 'Standard deviation (sample)')).toBe('2.1380899353');
    expect(value(out, 'First quartile (Q1)')).toBe('4');
    expect(value(out, 'Third quartile (Q3)')).toBe('5.5');
  });

  it('reads decimal commas and rejects text', () => {
    expect(parseNumbers('1,5; 2,5\n1.000,25', true)).toEqual([1.5, 2.5, 1000.25]);
    expect(() => parseNumbers('1, two, 3', false)).toThrow('“two” (value 2) is not a number');
  });

  it('is stable for large offsets', () => {
    const out = statistics([1e9 + 4, 1e9 + 7, 1e9 + 13, 1e9 + 16]);
    expect(value(out, 'Variance (sample)')).toBe('30');
  });
});

describe('dates', () => {
  it('counts days in the proleptic Gregorian calendar', () => {
    expect(toDays({ year: 1970, month: 1, day: 1 })).toBe(0);
    expect(toDays({ year: 2000, month: 3, day: 1 })).toBe(11017);
    for (const d of [-800000, -1, 0, 59, 11016, 20000, 2932896]) expect(toDays(fromDays(d))).toBe(d);
  });

  it('measures calendar differences', () => {
    expect(calendarDifference({ year: 2026, month: 1, day: 31 }, { year: 2026, month: 2, day: 28 })).toMatchObject({ months: 1, days: 0 });
    expect(calendarDifference({ year: 2026, month: 1, day: 31 }, { year: 2026, month: 2, day: 27 })).toMatchObject({ months: 0, days: 27 });
    expect(calendarDifference({ year: 2026, month: 1, day: 31 }, { year: 2026, month: 3, day: 31 })).toMatchObject({ months: 2, days: 0 });
    expect(calendarDifference({ year: 2020, month: 2, day: 29 }, { year: 2021, month: 2, day: 28 })).toMatchObject({ years: 1, months: 0, days: 0 });
  });

  it('counts weekdays', () => {
    const mon = toDays({ year: 2026, month: 11, day: 30 });
    expect(weekdaysBetween(mon, mon + 7)).toBe(5);
    expect(weekdaysBetween(mon, mon + 4)).toBe(4);
  });

  it('describes a date difference', () => {
    const out = dateDifference('2026-01-01', '2026-12-25', false);
    expect(value(out, 'Difference')).toBe('11 months, 24 days');
    expect(value(out, 'Total days')).toBe('358');
    expect(value(dateDifference('2026-03-02', '2026-03-06', true), 'Total days')).toBe('5');
    expect(dateDifference('2027-01-01', '2026-01-01', false)[0]).toMatchObject({ value: '1 year', note: expect.stringContaining('before') });
    expect(() => dateDifference('2026-02-30', '', false)).toThrow('not a date in the calendar');
  });
});

describe('time zones', () => {
  it('resolves names and cities', () => {
    expect(resolveTimeZone('europe/paris')).toBe('Europe/Paris');
    expect(resolveTimeZone('Tokyo')).toBe('Asia/Tokyo');
    expect(resolveTimeZone('new york')).toBe('America/New_York');
    expect(resolveTimeZone('gmt')).toBe('UTC');
    expect(() => resolveTimeZone('Atlantis')).toThrow('Unknown time zone');
  });

  it('converts across daylight saving time', () => {
    const out = convertTimeZone('2026-07-01', '09:00', 'America/New_York', 'Europe/London');
    expect(out).toContainEqual({ label: 'Europe/London', value: '2026-07-01 14:00', note: 'UTC+01:00' });
    expect(value(out, 'UTC (ISO 8601)')).toBe('2026-07-01T13:00Z');
    expect(value(out, 'Time difference')).toBe('Europe/London is 5 hours ahead of America/New_York');
    expect(value(convertTimeZone('2026-01-15', '23:30', 'Asia/Kolkata', 'UTC'), 'UTC (ISO 8601)')).toBe('2026-01-15T18:00Z');
  });

  it('handles skipped and repeated times', () => {
    const wall = (d: string, t: string) => Date.parse(`${d}T${t}:00Z`);
    expect(instantsForWallClock('Europe/Paris', wall('2026-03-29', '02:30'))).toHaveLength(0);
    expect(instantsForWallClock('Europe/Paris', wall('2026-10-25', '02:30'))).toHaveLength(2);
    const gap = convertTimeZone('2026-03-29', '02:30', 'Europe/Paris', 'UTC');
    expect(gap[0]).toMatchObject({ label: 'Note', value: expect.stringContaining('does not exist'), note: 'read as 2026-03-29 03:30' });
    const overlap = convertTimeZone('2026-10-25', '02:30', 'Europe/Paris', 'UTC');
    expect(overlap.map((i) => i.value)).toEqual(expect.arrayContaining(['2026-10-25 00:30', '2026-10-25 01:30']));
  });

  it('reads timestamps by their size', () => {
    const now = Date.parse('2026-12-02T00:00:00Z');
    expect(describeTimestamp('1767225600', 'UTC', now)).toContainEqual({ label: 'ISO 8601 (UTC)', value: '2026-01-01T00:00:00.000Z' });
    expect(value(describeTimestamp('1767225600000', 'UTC', now), 'Read as')).toBe('milliseconds since 1970-01-01 UTC');
    expect(value(describeTimestamp('2026-01-01 09:30', 'Asia/Tokyo', now), 'Unix time (seconds)')).toBe('1767227400');
    expect(value(describeTimestamp('2026-01-01T09:30:00+09:00', 'UTC', now), 'Unix time (seconds)')).toBe('1767227400');
    expect(() => describeTimestamp('yesterday', 'UTC', now)).toThrow('Enter a Unix timestamp');
  });
});

describe('color converter', () => {
  it('reads every CSS form to the same color', () => {
    for (const input of ['#1a73e8', '1A73E8', 'rgb(26 115 232)', 'rgb(26, 115, 232)', 'rgba(26,115,232,1)']) {
      expect(value(describeColor(input), 'HEX')).toBe('#1a73e8');
    }
    expect(value(describeColor('hsl(120 100% 25%)'), 'HEX')).toBe('#008000');
    expect(value(describeColor('#0f08'), 'RGB')).toBe('rgb(0 255 0 / 0.533)');
  });

  it('converts to OKLCH and back', () => {
    const white = rgbToOklch({ r: 255, g: 255, b: 255, a: 1 });
    expect(white.l).toBeCloseTo(1, 4);
    expect(white.c).toBeCloseTo(0, 4);
    expect(value(describeColor('oklch(0.627955 0.257683 29.2339)'), 'HEX')).toBe('#ff0000');
    expect(parseColor('oklch(0.7 0.4 150)').gamutNote).toMatch('outside the sRGB range');
  });

  it('rejects other input', () => {
    expect(() => parseColor('blue-ish')).toThrow('Enter a colour');
    expect(() => parseColor('rgb(1 2)')).toThrow('three values');
  });
});

describe('YAML', () => {
  it('converts YAML to JSON (1.2 rules, exact integers, several documents)', () => {
    expect(yamlToJson('a: 1\nbig: 12345678901234567890\nyes_is_text: yes\nlist: [x, y]\n', '  ')).toBe('{\n  "a": 1,\n  "big": 12345678901234567890,\n  "yes_is_text": "yes",\n  "list": [\n    "x",\n    "y"\n  ]\n}');
    expect(yamlToJson('a: 1\n---\nb: 2\n', '')).toBe('[{"a":1},{"b":2}]');
  });

  it('reports YAML errors with their position', () => {
    expect(() => yamlToJson('a: 1\na: 2\n', '')).toThrow(/line 2/);
    expect(() => yamlToJson('x: .inf', '')).toThrow('no JSON equivalent');
  });

  it('converts JSON to YAML that means the same thing', () => {
    const yaml = jsonToYaml('{"v":"1.0","t":"true","n":12345678901234567890,"list":[1,{"a":null}]}', 2);
    expect(yaml).toBe('v: "1.0"\nt: "true"\nn: 12345678901234567890\nlist:\n  - 1\n  - a: null\n');
    expect(yamlToJson(yaml, '')).toBe('{"v":"1.0","t":"true","n":12345678901234567890,"list":[1,{"a":null}]}');
  });
});

describe('table filter and sort', () => {
  const table = {
    columns: ['name', 'city', 'age'],
    rows: [
      ['Ada', 'London', '36'],
      ['Grace', 'New York', '85'],
      ['Alan', 'London', '41'],
      ['Katherine', '', '101'],
    ],
  };
  const base = { columns: '', filterColumn: '', operator: 'contains', value: '', sortColumn: '', sortOrder: 'asc' as const, limit: 0 };

  it('filters, sorts numerically and keeps columns', () => {
    const out = queryTable(table, { ...base, filterColumn: 'CITY', value: 'london', sortColumn: 'age', sortOrder: 'desc', columns: 'name, 3' });
    expect(out).toEqual({ columns: ['name', 'age'], rows: [['Alan', '41'], ['Ada', '36']] });
    expect(queryTable(table, { ...base, filterColumn: 'age', operator: '>=', value: '41', sortColumn: 'age' }).rows.map((r) => r[0])).toEqual(['Alan', 'Grace', 'Katherine']);
    expect(queryTable(table, { ...base, sortColumn: 'city' }).rows.map((r) => r[0])).toEqual(['Ada', 'Alan', 'Grace', 'Katherine']);
    expect(queryTable(table, { ...base, filterColumn: 'city', operator: 'empty' }).rows).toHaveLength(1);
  });

  it('explains unknown columns', () => {
    expect(() => queryTable(table, { ...base, sortColumn: 'country' })).toThrow('Columns: name, city, age');
  });
});

describe('more unit converters', () => {
  it('use exact definitions', () => {
    expect(value(convertLinear(PRESSURE_UNITS, 1, 'atm'), 'Millibars')).toBe('1,013.25 mbar');
    expect(value(convertLinear(PRESSURE_UNITS, 1, 'bar'), 'Pounds per square inch')).toBe('14.503773773 psi');
    expect(value(convertLinear(ENERGY_UNITS, 1, 'kWh'), 'Megajoules')).toBe('3.6 MJ');
    expect(value(convertLinear(ENERGY_UNITS, 1, 'kcal'), 'Kilojoules')).toBe('4.184 kJ');
    expect(value(convertLinear(DURATION_UNITS, 1, 'yr'), 'Days')).toBe('365.2425 d');
  });
});
