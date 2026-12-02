import { defineTool, type SummaryItem } from '../core/types';
import { formatNumber } from '../core/values';

/** Average silent reading speed for adult English non-fiction (Brysbaert, 2019). */
const WORDS_PER_MINUTE = 238;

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

export const wordCount = defineTool({
  id: 'text.word-count',
  slug: 'word-counter',
  category: 'text',
  title: 'Word counter',
  summary: 'Count words, characters, sentences, lines and paragraphs, and estimate reading time.',
  about:
    'Words and sentences are found with the browser’s own language rules (Intl.Segmenter), so text in languages written without spaces, such as Chinese or Japanese, is counted too. Characters are counted as people see them: an emoji or an accented letter counts once, even when it is made of several code points.',
  keywords: ['character count', 'letter count', 'reading time'],
  input: 'text',
  output: 'summary',
  example: 'The quick brown fox jumps over the lazy dog. Then it sleeps.\n\nA new paragraph starts here 👋🏽.',
  params: [],
  run: (text): SummaryItem[] => {
    const c = countText(text);
    const minutes = c.words / WORDS_PER_MINUTE;
    return [
      { label: 'Words', value: formatNumber(c.words) },
      { label: 'Characters', value: formatNumber(c.characters) },
      { label: 'Characters without spaces', value: formatNumber(c.charactersNoSpaces) },
      { label: 'Sentences', value: formatNumber(c.sentences) },
      { label: 'Lines', value: formatNumber(c.lines) },
      { label: 'Paragraphs', value: formatNumber(c.paragraphs) },
      { label: 'Reading time', value: c.words === 0 ? '0 min' : minutes < 1 ? 'under 1 min' : `${Math.round(minutes)} min`, note: `${WORDS_PER_MINUTE} words per minute` },
    ];
  },
});

/** Split an identifier or phrase into words: on anything that is not a letter or digit, and on camelCase boundaries. */
export function splitWords(text: string): string[] {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .flatMap((part) => part.split(/(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{N})(?=\p{L})/u))
    .filter(Boolean);
}

const capitalize = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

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

export const caseConverter = defineTool({
  id: 'text.case',
  slug: 'case-converter',
  category: 'text',
  title: 'Case converter',
  summary: 'Change text to lower, UPPER, Title or Sentence case, or to camelCase, snake_case and kebab-case.',
  about: 'Identifier styles (camelCase, snake_case and so on) convert each line separately, so a list of names stays a list. Words are split at spaces, punctuation and camelCase boundaries: “parseHTTPResponse” becomes parse, HTTP, Response.',
  keywords: ['uppercase', 'lowercase', 'title case', 'camel case', 'snake case', 'kebab case'],
  input: 'text',
  output: 'text',
  example: 'the quick brown fox\nparseHTTPResponse\nuser_first_name',
  params: [
    {
      key: 'mode',
      type: 'select',
      label: 'Convert to',
      default: 'title',
      options: [
        { value: 'lower', label: 'lower case' },
        { value: 'upper', label: 'UPPER CASE' },
        { value: 'title', label: 'Title Case' },
        { value: 'sentence', label: 'Sentence case' },
        { value: 'camel', label: 'camelCase' },
        { value: 'pascal', label: 'PascalCase' },
        { value: 'snake', label: 'snake_case' },
        { value: 'constant', label: 'CONSTANT_CASE' },
        { value: 'kebab', label: 'kebab-case' },
      ],
    },
  ],
  run: (text, params) => convertCase(text, String(params.mode)),
});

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

export const sortLines = defineTool({
  id: 'text.lines',
  slug: 'sort-lines',
  category: 'text',
  title: 'Sort lines',
  summary: 'Sort lines alphabetically or by length, reverse them, remove duplicates, trim spaces and drop empty lines.',
  about:
    'Sorting follows your language’s alphabetical rules (Intl.Collator), so “é” sorts with “e”, not after “z”. Natural order puts “item 2” before “item 10”. Sorting is stable: lines that compare as equal keep their original order. Removing duplicates keeps the first occurrence and follows the case setting.',
  keywords: ['alphabetize', 'sort alphabetically', 'remove duplicate lines', 'dedupe', 'unique lines', 'reverse lines'],
  input: 'text',
  output: 'text',
  example: 'banana\nApple\nitem 10\ncherry\nitem 2\napple\n\n  banana  ',
  params: [
    {
      key: 'order',
      type: 'select',
      label: 'Order',
      default: 'asc',
      options: [
        { value: 'asc', label: 'A → Z' },
        { value: 'desc', label: 'Z → A' },
        { value: 'length', label: 'Shortest first' },
        { value: 'reverse', label: 'Reverse current order' },
        { value: 'keep', label: 'Keep current order' },
      ],
    },
    { key: 'natural', type: 'boolean', label: 'Natural number order (2 before 10)', default: true },
    { key: 'caseSensitive', type: 'boolean', label: 'Case sensitive', default: false },
    { key: 'unique', type: 'boolean', label: 'Remove duplicate lines', default: false },
    { key: 'trim', type: 'boolean', label: 'Trim spaces at both ends', default: false },
    { key: 'removeEmpty', type: 'boolean', label: 'Remove empty lines', default: false },
  ],
  run: (text, params) =>
    processLines(text, {
      order: params.order as LineOptions['order'],
      natural: params.natural === true,
      caseSensitive: params.caseSensitive === true,
      unique: params.unique === true,
      trim: params.trim === true,
      removeEmpty: params.removeEmpty === true,
    }),
});
