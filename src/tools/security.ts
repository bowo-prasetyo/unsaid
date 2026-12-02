import { defineTool, ToolError, type ParamValues } from '../core/types';

const ALGORITHMS = { 'SHA-1': 'SHA-1', 'SHA-256': 'SHA-256', 'SHA-384': 'SHA-384', 'SHA-512': 'SHA-512' } as const;

export async function hashText(text: string, algorithm: keyof typeof ALGORITHMS, format: 'hex' | 'base64'): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest(ALGORITHMS[algorithm], new TextEncoder().encode(text)));
  if (format === 'base64') return btoa(String.fromCharCode(...digest));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const hashGenerator = defineTool({
  id: 'security.hash',
  slug: 'hash-generator',
  category: 'security',
  title: 'Hash generator',
  summary: 'Compute the SHA-256, SHA-384, SHA-512 or SHA-1 hash of text.',
  about:
    'The text is hashed as UTF-8, exactly as entered; line breaks are LF. SHA-1 is broken for security purposes and is offered only to check old checksums. For files of any size, use the checksum tool in Unsent, which streams them.',
  keywords: ['sha256', 'sha512', 'sha1', 'checksum', 'digest'],
  input: 'text',
  output: 'text',
  example: 'hello world',
  params: [
    {
      key: 'algorithm',
      type: 'select',
      label: 'Algorithm',
      default: 'SHA-256',
      options: [
        { value: 'SHA-256', label: 'SHA-256' },
        { value: 'SHA-384', label: 'SHA-384' },
        { value: 'SHA-512', label: 'SHA-512' },
        { value: 'SHA-1', label: 'SHA-1 (not secure, for old checksums only)' },
      ],
    },
    { key: 'format', type: 'select', label: 'Output', default: 'hex', options: [{ value: 'hex', label: 'Hexadecimal' }, { value: 'base64', label: 'Base64' }] },
  ],
  run: (text, params) => hashText(text, params.algorithm as keyof typeof ALGORITHMS, params.format === 'base64' ? 'base64' : 'hex'),
});

const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!#$%&()*+,-./:;<=>?@[]^_{|}~',
} as const;
const AMBIGUOUS = /[Il1O0o|]/g;

function charsets(params: ParamValues): string[] {
  const sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((k) => params[k] === true).map((k) => SETS[k] as string);
  return params.avoidAmbiguous ? sets.map((s) => s.replace(AMBIGUOUS, '')) : sets;
}

/** A uniformly random integer in [0, n), without modulo bias (rejection sampling). */
export function randomIndex(n: number, random: (buf: Uint32Array<ArrayBuffer>) => Uint32Array = (b) => crypto.getRandomValues(b)): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(1);
  while (true) {
    const x = random(buf)[0]!;
    if (x < limit) return x % n;
  }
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

export const passwordGenerator = defineTool({
  id: 'security.password',
  slug: 'password-generator',
  category: 'security',
  title: 'Password generator',
  summary: 'Generate a strong random password with the characters you choose.',
  about:
    'Uses the browser’s cryptographic random number generator (crypto.getRandomValues), without modulo bias. Passwords are generated on your device, never stored and never put in a link. The entropy shown is the number of guesses an attacker who knows these settings would need, as a power of two.',
  keywords: ['random password', 'strong password', 'passphrase'],
  input: null,
  output: 'text',
  secretOutput: true,
  random: true,
  params: [
    { key: 'length', type: 'number', label: 'Length', default: 20, min: 4, max: 256, integer: true },
    { key: 'lower', type: 'boolean', label: 'Lower case (a–z)', default: true },
    { key: 'upper', type: 'boolean', label: 'Upper case (A–Z)', default: true },
    { key: 'digits', type: 'boolean', label: 'Digits (0–9)', default: true },
    { key: 'symbols', type: 'boolean', label: 'Symbols (!#$%…)', default: true },
    { key: 'avoidAmbiguous', type: 'boolean', label: 'Avoid look-alikes (I l 1 O 0 o |)', default: false },
  ],
  hint: (params) => {
    const pool = charsets(params).join('').length;
    if (pool === 0) return null;
    const bits = Math.floor(Number(params.length) * Math.log2(pool));
    const strength = bits >= 100 ? 'very strong' : bits >= 75 ? 'strong' : bits >= 50 ? 'fair' : 'weak';
    return `About ${bits} bits of entropy: ${strength}.`;
  },
  run: (_input, params) => generatePassword(params),
});
