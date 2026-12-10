/**
 * Writes THIRD_PARTY_NOTICES.md (repository root: every bundled component
 * with its full licence text) and src/legal/thirdParty.json (the summary the
 * Licences page shows), from the catalogue below and the installed packages.
 *
 *   node scripts/make-third-party-notices.mjs          write both files
 *   node scripts/make-third-party-notices.mjs --check  fail if they are out of date
 *
 * Versions are read from node_modules, so updating a dependency only needs
 * this script to be run again. src/legal/notices.test.ts checks that the
 * files are current and list every runtime dependency; e2e/licences.spec.ts
 * checks that every npm package in the built site is listed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8');
const installed = (pkg) => JSON.parse(read(`node_modules/${pkg}/package.json`)).version;

export const REPOSITORY = 'https://github.com/bowo-prasetyo/unsaid';

/**
 * Everything the built site contains that this project did not write.
 * - npm: the package (its version is read from node_modules), or
 *   version: for a component that is not an npm package of its own
 * - texts: licence files, relative to the repository root
 * - partOf: the component that brings it in
 * - note: anything else the reader should know (provenance, embedded code)
 */
const CATALOGUE = [
  { name: 'React', npm: 'react', license: 'MIT', source: 'https://github.com/facebook/react', usedFor: 'User interface', texts: ['node_modules/react/LICENSE'] },
  { name: 'React DOM', npm: 'react-dom', license: 'MIT', source: 'https://github.com/facebook/react', usedFor: 'User interface', texts: ['node_modules/react-dom/LICENSE'] },
  { name: 'Scheduler', npm: 'scheduler', license: 'MIT', source: 'https://github.com/facebook/react', usedFor: 'User interface', partOf: 'React DOM', texts: ['node_modules/scheduler/LICENSE'] },
  { name: 'YAML', npm: 'yaml', license: 'ISC', source: 'https://github.com/eemeli/yaml', usedFor: 'YAML to JSON and JSON to YAML', texts: ['node_modules/yaml/LICENSE'] },
  { name: 'fast-xml-parser', npm: 'fast-xml-parser', license: 'MIT', source: 'https://github.com/NaturalIntelligence/fast-xml-parser', usedFor: 'XML to JSON and JSON to XML', texts: ['node_modules/fast-xml-parser/LICENSE'] },
  { name: 'fast-xml-builder', npm: 'fast-xml-builder', license: 'MIT', source: 'https://github.com/NaturalIntelligence/fast-xml-builder', usedFor: 'JSON to XML', partOf: 'fast-xml-parser', texts: ['node_modules/fast-xml-builder/LICENSE'] },
  { name: 'strnum', npm: 'strnum', license: 'MIT', source: 'https://github.com/NaturalIntelligence/strnum', usedFor: 'XML', partOf: 'fast-xml-parser', texts: ['node_modules/strnum/LICENSE'] },
  { name: 'anynum', npm: 'anynum', license: 'MIT', source: 'https://github.com/NaturalIntelligence/anynum', usedFor: 'XML', partOf: 'fast-xml-parser', texts: ['node_modules/anynum/LICENSE'] },
  { name: 'is-unsafe', npm: 'is-unsafe', license: 'MIT', source: 'https://github.com/NaturalIntelligence/is-unsafe', usedFor: 'XML', partOf: 'fast-xml-parser', texts: ['node_modules/is-unsafe/LICENSE'] },
  { name: 'path-expression-matcher', npm: 'path-expression-matcher', license: 'MIT', source: 'https://github.com/NaturalIntelligence/path-expression-matcher', usedFor: 'XML', partOf: 'fast-xml-parser', texts: ['node_modules/path-expression-matcher/LICENSE'] },
  { name: 'xml-naming', npm: 'xml-naming', license: 'MIT', source: 'https://github.com/NaturalIntelligence/xml-naming', usedFor: 'XML', partOf: 'fast-xml-parser', texts: ['node_modules/xml-naming/LICENSE'] },
  { name: '@nodable/entities', npm: '@nodable/entities', license: 'MIT', source: 'https://github.com/nodable/val-parsers', usedFor: 'XML', partOf: 'fast-xml-parser', texts: ['scripts/licenses/nodable-entities.txt'] },
  { name: 'sql-formatter', npm: 'sql-formatter', license: 'MIT', source: 'https://github.com/sql-formatter-org/sql-formatter', usedFor: 'SQL formatter', texts: ['node_modules/sql-formatter/LICENSE'] },
  { name: 'nearley', npm: 'nearley', license: 'MIT', source: 'https://github.com/kach/nearley', usedFor: 'SQL formatter', partOf: 'sql-formatter', texts: ['node_modules/nearley/LICENSE.txt'] },
  {
    name: 'hash-wasm',
    npm: 'hash-wasm',
    license: 'MIT',
    source: 'https://github.com/Daninet/hash-wasm',
    usedFor: 'Argon2id and bcrypt password hashing (WebAssembly)',
    note: 'hash-wasm compiles C implementations to WebAssembly: Argon2 from the reference implementation by the Argon2 authors (CC0-1.0 or Apache-2.0, https://github.com/P-H-C/phc-winner-argon2) and bcrypt from crypt_blowfish by Solar Designer (public domain, or the cut-down BSD licence where that is not possible, https://www.openwall.com/crypt/). Only these two are included in this site.',
    texts: ['node_modules/hash-wasm/LICENSE'],
  },
  {
    name: 'EFF Large Wordlist',
    version: '2016',
    license: 'CC BY 3.0 US',
    source: 'https://www.eff.org/dice',
    usedFor: 'Passphrase generator',
    note: 'Copied unchanged into src/tools/wordlists/eff-large.ts from the npm package @wordlist/english-eff 1.0.1.',
    texts: ['scripts/licenses/eff-large-wordlist.txt'],
  },
  {
    name: 'schwifty IBAN registry data',
    version: '2026.11.4',
    license: 'MIT',
    source: 'https://github.com/mdomke/schwifty',
    usedFor: 'IBAN validator',
    note: 'The countries’ IBAN formats and the positions of their bank codes, branch codes, account numbers and national check digits in src/tools/impl/iban.ts are taken from schwifty’s copy of the SWIFT IBAN Registry (schwifty/iban_registry, generated from the registry), not its code.',
    texts: ['scripts/licenses/schwifty.txt'],
  },
];

/** npm package names the catalogue covers. */
export const listedPackages = () => CATALOGUE.filter((c) => c.npm).map((c) => c.npm);

function resolved() {
  return CATALOGUE.map((c) => {
    for (const t of c.texts) if (!existsSync(new URL(t, ROOT))) throw new Error(`${c.name}: licence file ${t} is missing`);
    return { ...c, version: c.npm ? installed(c.npm) : c.version };
  });
}

/** The summary for the Licences page. */
export function summary() {
  return resolved().map(({ name, version, license, source, usedFor, partOf }) => ({ name, version, license, source, usedFor, ...(partOf ? { partOf } : {}) }));
}

const fence = (text) => `~~~~text\n${text.replace(/\s+$/, '')}\n~~~~`;

/** THIRD_PARTY_NOTICES.md */
export function notices() {
  const items = resolved();
  const out = [];
  out.push('# Third-party notices', '');
  out.push(`Unsaid is free software under the Mozilla Public License 2.0 (see [LICENSE](LICENSE)). Source code: ${REPOSITORY}`, '');
  out.push(
    'The site built from this repository includes the third-party software below, with its licence texts. This file is generated by `scripts/make-third-party-notices.mjs` from the installed packages; do not edit it by hand. The same list is shown on the site’s Licences page, and this file is served with the site as `third-party-notices.txt`.',
    '',
  );
  out.push('| Component | Version | Licence | Part of | Source |', '|---|---|---|---|---|');
  for (const c of items) out.push(`| ${c.name} | ${c.version} | ${c.license} | ${c.partOf ?? ''} | ${c.source} |`);
  out.push('');
  const seen = new Map();
  for (const c of items) {
    out.push('---', '', `## ${c.name} ${c.version}`, '', `Licence: ${c.license}. Source: ${c.source}${c.partOf ? `. Part of ${c.partOf}.` : ''}`, '');
    if (c.note) out.push(c.note, '');
    for (const t of c.texts) {
      const text = read(t);
      const same = seen.get(text);
      if (same) out.push(`Licence text: the same as for ${same} above.`, '');
      else {
        seen.set(text, c.name);
        out.push(fence(text), '');
      }
    }
  }
  return `${out.join('\n').replace(/\n+$/, '')}\n`;
}

export const SUMMARY_PATH = 'src/legal/thirdParty.json';
export const NOTICES_PATH = 'THIRD_PARTY_NOTICES.md';
export const summaryJson = () => `${JSON.stringify(summary(), null, 2)}\n`;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = { [NOTICES_PATH]: notices(), [SUMMARY_PATH]: summaryJson() };
  if (process.argv.includes('--check')) {
    const stale = Object.entries(files).filter(([p, s]) => !existsSync(new URL(p, ROOT)) || read(p) !== s);
    if (stale.length) {
      console.error(`Out of date: ${stale.map(([p]) => p).join(', ')}. Run: node scripts/make-third-party-notices.mjs`);
      process.exit(1);
    }
    console.log('Third-party notices are up to date.');
  } else {
    for (const [p, s] of Object.entries(files)) writeFileSync(new URL(p, ROOT), s);
    console.log(`Wrote ${Object.keys(files).join(' and ')}.`);
  }
}
