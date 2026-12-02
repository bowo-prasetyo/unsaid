/** Security tool implementations, loaded when one of these tools first runs. */
import { ToolError, type ParamValues } from "../../core/types";
import { charsets } from "../lib/passwords";
import { randomIndex } from "../lib/random";

export const ALGORITHMS = { 'SHA-1': 'SHA-1', 'SHA-256': 'SHA-256', 'SHA-384': 'SHA-384', 'SHA-512': 'SHA-512' } as const;
export type HashAlgorithm = keyof typeof ALGORITHMS | 'MD5';

export const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

export async function hashText(text: string, algorithm: HashAlgorithm, format: 'hex' | 'base64'): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = algorithm === 'MD5' ? (await import('./md5')).md5(data) : new Uint8Array(await crypto.subtle.digest(ALGORITHMS[algorithm], data));
  return format === 'base64' ? toBase64(digest) : toHex(digest);
}

export function decodeKey(key: string, encoding: string): Uint8Array<ArrayBuffer> {
  if (encoding === 'hex') {
    const clean = key.replace(/\s+/g, '');
    if (!/^(?:[0-9a-fA-F]{2})*$/.test(clean)) throw new ToolError('The key is not hexadecimal: use pairs of 0–9 and a–f.');
    return Uint8Array.from(clean.match(/../g) ?? [], (h) => parseInt(h, 16));
  }
  if (encoding === 'base64') {
    try {
      return Uint8Array.from(atob(key.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    } catch {
      throw new ToolError('The key is not valid Base64.');
    }
  }
  return new TextEncoder().encode(key);
}

export async function hmac(text: string, key: Uint8Array<ArrayBuffer>, algorithm: keyof typeof ALGORITHMS, format: 'hex' | 'base64'): Promise<string> {
  if (key.length === 0) throw new ToolError('Enter a key.');
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: ALGORITHMS[algorithm] }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(text)));
  return format === 'base64' ? toBase64(signature) : toHex(signature);
}

/**
 * Draws every character uniformly from the union of the chosen sets and
 * retries until each set is represented. Retrying the whole password (rather
 * than forcing one character from each set into place) keeps every valid
 * password equally likely.
 */
export function generatePassword(params: ParamValues): string {
  const sets = charsets(params);
  const length = Number(params.length);
  if (sets.length === 0) throw new ToolError('Choose at least one kind of character.');
  if (length < sets.length) throw new ToolError(`A password with ${sets.length} kinds of character needs at least ${sets.length} characters.`);
  const pool = sets.join('');
  for (let attempt = 0; attempt < 1000; attempt++) {
    let password = '';
    for (let i = 0; i < length; i++) password += pool[randomIndex(pool.length)];
    if (sets.every((s) => [...password].some((c) => s.includes(c)))) return password;
  }
  throw new ToolError('Could not generate a password with these settings.');
}
