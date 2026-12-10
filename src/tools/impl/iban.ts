// IBAN checking, as ISO 13616 and the SWIFT IBAN Registry define it: the country's length and
// format, the two check digits (ISO 7064 MOD 97-10), and, for 15 countries, the national check
// digits inside the account number.
import { tm, tmn, codeLanguage } from '../../i18n/messages';
import { ToolError, type SummaryItem } from '../../core/types';

/**
 * One entry per IBAN country in the SWIFT IBAN Registry (89 entries, as of its November 2026
 * release), taken from the copy that schwifty (MIT) keeps generated from it. Each entry reads:
 * country, the BBAN's format (n digits, a capital letters, c letters or digits, with lengths),
 * whether it is in SEPA, then the positions in the BBAN of the bank code, branch code, account
 * number and national check digits (start-end, empty if there is none).
 *
 * Territories that use another country's IBANs are not entries of their own: Åland uses FI;
 * Guernsey, Jersey and the Isle of Man use GB; the French overseas departments and territories
 * use FR. Where ibantools (a second copy of the registry) allows other characters at a place
 * (GE, IE, PK, PS, TR, VG), both are allowed, so that a real IBAN is never refused for its
 * format; the check digits still catch mistypes.
 */
const REGISTRY = [
  'AD4n4n12c 1 0-4 4-8 8-20', 'AE3n16n 0 0-3  3-19', 'AL8n16c 0 0-3 3-7 8-24 7-8', 'AT5n11n 1 0-5  5-16',
  'AZ4a20c 0 0-4  4-24', 'BA3n3n8n2n 0 0-3 3-6 6-14 14-16', 'BE3n7n2n 1 0-3  3-10 10-12', 'BG4a4n2n8c 1 0-4 4-8 10-18',
  'BH4a14c 0 0-4  4-18', 'BI5n5n11n2n 0 0-5 5-10 10-21 21-23', 'BR8c5n10n1c1c 0 0-8 8-13 13-23', 'BY4c4n16c 0 0-4  4-24',
  'CH5n12c 1 0-5  5-17', 'CR4n14n 0 0-4  4-18', 'CY3n5n16c 1 0-3 3-8 8-24', 'CZ4n16n 1 0-4 4-10 10-20',
  'DE8n10n 1 0-8  8-18', 'DJ5n5n11n2n 0 0-5 5-10 10-21 21-23', 'DK4n9n1n 1 0-4  4-14', 'DO4c20n 0 0-4  4-24',
  'EE2n14n 1 0-2 2-4 4-15 15-16', 'EG4n4n17n 0 0-4 4-8 8-25', 'ES4n4n1n1n10n 1 0-4 4-8 10-20 8-10', 'FI3n11n 1 0-3  3-13 13-14',
  'FK2a12n 0 0-2  2-14', 'FO4n9n1n 0 0-4  4-13 13-14', 'FR5n5n11c2n 1 0-5 5-10 10-21 21-23', 'GB4a6n8n 1 0-4 4-10 10-18',
  'GE2c16n 0 0-2  2-18', 'GI4a15c 1 0-4  4-19', 'GL4n9n1n 0 0-4  4-13 13-14', 'GR3n4n16c 1 0-3 3-7 7-23',
  'GT4c20c 0 0-4  8-24', 'HN4a20n 0 0-4  4-24', 'HR7n10n 1 0-7  7-17', 'HU3n4n1n15n1n 1 0-3 3-7 7-23 23-24',
  'IE4c6n8n 1 0-4 4-10 10-18', 'IL3n3n13n 0 0-3 3-6 6-19', 'IQ4a3n12n 0 0-4 4-7 7-19', 'IS4n2n6n10n 1 0-2 2-4 6-12',
  'IT1a5n5n12c 1 1-6 6-11 11-23 0-1', 'JO4a4n18c 0 0-4 4-8 8-26', 'KW4a22c 0 0-4  4-26', 'KZ3n13c 0 0-3  3-16',
  'LB4n20c 0 0-4  4-24', 'LC4a24c 0 0-4  4-28', 'LI5n12c 1 0-5  5-17', 'LT5n11n 1 0-5  5-16',
  'LU3n13c 1 0-3  3-16', 'LV4a13c 1 0-4  4-17', 'LY3n3n15n 0 0-3 3-6 6-21', 'MC5n5n11c2n 1 0-5 5-10 10-21 21-23',
  'MD2c18c 0 0-2  2-20', 'ME3n13n2n 0 0-3  3-16 16-18', 'MK3n10c2n 0 0-3  3-13 13-15', 'MN4n12n 0 0-4  4-16',
  'MR5n5n11n2n 0 0-5 5-10 10-21 21-23', 'MT4a5n18c 1 0-4 4-9 9-27', 'MU4a2n2n12n3n3a 0 0-6 6-8 8-20', 'NI4a20n 0 0-4  4-24',
  'NL4a10n 1 0-4  4-14', 'NO4n6n1n 1 0-4  4-10 10-11', 'OM3n16c 0 0-3  3-19', 'PK4c16c 0 0-4  4-20',
  'PL8n16n 1 0-8  8-24 7-8', 'PS4c21c 0 0-4  4-25', 'PT4n4n11n2n 1 0-4 4-8 8-19 19-21', 'QA4a21c 0 0-4  4-25',
  'RO4a16c 1 0-4  4-20', 'RS3n13n2n 0 0-3  3-16 16-18', 'RU9n5n15c 0 0-9 9-14 14-29', 'SA2n18c 0 0-2  2-20',
  'SC4a2n2n16n3a 0 0-6 6-8 8-24', 'SD2n12n 0 0-2  2-14', 'SE3n16n1n 1 0-3  3-19 19-20', 'SI5n8n2n 1 0-2 2-5 5-13 13-15',
  'SK4n6n10n 1 0-4 4-10 10-20', 'SM1a5n5n12c 1 1-6 6-11 11-23 0-1', 'SO4n3n12n 0 0-4 4-7 7-19', 'ST4n4n11n2n 0 0-4 4-8 8-21',
  'SV4a20n 0 0-4  4-24', 'TL3n14n2n 0 0-3  3-17 17-19', 'TN2n3n13n2n 0 0-2 2-5 5-18 18-20', 'TR5n17c 0 0-5  6-22',
  'UA6n19c 0 0-6  6-25', 'VA3n15n 1 0-3  3-18', 'VG4c16n 0 0-4  4-20', 'XK4n10n2n 0 0-2 2-4 4-14 14-16',
  'YE4a4n18c 0 0-4 4-8 8-26',
];

interface Country {
  code: string;
  /** For each BBAN position: 'n', 'a' or 'c'. */
  format: string;
  sepa: boolean;
  bank?: [number, number];
  branch?: [number, number];
  account?: [number, number];
  national?: [number, number];
}

let countries: Map<string, Country> | null = null;
const range = (s: string | undefined): [number, number] | undefined => {
  if (!s) return undefined;
  const [a, b] = s.split('-').map(Number);
  return [a!, b!];
};
export function registry(): Map<string, Country> {
  if (countries) return countries;
  countries = new Map();
  for (const row of REGISTRY) {
    const [head, sepa, bank, branch, account, national] = row.split(' ');
    const code = head!.slice(0, 2);
    const format = head!.slice(2).replace(/(\d+)([nac])/g, (_, n: string, k: string) => k.repeat(Number(n)));
    countries.set(code, { code, format, sepa: sepa === '1', bank: range(bank), branch: range(branch), account: range(account), national: range(national) });
  }
  return countries;
}

/** Same-country territories, so the error can say which code to use. */
const USES: Record<string, string> = {
  AX: 'FI', GG: 'GB', IM: 'GB', JE: 'GB',
  BL: 'FR', GF: 'FR', GP: 'FR', MF: 'FR', MQ: 'FR', NC: 'FR', PF: 'FR', PM: 'FR', RE: 'FR', TF: 'FR', WF: 'FR', YT: 'FR',
};

// ---------------------------------------------------------------------------
// Check digits
// ---------------------------------------------------------------------------

/** The remainder of a string of letters and digits mod 97, letters counting A = 10 … Z = 35 (ISO 7064). */
function mod97(s: string): number {
  let r = 0;
  for (const c of s) {
    const v = parseInt(c, 36);
    r = v < 10 ? (r * 10 + v) % 97 : (r * 100 + v) % 97;
  }
  return r;
}

/** The IBAN's check digits as they should be: 98 minus the remainder, so always 02 to 98. */
export function ibanCheckDigits(country: string, bban: string): string {
  return String(98 - mod97(bban + country + '00')).padStart(2, '0');
}

const digitsOnly = (s: string) => /^[0-9]+$/.test(s);
const weighted = (s: string, weights: number[]) => [...s].reduce((sum, c, i) => sum + Number(c) * weights[i % weights.length]!, 0);
/** ISO 7064 MOD 97-10 over the BBAN before the check digits, with letters as in IBANs. */
const iso7064 = (body: string, check: string) => String(98 - ((mod97(body) * 100) % 97)).padStart(2, '0') === check;
const FRENCH_LETTERS = '12345678912345678923456789';
const frenchDigits = (s: string) => s.replace(/[A-Z]/g, (c) => FRENCH_LETTERS[c.charCodeAt(0) - 65]!);
const spanish = (s: string) => {
  const d = 11 - (weighted(s, [1, 2, 4, 8, 5, 10, 9, 7, 3, 6]) % 11);
  return d === 11 ? 0 : d === 10 ? 1 : d;
};

/**
 * The national check digits, for the countries where their rule is published and two independent
 * implementations (schwifty and ibantools) agree on it, apart from cases where one of them
 * departs from the published rule (see src/tools/iban.test.ts). Returns null for other countries.
 */
export function nationalCheck(country: string, bban: string): boolean | null {
  switch (country) {
    case 'BE':
      // The first ten digits mod 97, with 97 for a remainder of 0.
      return digitsOnly(bban) && String(Number(bban.slice(0, 10)) % 97 || 97).padStart(2, '0') === bban.slice(10);
    case 'BA':
    case 'ME':
    case 'MK':
    case 'PT':
    case 'RS':
    case 'SI':
      return iso7064(bban.slice(0, -2), bban.slice(-2));
    case 'CZ':
    case 'SK':
      // The account's prefix and its number must each weigh to a multiple of 11.
      return digitsOnly(bban) && weighted(bban.slice(4, 10), [10, 5, 8, 4, 2, 1]) % 11 === 0 && weighted(bban.slice(10), [6, 3, 7, 9, 10, 5, 8, 4, 2, 1]) % 11 === 0;
    case 'EE': {
      // Weights 7, 3, 1 from the right, over the branch and account number.
      const body = [...bban.slice(2, 15)].reverse().join('');
      const r = weighted(body, [7, 3, 1]) % 10;
      return digitsOnly(bban) && String(r === 0 ? 0 : 10 - r) === bban[15];
    }
    case 'ES':
      return digitsOnly(bban) && `${spanish('00' + bban.slice(0, 8))}${spanish(bban.slice(10))}` === bban.slice(8, 10);
    case 'FR':
    case 'MC': {
      // The RIB key: letters in the account number count as digits (A and J as 1, and so on).
      const n = (s: string) => BigInt(frenchDigits(s));
      const key = 97n - ((89n * n(bban.slice(0, 5)) + 15n * n(bban.slice(5, 10)) + 3n * n(bban.slice(10, 21))) % 97n);
      return String(key).padStart(2, '0') === bban.slice(21);
    }
    case 'NO': {
      const r = weighted(bban.slice(0, 10), [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]) % 11;
      return digitsOnly(bban) && r !== 1 && String(r === 0 ? 0 : 11 - r) === bban[10];
    }
    case 'PL': {
      // The bank's sort code ends with a check digit over its first seven digits.
      const r = weighted(bban.slice(0, 7), [3, 9, 7, 1]) % 10;
      return digitsOnly(bban) && String(r === 0 ? 0 : 10 - r) === bban[7];
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// The tool
// ---------------------------------------------------------------------------

export interface IbanOptions {
  national: boolean;
}

/** In groups of four, as IBANs are printed. */
export const printFormat = (iban: string) => iban.replace(/(.{4})(?=.)/g, '$1 ');

const countryName = (code: string) => {
  try {
    const lang = codeLanguage().lang;
    return new Intl.DisplayNames([lang === 'en-XA' ? 'en' : lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

interface Checked {
  /** As typed, without spaces or an "IBAN" label in front. */
  iban: string;
  country?: Country;
  /** The first problem, if any. */
  problem?: string;
  /** Problems a reader would want even when the IBAN is valid. */
  warning?: string;
  lengthOk: boolean;
  formatOk: boolean;
  checkOk: boolean;
  national: boolean | null;
}

const KIND_WORDS = () => ({
  n: tm('tools.code.iban.aDigit', 'a digit'),
  a: tm('tools.code.iban.aLetter', 'a capital letter'),
  c: tm('tools.code.iban.aLetterOrDigit', 'a letter or a digit'),
});

function check(line: string, options: IbanOptions): Checked {
  const typed = line.trim().replace(/^IBAN[\s:]*/i, '');
  const compact = typed.replace(/\s+/g, '');
  const iban = compact.toUpperCase();
  const out: Checked = { iban, lengthOk: false, formatOk: false, checkOk: false, national: null };
  if (compact !== iban) out.warning = tm('tools.code.iban.lowerCase', 'Written in lower case: IBANs are written in capitals, and some systems refuse lower case.');
  const bad = [...iban].find((c) => !/[A-Z0-9]/.test(c));
  if (bad !== undefined) {
    out.problem = tm('tools.code.iban.badCharacter', 'IBANs have only letters and digits, not “{{char}}”.', { char: bad });
    return out;
  }
  const code = iban.slice(0, 2);
  out.country = registry().get(code);
  if (!/^[A-Z]{2}/.test(iban)) {
    out.problem = tm('tools.code.iban.noCountry', 'An IBAN starts with a two-letter country code, such as DE or FR.');
    return out;
  }
  if (!out.country) {
    out.problem = USES[code]
      ? tm('tools.code.iban.usesOther', 'IBANs for {{place}} start with {{code}}, not {{given}}.', { place: countryName(code), code: USES[code], given: code })
      : tm('tools.code.iban.unknownCountry', '{{code}} is not a country in the IBAN registry.', { code });
    return out;
  }
  const want = out.country.format.length + 4;
  out.lengthOk = iban.length === want;
  const bban = iban.slice(4);
  if (!out.lengthOk) {
    out.problem = tmn('tools.code.iban.wrongLength', 'IBANs starting with {{code}} have {{count}} character; this one has {{given}}.', 'IBANs starting with {{code}} have {{count}} characters; this one has {{given}}.', want, { code, given: iban.length });
    return out;
  }
  const words = KIND_WORDS();
  for (let i = 0; i < bban.length; i++) {
    const kind = out.country.format[i] as 'n' | 'a' | 'c';
    const c = bban[i]!;
    const ok = kind === 'n' ? /[0-9]/.test(c) : kind === 'a' ? /[A-Z]/.test(c) : true;
    if (!ok) {
      out.problem = tm('tools.code.iban.wrongKind', 'Character {{position}} should be {{kind}}, not “{{char}}”.', { position: i + 5, kind: words[kind], char: c });
      return out;
    }
  }
  out.formatOk = true;
  if (!/^[0-9]{2}$/.test(iban.slice(2, 4))) {
    out.problem = tm('tools.code.iban.checkNotDigits', 'Characters 3 and 4 are the check digits, and should be digits.');
    return out;
  }
  // 00, 01 and 99 leave the same remainder as 97, 98 and 02, but are never issued (ISO 13616).
  out.checkOk = !['00', '01', '99'].includes(iban.slice(2, 4)) && mod97(bban + iban.slice(0, 4)) === 1;
  if (!out.checkOk) {
    out.problem = ['00', '01', '99'].includes(iban.slice(2, 4))
      ? tm('tools.code.iban.checkImpossible', 'The check digits are never {{digits}}: they are always between 02 and 98.', { digits: iban.slice(2, 4) })
      : tm('tools.code.iban.checkWrong', 'The check digits don’t match: a character is probably mistyped, or two are swapped.');
    return out;
  }
  if (options.national) {
    out.national = nationalCheck(code, bban);
    if (out.national === false) out.problem = tm('tools.code.iban.nationalWrong', 'The IBAN’s check digits match, but the national check digits in the account number don’t: the IBAN was probably made from a mistyped account number.');
  }
  return out;
}

const part = (bban: string, at: [number, number] | undefined) => (at ? bban.slice(at[0], at[1]) : '');

/** Checks one IBAN, or each line of a list. */
export function checkIbans(input: string, options: IbanOptions): SummaryItem[] {
  const lines = input.split(/\r\n?|\n/).map((text, i) => ({ text, line: i + 1 })).filter((l) => l.text.trim() !== '');
  if (lines.length === 0) throw new ToolError(tm('tools.code.iban.enterSome', 'Enter an IBAN, or a list of IBANs, one per line.'));
  if (lines.length > 1) {
    return lines.map(({ text, line }) => {
      const c = check(text, options);
      return {
        label: tm('tools.code.iban.line', 'Line {{line}}', { line }),
        value: c.formatOk ? printFormat(c.iban) : text.trim(),
        code: true,
        note: c.problem ?? c.warning ?? tm('tools.code.iban.valid', 'Valid'),
        tone: c.problem ? 'fail' : c.warning ? 'warn' : 'pass',
      };
    });
  }
  const c = check(lines[0]!.text, options);
  const items: SummaryItem[] = [];
  const pass = tm('tools.code.iban.correct', 'Correct');
  items.push({
    label: tm('tools.code.iban.iban', 'IBAN'),
    value: c.formatOk ? printFormat(c.iban) : lines[0]!.text.trim(),
    code: true,
    note: c.problem ? tm('tools.code.iban.notValid', 'Not valid') : tm('tools.code.iban.valid', 'Valid'),
    tone: c.problem ? 'fail' : 'pass',
  });
  if (c.problem) items.push({ label: tm('tools.code.iban.problem', 'Problem'), value: c.problem, prose: true, tone: 'fail' });
  if (c.warning) items.push({ label: tm('tools.code.iban.warning', 'Warning'), value: c.warning, prose: true, tone: 'warn' });
  if (c.country) {
    const code = c.country.code;
    items.push({ label: tm('tools.code.iban.country', 'Country'), value: `${countryName(code)} (${code})` });
    if (c.formatOk) {
      const bban = c.iban.slice(4);
      items.push({ label: tm('tools.code.iban.checkDigits', 'Check digits'), value: c.iban.slice(2, 4), note: c.checkOk ? pass : tm('tools.code.iban.wrong', 'Wrong'), tone: c.checkOk ? 'pass' : 'fail' });
      const bank = part(bban, c.country.bank);
      const branch = part(bban, c.country.branch);
      const account = part(bban, c.country.account);
      if (bank) items.push({ label: tm('tools.code.iban.bankCode', 'Bank code'), value: bank });
      if (branch) items.push({ label: tm('tools.code.iban.branchCode', 'Branch code'), value: branch });
      if (account) items.push({ label: tm('tools.code.iban.accountNumber', 'Account number'), value: account });
      const national = part(bban, c.country.national);
      if (c.national !== null) {
        items.push({
          label: tm('tools.code.iban.nationalCheck', 'National check digits'),
          value: national || tm('tools.code.iban.inAccountNumber', 'In the account number'),
          note: c.national ? pass : tm('tools.code.iban.wrong', 'Wrong'),
          tone: c.national ? 'pass' : 'fail',
        });
      } else if (national) {
        items.push({ label: tm('tools.code.iban.nationalCheck', 'National check digits'), value: national, note: tm('tools.code.iban.notChecked', 'Not checked') });
      }
      if ((code === 'CH' || code === 'LI') && /^3[01]/.test(bank)) {
        items.push({ label: tm('tools.code.iban.qrIban', 'QR-IBAN'), value: tm('tools.code.iban.qrIbanText', 'Yes: for Swiss QR-bills that carry a QR reference, and only for them.'), prose: true });
      }
      items.push({ label: tm('tools.code.iban.sepa', 'SEPA'), value: c.country.sepa ? tm('tools.code.iban.yes', 'Yes') : tm('tools.code.iban.no', 'No') });
      items.push({ label: tm('tools.code.iban.electronic', 'Electronic format'), value: c.iban, code: true });
    }
  }
  return items;
}
