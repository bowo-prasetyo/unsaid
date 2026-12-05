/** Security tool implementations, loaded when one of these tools first runs. */
import { tm } from '../../i18n/messages';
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
    if (!/^(?:[0-9a-fA-F]{2})*$/.test(clean)) throw new ToolError(tm('tools.code.security.keyHexadecimalPairs', 'The key is not hexadecimal: use pairs of 0–9 and a–f.'));
    return Uint8Array.from(clean.match(/../g) ?? [], (h) => parseInt(h, 16));
  }
  if (encoding === 'base64') {
    try {
      return Uint8Array.from(atob(key.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    } catch {
      throw new ToolError(tm('tools.code.security.keyValidBase', 'The key is not valid Base64.'));
    }
  }
  return new TextEncoder().encode(key);
}

export async function hmac(text: string, key: Uint8Array<ArrayBuffer>, algorithm: keyof typeof ALGORITHMS, format: 'hex' | 'base64'): Promise<string> {
  if (key.length === 0) throw new ToolError(tm('tools.code.security.enterKey', 'Enter a key.'));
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
  if (sets.length === 0) throw new ToolError(tm('tools.code.security.chooseLeastOne', 'Choose at least one kind of character.'));
  if (length < sets.length) throw new ToolError(tm('tools.code.security.passwordKindsCharacter', 'A password with {{kinds}} kinds of character needs at least {{kinds}} characters.', { kinds: sets.length }));
  const pool = sets.join('');
  for (let attempt = 0; attempt < 1000; attempt++) {
    let password = '';
    for (let i = 0; i < length; i++) password += pool[randomIndex(pool.length)];
    if (sets.every((s) => [...password].some((c) => s.includes(c)))) return password;
  }
  throw new ToolError(tm('tools.code.security.couldGeneratePassword', 'Could not generate a password with these settings.'));
}

/** Random words from the EFF Large Wordlist (loaded on first use). */
export async function generatePassphrase(count: number, separator: string, capitalize: boolean, digit: boolean, pick: (n: number) => number = randomIndex): Promise<string> {
  const { EFF_LARGE_WORDLIST: list } = await import('../wordlists/eff-large');
  const words = Array.from({ length: count }, () => list[pick(list.length)]!);
  const shaped = capitalize ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)) : words;
  if (digit) {
    const i = pick(shaped.length);
    shaped[i] += String(pick(10));
  }
  return shaped.join(separator);
}

/** OWASP's recommended minimums (Password Storage Cheat Sheet): Argon2id with 19 MiB, 2 passes, 1 lane; bcrypt cost 10. */
export async function passwordHash(password: string, o: { mode: string; algorithm: string; hash: string; memory: number; iterations: number; parallelism: number; cost: number }): Promise<string> {
  if (password === '') throw new ToolError(tm('tools.code.security.enterPassword', 'Enter a password.'));
  const { argon2id, argon2Verify, bcrypt, bcryptVerify } = await import('hash-wasm');
  if (o.mode === 'verify') {
    const hash = o.hash.trim();
    if (hash === '') throw new ToolError(tm('tools.code.security.pasteHashCheck', 'Paste the hash to check the password against.'));
    let ok: boolean;
    try {
      if (hash.startsWith('$argon2')) ok = await argon2Verify({ password, hash });
      else if (/^\$2[abxy]\$\d\d\$/.test(hash)) ok = await bcryptVerify({ password, hash });
      else throw new ToolError(tm('tools.code.security.argonArgonBcrypt', 'This is not an Argon2 ($argon2…) or bcrypt ($2b$…) hash.'));
    } catch (error) {
      if (error instanceof ToolError) throw error;
      throw new ToolError(tm('tools.code.security.hashCouldRead', 'The hash could not be read: {{problem}}', { problem: error instanceof Error ? error.message : String(error) }));
    }
    return ok ? tm('tools.code.security.match', 'Match: the password is correct for this hash.') : tm('tools.code.security.noMatch', 'No match: the password does not fit this hash.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  if (o.algorithm === 'bcrypt') {
    // bcrypt silently ignores everything after 72 bytes; say so instead.
    if (new TextEncoder().encode(password).length > 72) throw new ToolError(tm('tools.code.security.bcryptOnlyUses', 'bcrypt only uses the first 72 bytes of a password. Use a shorter password or Argon2id.'));
    return bcrypt({ password, salt, costFactor: o.cost, outputType: 'encoded' });
  }
  return argon2id({ password, salt, parallelism: o.parallelism, iterations: o.iterations, memorySize: o.memory * 1024, hashLength: 32, outputType: 'encoded' });
}
