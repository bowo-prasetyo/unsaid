import { describe, expect, it } from 'vitest';
import { uuidV4, uuidV7Batch } from './impl/developer';
import { percentage } from './impl/math';
import { processLines, type LineOptions } from './impl/text';
import { AREA_UNITS, convertLinear, convertTemperature, DATA_UNITS, SPEED_UNITS, VOLUME_UNITS, WEIGHT_UNITS } from './units';

const value = (items: { label: string; value: string }[], label: string) => items.find((i) => i.label === label)?.value;

describe('sort lines', () => {
  const base: LineOptions = { order: 'asc', natural: true, caseSensitive: false, unique: false, trim: false, removeEmpty: false };

  it('sorts alphabetically with natural numbers, stably', () => {
    expect(processLines('item 10\nbanana\nApple\nitem 2\napple', base)).toBe('Apple\napple\nbanana\nitem 2\nitem 10');
    expect(processLines('item 10\nitem 2', { ...base, natural: false })).toBe('item 10\nitem 2');
  });

  it('sorts accented letters with their base letter', () => {
    expect(processLines('zebra\néclair\neagle', base)).toBe('eagle\néclair\nzebra');
  });

  it('sorts descending, by length and reverses', () => {
    expect(processLines('a\nc\nb', { ...base, order: 'desc' })).toBe('c\nb\na');
    expect(processLines('ccc\na\n👋👋', { ...base, order: 'length' })).toBe('a\n👋👋\nccc');
    expect(processLines('1\n3\n2', { ...base, order: 'reverse' })).toBe('2\n3\n1');
  });

  it('removes duplicates, keeping the first, following the case setting', () => {
    expect(processLines('b\nA\na\nb', { ...base, order: 'keep', unique: true })).toBe('b\nA');
    expect(processLines('b\nA\na\nb', { ...base, order: 'keep', unique: true, caseSensitive: true })).toBe('b\nA\na');
  });

  it('trims, removes empty lines and keeps a final line break', () => {
    expect(processLines('  b \n\n a\r\n', { ...base, trim: true, removeEmpty: true })).toBe('a\nb\n');
  });
});

describe('UUID generator', () => {
  const RE = /^[0-9a-f]{8}-[0-9a-f]{4}-([47])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it('makes valid version 4 UUIDs', () => {
    for (let i = 0; i < 100; i++) expect(uuidV4()).toMatch(RE);
    expect(uuidV4((b) => b.fill(0xff))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('makes version 7 UUIDs that start with the time and sort in creation order', () => {
    const ids = uuidV7Batch(1000, () => 0x0123456789ab);
    for (const id of ids) {
      expect(id).toMatch(RE);
      expect(id.slice(14, 15)).toBe('7');
    }
    expect(ids[0]!.startsWith('01234567-89ab-7')).toBe(true);
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(1000);
  });

  it('borrows the next millisecond when the counter runs out', () => {
    const ids = uuidV7Batch(5000, () => 1000);
    expect([...ids].sort()).toEqual(ids);
    expect(ids.at(-1)!.slice(0, 13)).not.toBe(ids[0]!.slice(0, 13));
  });
});

describe('percentage calculator', () => {
  it.each([
    ['of', 15, 80, '15% of 80', '12'],
    ['what', 12, 80, '12 is this percentage of 80', '15%'],
    ['add', 20, 50, '50 plus 20%', '60'],
    ['subtract', 25, 80, '80 minus 25%', '60'],
  ])('%s', (mode, x, y, label, expected) => {
    expect(percentage(mode, x, y)).toContainEqual({ label, value: expected });
  });

  it('measures change against the starting value', () => {
    expect(value(percentage('change', 50, 75), 'Change from 50 to 75')).toBe('+50%');
    expect(value(percentage('change', 75, 50), 'Change from 75 to 50')).toBe('-33.3333333333%');
    expect(percentage('change', -10, -5)[0]).toMatchObject({ value: '+50%', note: 'increase' });
  });

  it('hides floating point noise', () => {
    expect(percentage('of', 7, 0.1)[0]!.value).toBe('0.007');
    expect(percentage('add', 10, 0.2)[0]!.value).toBe('0.22');
  });

  it('refuses division by zero', () => {
    expect(() => percentage('what', 5, 0)).toThrow('dividing by zero');
    expect(() => percentage('change', 0, 5)).toThrow('A change from 0');
  });
});

describe('unit converters', () => {
  it('use exact definitions', () => {
    expect(value(convertLinear(WEIGHT_UNITS, 1, 'lb'), 'Kilograms')).toBe('0.45359237 kg');
    expect(value(convertLinear(WEIGHT_UNITS, 1, 'st'), 'Pounds')).toBe('14 lb');
    expect(value(convertLinear(VOLUME_UNITS, 1, 'US gal'), 'US fluid ounces')).toBe('128 US fl oz');
    expect(value(convertLinear(VOLUME_UNITS, 1, 'imp gal'), 'Imperial pints')).toBe('8 imp pt');
    expect(value(convertLinear(VOLUME_UNITS, 1, 'cup'), 'US tablespoons')).toBe('16 tbsp');
    expect(value(convertLinear(AREA_UNITS, 1, 'ac'), 'Square feet')).toBe('43,560 ft²');
    expect(value(convertLinear(AREA_UNITS, 1, 'mi²'), 'Acres')).toBe('640 ac');
    expect(value(convertLinear(SPEED_UNITS, 100, 'km/h'), 'Metres per second')).toBe('27.7777777778 m/s');
    expect(value(convertLinear(SPEED_UNITS, 1, 'kn'), 'Kilometres per hour')).toBe('1.852 km/h');
  });

  it('distinguish SI and binary data sizes', () => {
    expect(value(convertLinear(DATA_UNITS, 500, 'GB'), 'Gibibytes')).toBe('465.661287308 GiB');
    expect(value(convertLinear(DATA_UNITS, 1, 'MiB'), 'Bytes')).toBe('1,048,576 B');
    expect(value(convertLinear(DATA_UNITS, 1, 'B'), 'Bits')).toBe('8 bit');
  });

  it('convert temperatures with offsets', () => {
    expect(value(convertTemperature(100, 'C'), 'Fahrenheit')).toBe('212 °F');
    expect(value(convertTemperature(-40, 'F'), 'Celsius')).toBe('-40 °C');
    expect(value(convertTemperature(0, 'K'), 'Celsius')).toBe('-273.15 °C');
    expect(value(convertTemperature(-459.67, 'F'), 'Kelvin')).toBe('0 K');
    expect(value(convertTemperature(98.6, 'F'), 'Celsius')).toBe('37 °C');
  });

  it('reject temperatures below absolute zero', () => {
    expect(() => convertTemperature(-300, 'C')).toThrow('below absolute zero');
    expect(() => convertTemperature(-1, 'K')).toThrow('below absolute zero');
  });
});
