import { describe, expect, it } from 'vitest';
import type { SummaryItem } from '../core/types';
import { countrySpecs, isValidIBAN } from 'ibantools';
import { checkIbans, ibanCheckDigits, nationalCheck, printFormat, registry } from './impl/iban';
import { ibanValidator } from './data';
import national from './testdata/iban-national.json';

const rows = (text: string, isNational = true) => checkIbans(text, { national: isNational }).map((i) => [i.label, i.value, i.note ?? null, i.tone ?? null]);
const verdict = (text: string) => ibanValidator.verdict!(checkIbans(text, { national: true }));

/** A deterministic pseudo-random sequence, so failures can be reproduced. */
function random(seed: number) {
  return (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
}
const DIGITS = '0123456789';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

describe('IBAN validator', () => {
  it('shows the parts of a valid IBAN', async () => {
    const out = (await ibanValidator.run(ibanValidator.example!, { national: true }, { signal: new AbortController().signal })) as SummaryItem[];
    expect(out.map((i) => [i.label, i.value, i.note ?? null, i.tone ?? null])).toEqual([
      ['IBAN', 'FR76 3000 6000 0112 3456 7890 189', 'Valid', 'pass'],
      ['Country', 'France (FR)', null, null],
      ['Check digits', '76', 'Correct', 'pass'],
      ['Bank code', '30006', null, null],
      ['Branch code', '00001', null, null],
      ['Account number', '12345678901', null, null],
      ['National check digits', '89', 'Correct', 'pass'],
      ['SEPA', 'Yes', null, null],
      ['Electronic format', 'FR7630006000011234567890189', null, null],
    ]);
    expect(ibanValidator.verdict!(out)).toEqual({ ok: true, text: 'Valid IBAN.' });
  });

  it('accepts the registry’s own examples', () => {
    for (const iban of [
      'GB29 NWBK 6016 1331 9268 19',
      'DE89 3704 0044 0532 0130 00',
      'NL91 ABNA 0417 1643 00',
      'BE68 5390 0754 7034',
      'ES91 2100 0418 4502 0005 1332',
      'IT60 X054 2811 1010 0000 0123 456',
      'NO93 8601 1117 947',
      'PL61 1090 1014 0000 0712 1981 2874',
      'PT50 0002 0123 1234 5678 9015 4',
      'CH93 0076 2011 6238 5295 7',
      'SA03 8000 0000 6080 1016 7519',
      'BR18 0036 0305 0000 1000 9795 493C 1',
      'RU02 0445 2560 0407 0281 0412 3456 7890 1',
      'LC55 HEMM 0001 0001 0012 0012 0002 3015',
    ]) {
      expect(verdict(iban), iban).toEqual({ ok: true, text: 'Valid IBAN.' });
    }
  });

  it('ignores spaces and an “IBAN” label, and warns about lower case', () => {
    expect(verdict('IBAN: GB29NWBK60161331926819')).toEqual({ ok: true, text: 'Valid IBAN.' });
    expect(verdict('  gb29 nwbk 6016 1331 9268 19 ')).toEqual({ ok: true, text: 'Valid IBAN, with a warning below.' });
    expect(rows('gb29nwbk60161331926819')[1]).toEqual(['Warning', 'Written in lower case: IBANs are written in capitals, and some systems refuse lower case.', null, 'warn']);
  });

  it('says what is wrong', () => {
    const problem = (iban: string) => checkIbans(iban, { national: true }).find((i) => i.label === 'Problem')?.value;
    expect(problem('GB29 NWBK 6016 1331 9268 18')).toBe('The check digits don’t match: a character is probably mistyped, or two are swapped.');
    expect(problem('GB29 NWBK 6016 1331 9268 1')).toBe('IBANs starting with GB have 22 characters; this one has 21.');
    expect(problem('GB29 NWBK 6016 1331 9268 19 0')).toBe('IBANs starting with GB have 22 characters; this one has 23.');
    expect(problem('GB29 NWBK 6O16 1331 9268 19')).toBe('Character 10 should be a digit, not “O”.');
    expect(problem('GB29 1WBK 6016 1331 9268 19')).toBe('Character 5 should be a capital letter, not “1”.');
    expect(problem('GB29-NWBK-6016-1331-9268-19')).toBe('IBANs have only letters and digits, not “-”.');
    expect(problem('29GB')).toBe('An IBAN starts with a two-letter country code, such as DE or FR.');
    expect(problem('US12 3456 7890')).toBe('US is not a country in the IBAN registry.');
    expect(problem('JE12 NWBK 6016 1331 9268 19')).toBe('IBANs for Jersey start with GB, not JE.');
    expect(problem('RE76 3000 6000 0112 3456 7890 189')).toBe('IBANs for Réunion start with FR, not RE.');
    expect(problem('GBAB NWBK 6016 1331 9268 19')).toBe('Characters 3 and 4 are the check digits, and should be digits.');
  });

  it('refuses check digits 00, 01 and 99 though the remainder would match', () => {
    // Find a BBAN whose IBAN check digits are 02, 97 or 98: 99, 00 and 01 then also leave remainder 1.
    const next = random(3);
    const seen = new Set<string>();
    for (let k = 0; k < 5000 && seen.size < 3; k++) {
      const bban = Array.from({ length: 18 }, () => DIGITS[next(10)]).join('');
      const digits = ibanCheckDigits('DE', bban);
      const alias = { '02': '99', '97': '00', '98': '01' }[digits];
      if (!alias || seen.has(alias)) continue;
      seen.add(alias);
      expect(verdict('DE' + digits + bban).ok).toBe(true);
      const items = checkIbans('DE' + alias + bban, { national: true });
      expect(items.find((i) => i.label === 'Problem')?.value).toBe(`The check digits are never ${alias}: they are always between 02 and 98.`);
    }
    expect(seen.size).toBe(3);
  });

  it('checks national check digits for the countries it knows, and only when asked', () => {
    // A valid IBAN made from a mistyped Belgian account number.
    const bban = '539007547035';
    const iban = 'BE' + ibanCheckDigits('BE', bban) + bban;
    expect(verdict(iban)).toEqual({ ok: false, text: 'Not a valid IBAN: see below.' });
    expect(rows(iban).find((r) => r[0] === 'National check digits')).toEqual(['National check digits', '35', 'Wrong', 'fail']);
    expect(checkIbans(iban, { national: false }).some((i) => i.tone === 'fail')).toBe(false);
    // Germany's rules differ from bank to bank: its check digits are shown as not checked, if it had any.
    expect(nationalCheck('DE', '370400440532013000')).toBe(null);
    expect(rows('AL47 2121 1009 0000 0002 3569 8741').find((r) => r[0] === 'National check digits')).toEqual(['National check digits', '9', 'Not checked', null]);
  });

  it('agrees with schwifty on national check digits', () => {
    for (const [country, { valid, invalid }] of Object.entries(national as Record<string, { valid: string[]; invalid: string[] }>)) {
      for (const bban of valid) expect(nationalCheck(country, bban), `${country} ${bban}`).toBe(true);
      for (const bban of invalid) expect(nationalCheck(country, bban), `${country} ${bban}`).toBe(false);
    }
  });

  it('agrees with ibantools on national check digits, apart from where ibantools departs from the published rules', () => {
    /** Where ibantools accepts what the published rule refuses, or refuses letters ISO 7064 reads. */
    const ibantoolsDiffers = (country: string, bban: string) => {
      const last = bban.slice(-2);
      if (country === 'FR' || country === 'MC') return ['00', '98', '99'].includes(last); // a RIB key is 01 to 97
      if (['BA', 'ME', 'MK', 'PT', 'RS', 'SI'].includes(country)) return ['00', '01', '99'].includes(last) || /[A-Z]/.test(bban); // MOD 97-10 gives 02 to 98
      if (country === 'CZ' || country === 'SK') return true; // ibantools allows a remainder of 1, which no check digit can fix; compared below
      return false;
    };
    const next = random(11);
    for (const country of ['BE', 'BA', 'ME', 'MK', 'PT', 'RS', 'SI', 'CZ', 'SK', 'EE', 'ES', 'FR', 'MC', 'NO', 'PL']) {
      const spec = registry().get(country)!;
      let agreed = 0;
      for (let k = 0; k < 400; k++) {
        const bban = [...spec.format].map((kind) => (kind === 'a' ? LETTERS[next(26)] : kind === 'c' && k % 4 === 0 ? (DIGITS + LETTERS)[next(36)] : DIGITS[next(10)])).join('');
        // Half the time, fix the national check digits so that both sides see valid numbers too.
        const tries = spec.national && k % 2 === 0 ? 100 : 1;
        for (let d = 0; d < tries; d++) {
          let b = bban;
          if (tries > 1) {
            const [from, to] = spec.national!;
            b = bban.slice(0, from) + String(d).padStart(2, '0').slice(2 - (to - from)) + bban.slice(to);
          }
          const ours = nationalCheck(country, b);
          const theirs = countrySpecs[country]!.bban_validation_func!(b);
          if (ours !== theirs) {
            expect(ibantoolsDiffers(country, b), `${country} ${b}: ours ${ours}, ibantools ${theirs}`).toBe(true);
            if (country === 'CZ' || country === 'SK') expect(ours).toBe(false);
          } else agreed++;
        }
      }
      expect(agreed, country).toBeGreaterThan(300);
    }
  });

  it('agrees with ibantools on every registry country’s length, format and check digits', () => {
    const next = random(5);
    /** Places where the two copies of the registry differ, and the tool allows both. */
    const widened = new Set(['BR', 'BY', 'DO', 'GE', 'IE', 'PK', 'PS', 'TR', 'VG']);
    for (const [country, spec] of registry()) {
      const theirs = countrySpecs[country]!;
      expect(theirs.chars, country).toBe(spec.format.length + 4);
      const regexp = new RegExp(theirs.bban_regexp!.replace(/^\^?A-Z\]/, '[A-Z]').replace(/\{(\d+)$/, '{$1}$'));
      for (let k = 0; k < 40; k++) {
        const bban = [...spec.format].map((kind) => (kind === 'n' ? DIGITS[next(10)] : kind === 'a' ? LETTERS[next(26)] : (DIGITS + LETTERS)[next(36)])).join('');
        if (!regexp.test(bban)) {
          expect(widened.has(country), `${country} ${bban} does not match ibantools' ${theirs.bban_regexp}`).toBe(true);
          continue;
        }
        const iban = country + ibanCheckDigits(country, bban) + bban;
        const ours = checkIbans(iban, { national: false }).every((i) => i.tone !== 'fail');
        expect(ours, iban).toBe(true);
        // ibantools also checks national digits, which a random account number rarely has right.
        if (!theirs.bban_validation_func) expect(isValidIBAN(iban), iban).toBe(true);
        // One changed character is always caught.
        const at = 4 + next(bban.length);
        const swapped = iban.slice(0, at) + (iban[at] === '7' ? '8' : /[0-9]/.test(iban[at]!) ? '7' : iban[at] === 'Q' ? 'R' : 'Q') + iban.slice(at + 1);
        expect(checkIbans(swapped, { national: false }).some((i) => i.tone === 'fail'), swapped).toBe(true);
      }
    }
    expect(registry().size).toBe(89);
  });

  it('checks a list, one IBAN per line', () => {
    const list = 'GB29 NWBK 6016 1331 9268 19\n\nDE89 3704 0044 0532 0130 01\nde89370400440532013000\n';
    expect(rows(list)).toEqual([
      ['Line 1', 'GB29 NWBK 6016 1331 9268 19', 'Valid', 'pass'],
      ['Line 3', 'DE89 3704 0044 0532 0130 01', 'The check digits don’t match: a character is probably mistyped, or two are swapped.', 'fail'],
      ['Line 4', 'DE89 3704 0044 0532 0130 00', 'Written in lower case: IBANs are written in capitals, and some systems refuse lower case.', 'warn'],
    ]);
    expect(verdict(list)).toEqual({ ok: false, text: '1 of 3 IBANs is not valid.' });
    expect(verdict('GB29 NWBK 6016 1331 9268 19\nDE89 3704 0044 0532 0130 00')).toEqual({ ok: true, text: 'All 2 IBANs are valid.' });
  });

  it('marks Swiss QR-IBANs', () => {
    const bban = '31999123000889012';
    expect(rows('CH' + ibanCheckDigits('CH', bban) + bban).find((r) => r[0] === 'QR-IBAN')).toEqual(['QR-IBAN', 'Yes: for Swiss QR-bills that carry a QR reference, and only for them.', null, null]);
    expect(rows('CH93 0076 2011 6238 5295 7').some((r) => r[0] === 'QR-IBAN')).toBe(false);
  });

  it('prints in groups of four and asks for input', () => {
    expect(printFormat('NO9386011117947')).toBe('NO93 8601 1117 947');
    expect(() => checkIbans(' \n ', { national: true })).toThrow('Enter an IBAN, or a list of IBANs, one per line.');
  });
});
