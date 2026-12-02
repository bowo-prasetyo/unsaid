import { describe, expect, it } from 'vitest';
import { contrastChecker, contrastRatio, parseHex } from './color';
import { passwordGenerator } from './security';
import { randomIndex } from './lib/random';
import { generatePassword, hashText } from './impl/security';
import { convertLinear, LENGTH_UNITS } from './units';

const convertLength = (v: number, from: string) => convertLinear(LENGTH_UNITS, v, from);

describe('hash generator', () => {
  it('matches known SHA vectors', async () => {
    expect(await hashText('abc', 'SHA-256', 'hex')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await hashText('abc', 'SHA-1', 'hex')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(await hashText('', 'SHA-256', 'base64')).toBe('47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=');
  });
});

describe('password generator', () => {
  const params = { length: 24, lower: true, upper: true, digits: true, symbols: false, avoidAmbiguous: true };

  it('uses only and every chosen set', () => {
    for (let i = 0; i < 50; i++) {
      const p = generatePassword(params);
      expect(p).toHaveLength(24);
      expect(p).toMatch(/^[a-zA-Z0-9]+$/);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[0-9]/);
      expect(p).not.toMatch(/[Il1O0o]/);
    }
  });

  it('rejects impossible settings', () => {
    expect(() => generatePassword({ ...params, lower: false, upper: false, digits: false })).toThrow('at least one kind');
    expect(() => generatePassword({ ...params, length: 2 })).toThrow('at least 3 characters');
  });

  it('rejects random values that would bias the result', () => {
    // n = 3: 2^32 is not a multiple of 3, so the top value must be rejected.
    const values = [0xffffffff, 7];
    expect(randomIndex(3, (buf) => ((buf[0] = values.shift()!), buf))).toBe(7 % 3);
  });

  it('describes entropy', () => {
    expect(passwordGenerator.hint?.({ ...params, avoidAmbiguous: false, length: 20 })).toBe('About 119 bits of entropy: very strong.');
  });
});

describe('contrast checker', () => {
  it('computes WCAG ratios', () => {
    expect(contrastRatio(parseHex('#000'), parseHex('#fff'))).toBeCloseTo(21, 5);
    expect(contrastRatio(parseHex('#767676'), parseHex('#ffffff'))).toBeCloseTo(4.54, 2);
  });

  it('truncates instead of rounding up', async () => {
    // #777 on white is 4.478… : 1, which must not show as 4.48 and must fail AA.
    const out = await contrastChecker.run(null, { foreground: '#777777', background: '#fff' }, { signal: new AbortController().signal });
    expect(out).toContainEqual({ label: 'Contrast ratio', value: '4.47 : 1' });
    expect(out).toContainEqual(expect.objectContaining({ label: 'AA, normal text', note: 'Fail' }));
  });
});

describe('length converter', () => {
  it('uses exact factors without floating point noise', () => {
    const out = convertLength(1, 'in');
    expect(out).toContainEqual({ label: 'Centimetres', value: '2.54 cm' });
    expect(convertLength(1, 'mi')).toContainEqual({ label: 'Feet', value: '5,280 ft' });
    expect(convertLength(0.1 + 0.2, 'm')).toContainEqual({ label: 'Metres', value: '0.3 m' });
  });
});
