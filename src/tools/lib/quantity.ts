/**
 * Reading a value typed with its unit, such as "5 ft", "5′3″", "1 lb 4 oz",
 * "1 h 30 min" or "98.6 °F", into a number in the converter's From unit.
 *
 * People type quantities the way they write them, so a unit converter that
 * accepts only a bare number fails exactly where it is needed. The rules:
 *
 * - One or more terms, each a number and a unit; their sizes add up
 *   ("5 ft 3 in"). A leading minus applies to the whole value.
 * - A last number without a unit takes the next smaller unit after the one
 *   before it, as people write it: "5′3" is 5 ft 3 in, "1 h 30" is 1 h 30 min.
 * - Units are matched by symbol exactly first ("MB", "b" for bit), then by
 *   symbol or name in any letter case when that is unambiguous ("mb",
 *   "Feet", "metres", "meter"). "sq ft", "ft2" and "ft^2" mean ft²;
 *   "m3" means m³.
 * - The number in each term is read like any number setting (number.ts), so
 *   "1,5 m" is 1.5 m.
 * - The result says how the text was read: "Read as 5 ft 3 in = 1.6002 m."
 *   An unknown unit is an error that lists the units the converter knows.
 */
import { tm } from '../../i18n/messages';
import { formatNumber } from '../../core/values';
import { readNumber } from '../../core/number';

export interface QuantityUnit {
  value: string;
  label: string;
  factor: number;
}

export type QuantityRead = { value: number; note: string } | { error: string };

export interface QuantityOptions {
  /** More ways to write a unit, mapped to its symbol: { "'": 'ft', lbs: 'lb' }. Matched exactly. */
  aliases?: Readonly<Record<string, string>>;
  /** The unit a trailing bare number takes after a given unit: { ft: 'in' }. */
  followUps?: Readonly<Record<string, string>>;
}

const SIGN = /^\s*([+\-−]?)\s*$/;
/** A number that starts a term: digits with optional separators, or a leading point; an optional exponent. */
const NUMBER = /(\d[\d.,]*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/;

/** "sq ft", "ft2", "ft^2" → "ft²"; "cu in", "in3" → "in³"; spaces collapsed; a trailing full stop dropped ("in."). */
function normalise(unit: string): string {
  let u = unit.trim().replace(/\s+/g, ' ').replace(/\.$/, '');
  u = u.replace(/^(?:sq\.?|square) (.+)$/i, '$1²').replace(/^(?:cu\.?|cubic) (.+)$/i, '$1³');
  u = u.replace(/([a-z])\^?2$/i, '$1²').replace(/([a-z])\^?3$/i, '$1³');
  return u;
}

/** A label's ways of being written: "Nautical miles" → nautical miles, nautical mile; metres → meters. */
function namesOf(label: string): string[] {
  const base = label.toLowerCase().replace(/\s*\(.*\)\s*/g, '').trim();
  const singular = base.replace(/\bfeet$/, 'foot').replace(/\binches$/, 'inch').replace(/(?<!s)s$/, '');
  const names = new Set([base, singular]);
  for (const n of [...names]) names.add(n.replace(/metre/g, 'meter').replace(/litre/g, 'liter'));
  return [...names];
}

export function unitMatcher(units: readonly QuantityUnit[], options: QuantityOptions = {}) {
  const exact = new Map<string, string>();
  for (const u of units) exact.set(u.value, u.value);
  for (const [alias, symbol] of Object.entries(options.aliases ?? {})) exact.set(alias, symbol);
  // Any letter case, for symbols and names, kept only where it points to one unit.
  const loose = new Map<string, string | null>();
  const add = (key: string, symbol: string) => {
    const k = key.toLowerCase();
    loose.set(k, loose.has(k) && loose.get(k) !== symbol ? null : symbol);
  };
  for (const u of units) {
    add(u.value, u.value);
    for (const n of namesOf(u.label)) add(n, u.value);
  }
  for (const [alias, symbol] of Object.entries(options.aliases ?? {})) add(alias, symbol);
  return (written: string): string | undefined => {
    const u = normalise(written);
    return exact.get(u) ?? loose.get(u.toLowerCase()) ?? undefined;
  };
}

interface Term {
  amount: number;
  unit: string;
}

/** Split "5 ft 3 in" into terms; undefined when the text is not shaped like a quantity. */
function terms(text: string, match: (u: string) => string | undefined, options: QuantityOptions, known: string): { negative: boolean; terms: Term[] } | { error: string } | undefined {
  const parts = text.split(NUMBER);
  if (parts.length < 3) return undefined;
  const sign = SIGN.exec(parts[0]!);
  if (!sign) return undefined;
  const out: Term[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const amount = readNumber(parts[i]!).value;
    if (Number.isNaN(amount)) return { error: tm('tools.code.quantity.number', '“{{text}}” is not a number.', { text: parts[i] }) };
    const written = parts[i + 1]!.trim();
    const last = i + 2 >= parts.length;
    if (written === '') {
      const previous = out.at(-1)?.unit;
      const next = previous ? options.followUps?.[previous] : undefined;
      if (last && next) {
        out.push({ amount, unit: next });
        continue;
      }
      if (out.length === 0 && last) return undefined; // A bare number: not a quantity.
      return { error: tm('tools.code.quantity.writeUnitAfter', 'Write a unit after each number, as in 5 ft 3 in. Units here: {{known}}.', { known }) };
    }
    const unit = match(written);
    if (!unit) return { error: tm('tools.code.quantity.unknownUnitUnits', 'Unknown unit “{{written}}”. Units here: {{known}}.', { written, known }) };
    out.push({ amount, unit });
  }
  return { negative: sign[1] !== '' && sign[1] !== '+', terms: out };
}

const describe = (ts: readonly Term[]) => ts.map((t) => `${formatNumber(t.amount)} ${t.unit}`).join(' ');

/** A linear quantity (length, weight, …) in the `from` unit. */
export function readQuantity(text: string, units: readonly QuantityUnit[], from: string, options: QuantityOptions = {}): QuantityRead | undefined {
  const target = units.find((u) => u.value === from);
  if (!target) return undefined;
  const known = units.map((u) => u.value).join(', ');
  // Where units are squared or cubed, "m3" and "ft^2" are powers, not a second number ("5ft3" stays 5 ft 3 in for length).
  const powers = units.some((u) => /[²³]/.test(u.value));
  const prepared = powers ? text.replace(/([A-Za-z])\^?([23])(?![\d.,])/g, (_m, letter: string, d: string) => letter + (d === '2' ? '²' : '³')) : text;
  const read = terms(prepared, unitMatcher(units, options), options, known);
  if (!read || 'error' in read) return read;
  const base = read.terms.reduce((sum, t) => sum + t.amount * units.find((u) => u.value === t.unit)!.factor, 0);
  const value = ((read.negative ? -1 : 1) * base) / target.factor;
  const written = `${read.negative ? '-' : ''}${describe(read.terms)}`;
  const single = read.terms.length === 1 && read.terms[0]!.unit === from;
  return { value, note: single ? tm('tools.code.quantity.readAs', 'Read as {{written}}.', { written }) : tm('tools.code.quantity.readAsTotal', 'Read as {{written}} = {{total}}.', { written, total: `${formatNumber(value)} ${from}` }) };
}

/** Temperature scales have offsets, so a typed temperature converts through kelvin. One term only. */
export interface Scale {
  symbol: string;
  label: string;
  toK: (v: number) => number;
  fromK: (k: number) => number;
}

export function readTemperature(text: string, scales: Readonly<Record<string, Scale>>, from: string): QuantityRead | undefined {
  const target = scales[from];
  if (!target) return undefined;
  const names: Record<string, string> = {};
  for (const [key, s] of Object.entries(scales)) {
    names[key] = key;
    names[s.symbol] = key;
    names[s.symbol.replace('°', '')] = key;
    names[s.label.toLowerCase()] = key;
  }
  Object.assign(names, { '℃': 'C', '℉': 'F' });
  const known = Object.values(scales).map((s) => s.symbol).join(', ');
  const units = Object.keys(scales).map((key) => ({ value: key, label: scales[key]!.label, factor: 1 }));
  // "°C", "° C" and "ºC" (an ordinal sign typed for a degree sign) all mean Celsius.
  const match = (u: string) => {
    const w = u.replace(/^[°º]\s*/, '°').trim();
    return names[w] ?? names[w.replace('°', '')] ?? unitMatcher(units)(w);
  };
  const read = terms(text, match, {}, known);
  if (!read || 'error' in read) return read;
  if (read.terms.length !== 1) return { error: tm('tools.code.quantity.writeOneTemperature', 'Write one temperature, such as 98.6 °F. Units here: {{known}}.', { known }) };
  const [{ amount, unit }] = read.terms as [Term];
  const signed = (read.negative ? -1 : 1) * amount;
  const value = target.fromK(scales[unit]!.toK(signed));
  const written = `${formatNumber(signed)} ${scales[unit]!.symbol}`;
  return { value, note: unit === from ? tm('tools.code.quantity.readAs', 'Read as {{written}}.', { written }) : tm('tools.code.quantity.readAsTotal', 'Read as {{written}} = {{total}}.', { written, total: `${formatNumber(value)} ${target.symbol}` }) };
}
