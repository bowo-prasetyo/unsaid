/** Text tool implementations, loaded when a text tool first runs. */
import { tm } from '../../i18n/messages';
import { ToolError, type SummaryItem } from "../../core/types";
import { formatNumber } from "../../core/values";
import { randomIndex } from "../lib/random";

/** Average silent reading speed for adult English non-fiction (Brysbaert, 2019). */
export const WORDS_PER_MINUTE = 238;

export function countText(text: string): { words: number; characters: number; charactersNoSpaces: number; lines: number; sentences: number; paragraphs: number } {
  let words = 0;
  for (const s of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)) if (s.isWordLike) words++;
  let characters = 0;
  let charactersNoSpaces = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    characters++;
    if (!/^\s+$/u.test(segment)) charactersNoSpaces++;
  }
  let sentences = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text)) if (/[\p{L}\p{N}]/u.test(segment)) sentences++;
  return {
    words,
    characters,
    charactersNoSpaces,
    lines: text === '' ? 0 : text.split(/\r\n|\r|\n/).length,
    sentences,
    paragraphs: text.split(/(?:\r?\n){2,}/).filter((p) => p.trim() !== '').length,
  };
}

/** Split an identifier or phrase into words: on anything that is not a letter or digit, and on camelCase boundaries. */
export function splitWords(text: string): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .flatMap((part) => part.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{N})(?=\p{L})/u))
    .filter(Boolean);
}

export const capitalize = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

export function convertCase(text: string, mode: string): string {
  switch (mode) {
    case 'lower':
      return text.toLowerCase();
    case 'upper':
      return text.toUpperCase();
    case 'title':
      return text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, capitalize);
    case 'sentence':
      return text.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
  }
  // Identifier styles work line by line, so a list of names converts as a list.
  return text
    .split(/(\r?\n)/)
    .map((line, i) => {
      if (i % 2 === 1) return line;
      const words = splitWords(line);
      switch (mode) {
        case 'camel':
          return words.map((w, j) => (j === 0 ? w.toLowerCase() : capitalize(w))).join('');
        case 'pascal':
          return words.map(capitalize).join('');
        case 'snake':
          return words.map((w) => w.toLowerCase()).join('_');
        case 'constant':
          return words.map((w) => w.toUpperCase()).join('_');
        case 'kebab':
          return words.map((w) => w.toLowerCase()).join('-');
        default:
          return line;
      }
    })
    .join('');
}

export interface LineOptions {
  order: 'keep' | 'asc' | 'desc' | 'reverse' | 'length';
  natural: boolean;
  caseSensitive: boolean;
  unique: boolean;
  trim: boolean;
  removeEmpty: boolean;
}

export function processLines(text: string, o: LineOptions): string {
  if (text === '') return '';
  let lines = text.split(/\r\n|\r|\n/);
  // A final line break ends the last line; it does not start an empty one.
  const trailingBreak = lines.length > 1 && lines[lines.length - 1] === '';
  if (trailingBreak) lines.pop();
  if (o.trim) lines = lines.map((l) => l.trim());
  if (o.removeEmpty) lines = lines.filter((l) => l.trim() !== '');
  if (o.unique) {
    const seen = new Set<string>();
    lines = lines.filter((l) => {
      const key = (o.caseSensitive ? l : l.toLowerCase()).normalize('NFC');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  // Sorting is stable: lines the collator considers equal keep their order.
  const collator = new Intl.Collator(undefined, { numeric: o.natural, sensitivity: o.caseSensitive ? 'variant' : 'accent' });
  switch (o.order) {
    case 'asc':
      lines.sort(collator.compare);
      break;
    case 'desc':
      lines.sort((a, b) => collator.compare(b, a));
      break;
    case 'reverse':
      lines.reverse();
      break;
    case 'length':
      lines.sort((a, b) => [...a].length - [...b].length);
      break;
  }
  return lines.join('\n') + (trailingBreak ? '\n' : '');
}

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function findReplace(text: string, find: string, replace: string, mode: string, ignoreCase: boolean): string {
  if (find === '') throw new ToolError(tm('tools.code.text.enterTextFind', 'Enter the text to find.'));
  const flags = `g${ignoreCase ? 'i' : ''}u`;
  let re: RegExp;
  try {
    re = new RegExp(mode === 'regex' ? find : mode === 'word' ? `(?<![\\p{L}\\p{N}_])${escapeRegExp(find)}(?![\\p{L}\\p{N}_])` : escapeRegExp(find), flags);
  } catch (error) {
    throw new ToolError(tm('tools.code.text.invalidPattern', 'Invalid pattern: {{problem}}', { problem: error instanceof Error ? error.message.replace(/^Invalid regular expression: /, '') : String(error) }));
  }
  // Plain modes insert the replacement literally: "$1" means a dollar and a one.
  return mode === 'regex' ? text.replace(re, replace) : text.replace(re, () => replace);
}

export const TRANSLITERATE: Record<string, string> = { ß: 'ss', æ: 'ae', Æ: 'AE', ø: 'o', Ø: 'O', œ: 'oe', Œ: 'OE', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L', þ: 'th', Þ: 'TH', ð: 'd', Ð: 'D', ı: 'i' };

export function slugify(text: string, options: { separator: string; lowercase: boolean; asciiOnly: boolean; maxLength: number }): string {
  let s = text.replace(/[ßæÆøØœŒđĐłŁþÞðÐı]/g, (c) => TRANSLITERATE[c]!).normalize('NFKD').replace(/\p{M}/gu, '');
  s = s.replace(/['’]/g, '');
  if (options.lowercase) s = s.toLowerCase();
  const word = options.asciiOnly ? /[A-Za-z0-9]+/g : /[\p{L}\p{N}]+/gu;
  const words = s.match(word) ?? [];
  let out = words.join(options.separator);
  if (options.maxLength > 0 && out.length > options.maxLength) {
    // Cut at a word boundary where possible.
    const cut = out.slice(0, options.maxLength + 1);
    const at = cut.lastIndexOf(options.separator);
    out = at > 0 ? cut.slice(0, at) : out.slice(0, options.maxLength);
  }
  return out;
}

export const LOREM_START = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.';
export const LOREM_WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud ' +
  'exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur ' +
  'sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nulla gravida orci a odio ' +
  'nullam varius turpis et commodo pharetra est eros bibendum elit nec luctus magna felis sollicitudin mauris integer in mauris eu nibh euismod gravida'
).split(' ');

export function lorem(unit: string, count: number, startWithLorem: boolean, pick: (n: number) => number = randomIndex): string {
  const between = (lo: number, hi: number) => lo + pick(hi - lo + 1);
  const words = (n: number) => Array.from({ length: n }, () => LOREM_WORDS[pick(LOREM_WORDS.length)]!);
  const sentence = () => {
    const w = words(between(6, 14));
    // A comma in longer sentences reads more naturally.
    if (w.length > 8) w[between(3, w.length - 4)] += ',';
    const s = w.join(' ');
    return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
  };
  const paragraph = (first: boolean) => {
    const sentences = Array.from({ length: between(4, 7) }, sentence);
    if (first && startWithLorem) sentences[0] = LOREM_START;
    return sentences.join(' ');
  };
  switch (unit) {
    case 'words': {
      const w = words(count);
      if (startWithLorem) w.splice(0, Math.min(5, count), ...'lorem ipsum dolor sit amet'.split(' ').slice(0, Math.min(5, count)));
      const s = w.join(' ');
      return `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
    }
    case 'sentences': {
      const s = Array.from({ length: count }, sentence);
      if (startWithLorem) s[0] = LOREM_START;
      return s.join(' ');
    }
    default:
      return Array.from({ length: count }, (_, i) => paragraph(i === 0)).join('\n\n');
  }
}

export function wordCountSummary(text: string): SummaryItem[] {
  const c = countText(text);
  const minutes = c.words / WORDS_PER_MINUTE;
  return [
    { label: tm('tools.code.text.words', 'Words'), value: formatNumber(c.words) },
    { label: tm('tools.code.text.characters', 'Characters'), value: formatNumber(c.characters) },
    { label: tm('tools.code.text.charactersWithoutSpaces', 'Characters without spaces'), value: formatNumber(c.charactersNoSpaces) },
    { label: tm('tools.code.text.sentences', 'Sentences'), value: formatNumber(c.sentences) },
    { label: tm('tools.code.text.lines', 'Lines'), value: formatNumber(c.lines) },
    { label: tm('tools.code.text.paragraphs', 'Paragraphs'), value: formatNumber(c.paragraphs) },
    { label: tm('tools.code.text.readingTime', 'Reading time'), value: c.words === 0 ? tm('tools.code.text.minutes', '{{n}} min', { n: 0 }) : minutes < 1 ? tm('tools.code.text.underMinute', 'under 1 min') : tm('tools.code.text.minutes', '{{n}} min', { n: Math.round(minutes) }), note: tm('tools.code.text.wordsPerMinute', '{{n}} words per minute', { n: WORDS_PER_MINUTE }) },
  ];
}
