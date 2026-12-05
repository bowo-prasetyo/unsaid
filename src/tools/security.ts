import { tm } from '../i18n/messages';
import { defineTool, type ParamValues } from '../core/types';
import { charsets } from './lib/passwords';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/security');

export const hashGenerator = defineTool({
  id: 'security.hash',
  slug: 'hash-generator',
  category: 'security',
  title: 'Hash generator',
  summary: 'Compute the SHA-256, SHA-384, SHA-512, SHA-1 or MD5 hash of text.',
  about:
    'The text is hashed as UTF-8, exactly as entered; line breaks are LF. SHA-1 and MD5 are broken for security purposes and are offered only to check old checksums.',
  keywords: ['sha256', 'sha512', 'sha1', 'md5', 'checksum', 'digest'],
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
        { value: 'MD5', label: 'MD5 (not secure, for old checksums only)' },
      ],
    },
    { key: 'format', type: 'select', label: 'Output', default: 'hex', options: [{ value: 'hex', label: 'Hexadecimal' }, { value: 'base64', label: 'Base64' }] },
  ],
  run: async (text, params) => (await impl()).hashText(text, params.algorithm as 'SHA-256' | 'MD5', params.format === 'base64' ? 'base64' : 'hex'),
});

export const hmacGenerator = defineTool({
  id: 'security.hmac',
  slug: 'hmac-generator',
  category: 'security',
  title: 'HMAC generator',
  summary: 'Compute an HMAC signature of text with a secret key, using SHA-256, SHA-384, SHA-512 or SHA-1.',
  about:
    'HMAC (RFC 2104) proves that a message came from someone who knows the key, as webhook signatures and API request signing use it. The key is never stored, never put in a share link and never leaves this page. The text is signed as UTF-8, exactly as entered.',
  keywords: ['hmac sha256', 'webhook signature', 'message authentication', 'signature'],
  input: 'text',
  output: 'text',
  example: 'what do ya want for nothing?',
  exampleParams: { key: 'Jefe' },
  params: [
    { key: 'key', type: 'text', label: 'Secret key', default: '', code: true, secret: true, placeholder: 'Your secret key' },
    { key: 'keyEncoding', type: 'select', label: 'Key format', default: 'utf8', options: [{ value: 'utf8', label: 'Text' }, { value: 'hex', label: 'Hexadecimal' }, { value: 'base64', label: 'Base64' }] },
    {
      key: 'algorithm',
      type: 'select',
      label: 'Hash',
      default: 'SHA-256',
      options: [
        { value: 'SHA-256', label: 'SHA-256' },
        { value: 'SHA-384', label: 'SHA-384' },
        { value: 'SHA-512', label: 'SHA-512' },
        { value: 'SHA-1', label: 'SHA-1 (legacy)' },
      ],
    },
    { key: 'format', type: 'select', label: 'Output', default: 'hex', options: [{ value: 'hex', label: 'Hexadecimal' }, { value: 'base64', label: 'Base64' }] },
  ],
  run: async (text, params) => {
    const { hmac, decodeKey } = await impl();
    return hmac(text, decodeKey(String(params.key), String(params.keyEncoding)), params.algorithm as 'SHA-256', params.format === 'base64' ? 'base64' : 'hex');
  },
});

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
    return entropyHint(bits);
  },
  run: async (_input, params) => (await impl()).generatePassword(params),
});

export const passphraseGenerator = defineTool({
  id: 'security.passphrase',
  slug: 'passphrase-generator',
  category: 'security',
  title: 'Passphrase generator',
  summary: 'Generate a strong, memorable passphrase of random words, such as “ladle-tumble-reverse-oasis-spotty-fernlike”.',
  about:
    'Words are drawn from the EFF Large Wordlist (7,776 words, CC BY 3.0 US, by the Electronic Frontier Foundation) with the browser’s cryptographic random number generator, without modulo bias. Each word adds about 12.9 bits of entropy, so six words give about 77 bits: strong enough for a password manager’s master password. Capitals and a number add little strength, but satisfy sites that demand them. Passphrases are never stored or put in a link.',
  keywords: ['diceware', 'eff wordlist', 'memorable password', 'xkcd password'],
  input: null,
  output: 'text',
  secretOutput: true,
  random: true,
  params: [
    { key: 'words', type: 'number', label: 'Words', default: 6, min: 3, max: 20, integer: true },
    {
      key: 'separator',
      type: 'select',
      label: 'Between words',
      default: '-',
      options: [
        { value: '-', label: 'Hyphen ( - )' },
        { value: ' ', label: 'Space' },
        { value: '.', label: 'Dot ( . )' },
        { value: '_', label: 'Underscore ( _ )' },
        { value: '', label: 'Nothing' },
      ],
    },
    { key: 'capitalize', type: 'boolean', label: 'Capitalise each word', default: false },
    { key: 'number', type: 'boolean', label: 'Add a digit to one word', default: false },
  ],
  hint: (params) => {
    const bits = Math.floor(Number(params.words) * Math.log2(7776) + (params.number ? Math.log2(10 * Number(params.words)) : 0));
    return entropyHint(bits);
  },
  run: async (_input, params) => (await impl()).generatePassphrase(Number(params.words), String(params.separator), params.capitalize === true, params.number === true),
});

/** "About 77 bits of entropy: strong." */
function entropyHint(bits: number): string {
  if (bits >= 100) return tm('tools.code.security.veryStrong', 'About {{bits}} bits of entropy: very strong.', { bits });
  if (bits >= 75) return tm('tools.code.security.strong', 'About {{bits}} bits of entropy: strong.', { bits });
  if (bits >= 50) return tm('tools.code.security.fair', 'About {{bits}} bits of entropy: fair.', { bits });
  return tm('tools.code.security.weak', 'About {{bits}} bits of entropy: weak.', { bits });
}

const argon = (v: ParamValues) => v.mode === 'hash' && v.algorithm === 'argon2id';

export const passwordHasher = defineTool({
  id: 'security.password-hash',
  slug: 'password-hash-generator',
  category: 'security',
  title: 'Password hash generator',
  summary: 'Hash a password with Argon2id or bcrypt, or check a password against an existing hash.',
  about:
    'Argon2id (RFC 9106) is the recommended choice for new systems; bcrypt is common in existing ones. The defaults are OWASP’s minimums: Argon2id with 19 MiB of memory, 2 passes and 1 lane, and bcrypt cost 10. Each hash gets a new random 16-byte salt, so hashing the same password twice gives different results; to test a hash, use “Check a password”. bcrypt only reads the first 72 bytes of a password, so longer ones are refused rather than silently cut. Runs as WebAssembly (hash-wasm) in a separate worker; the password never leaves this page.',
  keywords: ['argon2', 'bcrypt', 'password hashing', 'hash password', 'verify password hash'],
  input: 'text',
  output: 'text',
  inputLabel: 'Password',
  secretInput: true,
  example: 'correct horse battery staple',
  random: true,
  isolate: { timeoutMs: 30000 },
  params: [
    { key: 'mode', type: 'select', label: 'Action', default: 'hash', options: [{ value: 'hash', label: 'Make a hash' }, { value: 'verify', label: 'Check a password against a hash' }] },
    { key: 'algorithm', type: 'select', label: 'Algorithm', default: 'argon2id', options: [{ value: 'argon2id', label: 'Argon2id (recommended)' }, { value: 'bcrypt', label: 'bcrypt' }], visibleWhen: (v) => v.mode === 'hash' },
    { key: 'memory', type: 'number', label: 'Argon2 memory (MiB)', default: 19, min: 1, max: 1024, integer: true, visibleWhen: argon },
    { key: 'iterations', type: 'number', label: 'Argon2 passes', default: 2, min: 1, max: 20, integer: true, visibleWhen: argon },
    { key: 'parallelism', type: 'number', label: 'Argon2 lanes', default: 1, min: 1, max: 16, integer: true, visibleWhen: argon },
    { key: 'cost', type: 'number', label: 'bcrypt cost', default: 10, min: 4, max: 16, integer: true, visibleWhen: (v) => v.mode === 'hash' && v.algorithm === 'bcrypt' },
    { key: 'hash', type: 'text', label: 'Hash to check against', default: '', code: true, placeholder: '$argon2id$… or $2b$…', visibleWhen: (v) => v.mode === 'verify' },
  ],
  run: async (text, params) =>
    (await impl()).passwordHash(text, {
      mode: String(params.mode),
      algorithm: String(params.algorithm),
      hash: String(params.hash),
      memory: Number(params.memory),
      iterations: Number(params.iterations),
      parallelism: Number(params.parallelism),
      cost: Number(params.cost),
    }),
});

/** This category's tools, in catalogue order. */
export default [hashGenerator, hmacGenerator, passwordGenerator, passphraseGenerator, passwordHasher];
