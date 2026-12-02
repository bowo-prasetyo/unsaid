import { describe, expect, it } from 'vitest';
import type { AnyTool, NumberParam } from '../../core/types';
import { areaConverter, dataSizeConverter, durationConverter, energyConverter, lengthConverter, speedConverter, temperatureConverter, volumeConverter, weightConverter } from '../units';

/** The Value field's reader of a converter, with From set. */
const reader = (tool: AnyTool, from: string) => (text: string) => (tool.params.find((p) => p.key === 'value') as NumberParam).read!(text, { value: 0, from });
const value = (r: ReturnType<ReturnType<typeof reader>>) => (r && 'value' in r ? r.value : NaN);

describe('values typed with their units', () => {
  it('convert into the From unit, and say how they were read', () => {
    const toMetres = reader(lengthConverter, 'm');
    expect(toMetres('5 ft')).toEqual({ value: expect.closeTo(1.524, 12), note: 'Read as 5 ft = 1.524 m.' });
    expect(toMetres('2 m')).toEqual({ value: 2, note: 'Read as 2 m.' });
    expect(value(toMetres('30cm'))).toBeCloseTo(0.3, 12);
    expect(value(toMetres('1,5 km'))).toBeCloseTo(1500, 9);
  });

  it('add up compound values, including the way heights are written', () => {
    const toInches = reader(lengthConverter, 'in');
    for (const text of ['5 ft 3 in', "5'3\"", '5′3″', "5' 3", '5 feet 3 inches', '5ft3in', '5 foot 3']) expect(value(toInches(text)), text).toBeCloseTo(63, 9);
    expect(toInches("5'3\"")).toMatchObject({ note: 'Read as 5 ft 3 in = 63 in.' });
    expect(value(reader(weightConverter, 'oz')('1 lb 4 oz'))).toBeCloseTo(20, 9);
    expect(value(reader(durationConverter, 'min')('1 h 30 min'))).toBeCloseTo(90, 9);
    expect(value(reader(durationConverter, 'min')('1 h 30'))).toBeCloseTo(90, 9);
    expect(value(toInches('-5 ft 3 in'))).toBeCloseTo(-63, 9);
  });

  it('know units by symbol, by name in any case, and by common spellings', () => {
    expect(value(reader(lengthConverter, 'm')('3 Metres'))).toBe(3);
    expect(value(reader(lengthConverter, 'm')('3 meters'))).toBe(3);
    expect(value(reader(lengthConverter, 'km')('1 nautical mile'))).toBeCloseTo(1.852, 12);
    expect(value(reader(weightConverter, 'kg')('10 lbs'))).toBeCloseTo(4.5359237, 12);
    expect(value(reader(volumeConverter, 'ml')('2 cups'))).toBeCloseTo(473.176473, 9);
    expect(value(reader(volumeConverter, 'l')('1 m3'))).toBeCloseTo(1000, 9);
    expect(value(reader(areaConverter, 'm²')('1,200 sq ft'))).toBeCloseTo(111.483648, 9);
    expect(value(reader(areaConverter, 'm²')('10 ft^2'))).toBeCloseTo(0.9290304, 12);
    expect(value(reader(speedConverter, 'km/h')('60 mph'))).toBeCloseTo(96.56064, 9);
    expect(value(reader(speedConverter, 'm/s')('36 kph'))).toBeCloseTo(10, 9);
    expect(value(reader(energyConverter, 'kJ')('250 kcal'))).toBeCloseTo(1046, 9);
    expect(value(reader(energyConverter, 'kJ')('1 Cal'))).toBeCloseTo(4.184, 12);
  });

  it('keep symbols that differ only in letter case apart', () => {
    const toBytes = reader(dataSizeConverter, 'B');
    expect(value(toBytes('1 MB'))).toBe(1e6);
    expect(value(toBytes('1 MiB'))).toBe(1024 ** 2);
    expect(value(toBytes('8 b'))).toBe(1); // b is a bit, B a byte
    expect(value(toBytes('1 mb'))).toBe(1e6); // unambiguous in any case
  });

  it('read temperatures through their zero points', () => {
    const toC = reader(temperatureConverter, 'C');
    expect(toC('98.6 °F')).toEqual({ value: expect.closeTo(37, 9), note: expect.stringMatching(/^Read as 98\.6 °F = 37 °C\.$/) });
    for (const text of ['-40 F', '-40°F', '−40 ºF', '-40 fahrenheit', '-40 ℉']) expect(value(toC(text)), text).toBeCloseTo(-40, 9);
    expect(value(toC('0 K'))).toBeCloseTo(-273.15, 9);
    expect(value(reader(temperatureConverter, 'F')('100 c'))).toBeCloseTo(212, 9);
    expect(toC('20 C 5 F')).toEqual({ error: expect.stringContaining('one temperature') });
  });

  it('say what is wrong, listing the units they know', () => {
    const toMetres = reader(lengthConverter, 'm');
    expect(toMetres('5 furlongs')).toEqual({ error: 'Unknown unit “furlongs”. Units here: mm, cm, m, km, in, ft, yd, mi, nmi.' });
    expect(toMetres('5 3 m')).toEqual({ error: expect.stringContaining('Write a unit after each number') });
    expect(reader(volumeConverter, 'l')('1 gallon')).toEqual({ error: expect.stringContaining('Unknown unit “gallon”') }); // US or imperial? Not guessed.
  });

  it('leave text that is not a quantity to the plain number reader', () => {
    const toMetres = reader(lengthConverter, 'm');
    for (const text of ['', 'abc', '5', 'ft']) expect(toMetres(text), text).toBeUndefined();
  });
});
