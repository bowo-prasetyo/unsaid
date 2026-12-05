/** Developer tool implementations, loaded when a developer tool first runs. */
import { tm } from '../../i18n/messages';
import { locale } from '../../i18n/locale';
import { ToolError, type SummaryItem, type Table } from "../../core/types";
import { parseJson, stringifyJson, type JsonNode } from "../lib/json";

export function formatJson(text: string, indent: string, sortKeys: boolean): string {
  return stringifyJson(parseJson(text), { indent, sortKeys });
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function base64Encode(text: string, urlSafe: boolean): string {
  const b64 = bytesToBase64(new TextEncoder().encode(text));
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

export function base64Decode(text: string): string {
  // Accept both alphabets, any whitespace (wrapped lines) and missing padding.
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const invalid = /[^A-Za-z0-9+/=]/.exec(clean);
  if (invalid) throw new ToolError(tm('tools.code.developer.notBase64Character', 'Not Base64: "{{character}}" is not a Base64 character.', { character: invalid[0] }));
  const body = clean.replace(/=+$/, '');
  if (body.includes('=')) throw new ToolError(tm('tools.code.developer.basePaddingOnly', 'Not Base64: "=" padding can only appear at the end.'));
  if (body.length % 4 === 1) throw new ToolError(tm('tools.code.developer.baseLengthWrong', 'Not Base64: the length is wrong, so some characters are missing.'));
  const binary = atob(body + '='.repeat((4 - (body.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ToolError(tm('tools.code.developer.decodedDataBytes', 'The decoded data ({{length}} bytes) is not UTF-8 text, so it may be a file or an image rather than text.', { length: bytes.length }));
  }
}

export const MAX_MATCHES = 10_000;

export function regexMatches(text: string, pattern: string, flags: string): Table {
  if (pattern === '') throw new ToolError(tm('tools.code.developer.enterPattern', 'Enter a pattern.'));
  let re: RegExp;
  try {
    re = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`);
  } catch (error) {
    throw new ToolError(tm('tools.code.developer.invalidPattern', 'Invalid pattern: {{problem}}', { problem: error instanceof Error ? error.message.replace(/^Invalid regular expression: /, '') : String(error) }));
  }
  const rows: string[][] = [];
  let groupNames: string[] = [];
  let groupCount = 0;
  for (const m of text.matchAll(re)) {
    if (rows.length === 0) {
      groupCount = m.length - 1;
      groupNames = m.groups ? Object.keys(m.groups) : [];
    }
    rows.push([String(rows.length + 1), String(m.index), m[0], ...m.slice(1).map((g) => g ?? '')]);
    if (rows.length >= MAX_MATCHES) break;
  }
  // Named groups are also numbered; label each numbered column with its name where it has one.
  const names = new Map<number, string>();
  if (rows.length > 0 && groupNames.length > 0) {
    const source = re.source;
    let n = 0;
    for (const g of source.matchAll(/\\.|\[(?:\\.|[^\]])*\]|\((\?<([A-Za-z_$][\w$]*)>|\?[:=!]|\?<[=!])?/g)) {
      if (!g[0].startsWith('(')) continue;
      if (g[1] === undefined || g[2] !== undefined) n++;
      if (g[2] !== undefined) names.set(n, g[2]);
    }
  }
  const columns = ['#', 'Index', 'Match', ...Array.from({ length: groupCount }, (_, i) => names.get(i + 1) ?? `Group ${i + 1}`)];
  return { columns, rows };
}

export type Random = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array;
export const cryptoRandom: Random = (b) => crypto.getRandomValues(b);

export const formatUuid = (b: Uint8Array) => {
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** Random UUIDs (RFC 9562 version 4): 122 random bits. */
export function uuidV4(random: Random = cryptoRandom): string {
  const b = random(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  return formatUuid(b);
}

/**
 * Time-ordered UUIDs (RFC 9562 version 7): a 48-bit Unix time in
 * milliseconds, then random bits. Within one batch the 12-bit rand_a field
 * is a counter that starts at a random value (RFC 9562 §6.2, method 1), so
 * the UUIDs sort in the order they were made even within one millisecond.
 */
export function uuidV7Batch(count: number, now: () => number = Date.now, random: Random = cryptoRandom): string[] {
  const out: string[] = [];
  let ms = now();
  let counter = -1;
  for (let i = 0; i < count; i++) {
    const b = random(new Uint8Array(16));
    const t = now();
    if (t > ms || counter < 0) {
      ms = Math.max(t, ms);
      counter = ((b[6]! << 8) | b[7]!) & 0x7ff; // leave half the space for increments
    } else if (++counter > 0xfff) {
      ms++; // counter exhausted: borrow the next millisecond, as the RFC allows
      counter = ((b[6]! << 8) | b[7]!) & 0x7ff;
    }
    for (let j = 0; j < 6; j++) b[j] = Math.floor(ms / 2 ** (8 * (5 - j))) & 0xff;
    b[6] = 0x70 | (counter >> 8);
    b[7] = counter & 0xff;
    b[8] = (b[8]! & 0x3f) | 0x80;
    out.push(formatUuid(b));
  }
  return out;
}

export function base64UrlToText(part: string, what: string): string {
  try {
    return base64Decode(part);
  } catch {
    throw new ToolError(tm('tools.code.developer.validBaseUrl', 'The {{what}} is not valid Base64URL.', { what }));
  }
}

export const relativeTime = (seconds: number, now: number) => {
  const diff = seconds - now / 1000;
  const abs = Math.abs(diff);
  const [value, unit] =
    abs < 60 ? [diff, 'second'] : abs < 3600 ? [diff / 60, 'minute'] : abs < 86400 ? [diff / 3600, 'hour'] : abs < 86400 * 365 ? [diff / 86400, 'day'] : [diff / (86400 * 365.2425), 'year'];
  return new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(Math.round(value), unit as Intl.RelativeTimeFormatUnit);
};

export function decodeJwt(token: string, now = Date.now()): SummaryItem[] {
  const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
  if (parts.length === 5) throw new ToolError(tm('tools.code.developer.encryptedTokenJwe', 'This is an encrypted token (JWE): its contents cannot be read without the key.'));
  if (parts.length !== 3) throw new ToolError(tm('tools.code.developer.jwtHasThree', 'A JWT has three parts separated by dots; this has {{length}}.', { length: parts.length }));
  const header = parseJson(base64UrlToText(parts[0]!, tm('tools.code.developer.jwtHeader', 'header')));
  const payload = parseJson(base64UrlToText(parts[1]!, tm('tools.code.developer.jwtPayload', 'payload')));
  const items: SummaryItem[] = [];
  const field = (node: JsonNode, key: string) => (node.t === 'object' ? node.entries.find(([k]) => k === key)?.[1] : undefined);
  const alg = field(header, 'alg');
  const algName = alg?.t === 'string' ? alg.v : tm('tools.code.developer.notStated', 'not stated');
  items.push({ label: tm('tools.code.developer.algorithm', 'Algorithm'), value: algName, ...(algName.toLowerCase() === 'none' ? { note: tm('tools.code.developer.unsignedAnyoneCould', 'Unsigned: anyone could have written this token') } : {}) });
  items.push({ label: tm('tools.code.developer.header', 'Header'), value: stringifyJson(header, { indent: '  ' }), code: true });
  items.push({ label: tm('tools.code.developer.payload', 'Payload'), value: stringifyJson(payload, { indent: '  ' }), code: true });
  for (const [key, label] of [
    ['iat', tm('tools.code.developer.issued', 'Issued')],
    ['nbf', tm('tools.code.developer.validFrom', 'Valid from')],
    ['exp', tm('tools.code.developer.expires', 'Expires')],
  ] as const) {
    const v = field(payload, key);
    if (v?.t !== 'number') continue;
    const seconds = Number(v.raw);
    const note =
      key === 'exp'
        ? seconds * 1000 < now
          ? tm('tools.code.developer.expired', 'Expired')
          : tm('tools.code.developer.notExpired', 'Not expired')
        : key === 'nbf' && seconds * 1000 > now
          ? tm('tools.code.developer.notYetValid', 'Not yet valid')
          : undefined;
    items.push({ label, value: `${new Date(seconds * 1000).toISOString().replace('.000Z', 'Z')} (${relativeTime(seconds, now)})`, ...(note ? { note } : {}) });
  }
  items.push({ label: tm('tools.code.developer.signature', 'Signature'), value: parts[2] ? tm('tools.code.developer.present', 'Present, not verified') : tm('tools.code.developer.missing', 'Missing'), note: tm('tools.code.developer.decodingDoesCheck', 'Decoding does not check the signature: do not trust the contents until your server verifies it') });
  return items;
}

export const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const PREFIXES: Record<string, number> = { '0x': 16, '0b': 2, '0o': 8 };

/** Parse an integer of any size in base 2–36. Spaces, underscores and apostrophes may group digits. */
export function parseBigInt(text: string, base: number | 'auto'): { value: bigint; base: number } {
  let s = text.trim().replace(/[\s_']/g, '').toLowerCase();
  if (s === '') throw new ToolError(tm('tools.code.developer.enterNumber', 'Enter a number.'));
  let negative = false;
  if (s.startsWith('-')) (negative = true), (s = s.slice(1));
  else if (s.startsWith('+')) s = s.slice(1);
  let b = base === 'auto' ? 10 : base;
  const prefix = PREFIXES[s.slice(0, 2)];
  if (prefix && (base === 'auto' || base === prefix)) (b = prefix), (s = s.slice(2));
  if (s === '') throw new ToolError(tm('tools.code.developer.enterSomeDigits', 'Enter some digits after the prefix.'));
  let value = 0n;
  const big = BigInt(b);
  for (const [i, c] of [...s].entries()) {
    const d = DIGITS.indexOf(c);
    if (d < 0 || d >= b) throw new ToolError(tm('tools.code.developer.notDigit', '"{{digit}}" at position {{position}} is not a digit in base {{base}}.', { digit: c, position: i + 1, base: b }));
    value = value * big + BigInt(d);
  }
  return { value: negative ? -value : value, base: b };
}

export const group = (digits: string, size: number, sep: string) => digits.replace(new RegExp(`\\B(?=(?:[0-9a-z]{${size}})+$)`, 'g'), sep);

export function convertBase(text: string, from: number | 'auto', custom: number): SummaryItem[] {
  const { value, base } = parseBigInt(text, from);
  const sign = value < 0n ? '-' : '';
  const abs = value < 0n ? -value : value;
  const items: SummaryItem[] = [
    { label: tm('tools.code.developer.decimalBase', 'Decimal (base 10)'), value: sign + group(abs.toString(10), 3, ',') },
    { label: tm('tools.code.developer.hexadecimalBase', 'Hexadecimal (base 16)'), value: `${sign}0x${abs.toString(16).toUpperCase()}` },
    { label: tm('tools.code.developer.octalBase', 'Octal (base 8)'), value: `${sign}0o${abs.toString(8)}` },
    { label: tm('tools.code.developer.binaryBase', 'Binary (base 2)'), value: `${sign}0b${group(abs.toString(2), 4, ' ')}`, code: abs.toString(2).length > 64 },
  ];
  if (![2, 8, 10, 16].includes(custom)) items.push({ label: tm('tools.code.developer.base', 'Base {{base}}', { base: custom }), value: sign + abs.toString(custom) });
  const bits = abs.toString(2).length;
  items.push({
    label: tm('tools.code.developer.readAs', 'Read as'),
    value: tm('tools.code.developer.baseValue', 'base {{base}}', { base }),
    note: value < 0n ? tm('tools.code.developer.bitsNegative', '{{bits}} bits, negative', { bits }) : tm('tools.code.developer.bits', '{{bits}} bits', { bits }),
  });
  return items;
}
