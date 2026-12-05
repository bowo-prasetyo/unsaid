import { tm } from '../i18n/messages';
/**
 * Reading a number typed into a setting.
 *
 * People write numbers with their own separators: 1,234.5 in English,
 * 1.234,5 or 1 234,5 in much of Europe. Stripping every comma, as a plain
 * parser does, silently turns "1,5" into 15. Instead, separators are read
 * only where their meaning is clear, and the result says how the text was
 * read whenever a separator was involved:
 *
 * - A dot on its own is a decimal point (1.5, 1.234), as in the results.
 * - A comma followed by anything but exactly three digits is a decimal
 *   comma (1,5 → 1.5; 0,250 → 0.25), because thousands come in threes.
 * - Commas, dots or spaces between groups of three digits are thousands
 *   separators when the other mark is the decimal (1,234.5; 1.234,5;
 *   1 234,5) or when there are several (1,234,567; 1.234.567).
 * - "1,234" could be either. It is read as 1234, the way the results are
 *   written, and the note says how to write the decimal instead.
 */

export interface ReadNumber {
  /** The number, or NaN when the text is not one. */
  value: number;
  /** How the text was read, when it used separators, for example "Read as 1.5." */
  note?: string;
}

/** Spaces used between thousands: space, no-break space, narrow no-break space, thin space. */
const SPACE = '[ \\u00a0\\u202f\\u2009]';
/** Groups of three after a first group of one to three digits that does not start with 0. */
const grouped = (sep: string) => new RegExp(`^[1-9]\\d{0,2}(?:${sep}\\d{3})+$`);
const COMMAS = grouped(',');
const DOTS = grouped('\\.');
const SPACES = grouped(SPACE);
const PLAIN = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

export function readNumber(text: string): ReadNumber {
  const trimmed = text.trim();
  // "−" (U+2212) is the typographic minus sign, as pasted from documents.
  const signMatch = /^[+\-−]/.exec(trimmed);
  const negative = signMatch !== null && signMatch[0] !== '+';
  const body = signMatch ? trimmed.slice(1).trimStart() : trimmed;
  if (body === '') return { value: NaN };

  if (PLAIN.test(body)) return { value: (negative ? -1 : 1) * Number(body) };

  const make = (integer: string, fraction: string | undefined, note?: string): ReadNumber => {
    const digits = `${integer.replace(/\D/g, '')}${fraction ? `.${fraction}` : ''}`;
    const value = (negative ? -1 : 1) * Number(digits);
    const shown = `${negative ? '-' : ''}${digits}`;
    return { value, note: note ? `${tm('tools.code.number.readAs', 'Read as {{shown}}.', { shown })} ${note}` : tm('tools.code.number.readAs', 'Read as {{shown}}.', { shown }) };
  };

  // English style: thousands separated by commas or spaces, an optional decimal point.
  const english = /^([^.]+)(?:\.(\d+))?$/.exec(body);
  if (english && (COMMAS.test(english[1]!) || SPACES.test(english[1]!))) {
    const [, integer, fraction] = english;
    const ambiguous = fraction === undefined && /^\d{1,3},\d{3}$/.test(integer!);
    return make(integer!, fraction, ambiguous ? tm('tools.code.number.forDecimal', 'For a decimal, type {{decimal}}.', { decimal: integer!.replace(',', '.') }) : undefined);
  }

  // European style: a decimal comma, with thousands separated by dots or spaces (or not at all).
  const european = /^([^,]*),(\d+)$/.exec(body);
  if (european) {
    const [, integer, fraction] = european;
    if (/^\d*$/.test(integer!) || DOTS.test(integer!) || SPACES.test(integer!)) return make(integer! || '0', fraction);
  }

  // Several dots between groups of three, and no decimal part: 1.234.567.
  if (DOTS.test(body) && body.split('.').length > 2) return make(body, undefined);

  return { value: NaN };
}
