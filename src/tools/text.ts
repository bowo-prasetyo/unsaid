import { defineTool } from '../core/types';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/text');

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
  run: async (text) => (await impl()).wordCountSummary(text),
});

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
  run: async (text, params) => (await impl()).convertCase(text, String(params.mode)),
});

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
  run: async (text, params) =>
    (await impl()).processLines(text, {
      order: params.order as 'keep' | 'asc' | 'desc' | 'reverse' | 'length',
      natural: params.natural === true,
      caseSensitive: params.caseSensitive === true,
      unique: params.unique === true,
      trim: params.trim === true,
      removeEmpty: params.removeEmpty === true,
    }),
});

export const textDiff = defineTool({
  id: 'text.diff',
  slug: 'text-compare',
  category: 'text',
  title: 'Text compare',
  summary: 'Compare two texts and see what was added, removed or changed, line by line, word by word or letter by letter.',
  about:
    'Uses Myers’ difference algorithm, the one behind git diff, so the result is the smallest set of changes. Removed text is struck through and added text underlined, so the result does not rely on colour alone. Copying gives a unified diff (lines starting with + and -) or, for words and letters, [-removed-]{+added+} markers. Very different texts (more than 3,000 separate changes) are shown as one replacement.',
  keywords: ['diff', 'diff checker', 'compare text', 'text difference', 'compare files'],
  input: 'text',
  output: 'diff',
  inputLabel: 'Original text',
  example: 'The quick brown fox\njumps over the lazy dog.\nThe end.',
  isolate: { timeoutMs: 5000 },
  params: [
    { key: 'changed', type: 'text', multiline: true, label: 'Changed text', default: 'The quick red fox\njumps over the lazy dog!\nThe end.', placeholder: 'Paste the changed version here' },
    {
      key: 'granularity',
      type: 'select',
      label: 'Compare by',
      default: 'word',
      options: [
        { value: 'line', label: 'Lines' },
        { value: 'word', label: 'Words' },
        { value: 'char', label: 'Characters' },
      ],
    },
    { key: 'ignoreCase', type: 'boolean', label: 'Ignore case', default: false },
    { key: 'ignoreWhitespace', type: 'boolean', label: 'Ignore differences in spacing', default: false },
  ],
  run: async (text, params) => {
    const { diffTexts } = await import('./impl/diff');
    const { truncated, ...diff } = diffTexts(text, String(params.changed), {
      granularity: params.granularity as 'line' | 'word' | 'char',
      ignoreCase: params.ignoreCase === true,
      ignoreWhitespace: params.ignoreWhitespace === true,
    });
    void truncated;
    return diff;
  },
});

export const findAndReplace = defineTool({
  id: 'text.replace',
  slug: 'find-and-replace',
  category: 'text',
  title: 'Find and replace',
  summary: 'Replace every occurrence of a word, phrase or regular expression in text.',
  about:
    'Plain text and whole-word modes replace exactly what you type. In regular expression mode the replacement can use $1, $2… for groups, $<name> for named groups and $& for the whole match. Matching runs in a separate worker and stops after 2 seconds, so a runaway pattern cannot freeze the page.',
  keywords: ['replace text', 'search and replace', 'regex replace', 'substitute'],
  input: 'text',
  output: 'text',
  example: 'Colour, colour and more colour. Colourful!',
  isolate: { timeoutMs: 2000 },
  params: [
    { key: 'find', type: 'text', label: 'Find', default: 'colour', code: true },
    { key: 'replace', type: 'text', label: 'Replace with', default: 'color', code: true },
    {
      key: 'mode',
      type: 'select',
      label: 'Match',
      default: 'plain',
      options: [
        { value: 'plain', label: 'Text anywhere' },
        { value: 'word', label: 'Whole words only' },
        { value: 'regex', label: 'Regular expression' },
      ],
    },
    { key: 'ignoreCase', type: 'boolean', label: 'Ignore case', default: true },
  ],
  run: async (text, params) => (await impl()).findReplace(text, String(params.find), String(params.replace), String(params.mode), params.ignoreCase === true),
});

export const slugGenerator = defineTool({
  id: 'text.slug',
  slug: 'slug-generator',
  category: 'text',
  title: 'Slug generator',
  summary: 'Turn titles into clean URL slugs such as “my-first-post”, one per line.',
  about:
    'Accents are removed (“Crème brûlée” becomes “creme-brulee”), common letters are spelled out (ß as ss, æ as ae, ø as o), apostrophes are dropped and everything else that is not a letter or digit becomes a separator. Each line becomes its own slug.',
  keywords: ['url slug', 'permalink', 'slugify', 'seo url'],
  input: 'text',
  output: 'text',
  example: 'My First Post: Hello, World!\nCrème brûlée — the 10 best recipes\nStraße & Øresund',
  params: [
    { key: 'separator', type: 'select', label: 'Separator', default: '-', options: [{ value: '-', label: 'Hyphen ( - )' }, { value: '_', label: 'Underscore ( _ )' }] },
    { key: 'lowercase', type: 'boolean', label: 'Lower case', default: true },
    { key: 'asciiOnly', type: 'boolean', label: 'Only a–z and 0–9 (drop other scripts)', default: true },
    { key: 'maxLength', type: 'number', label: 'Maximum length (0 for none)', default: 0, min: 0, max: 500, integer: true },
  ],
  run: async (text, params) => {
    const { slugify } = await impl();
    return text
      .split(/\r?\n/)
      .map((line) => slugify(line, { separator: String(params.separator), lowercase: params.lowercase === true, asciiOnly: params.asciiOnly === true, maxLength: Number(params.maxLength) }))
      .join('\n');
  },
});

export const loremIpsum = defineTool({
  id: 'text.lorem',
  slug: 'lorem-ipsum-generator',
  category: 'text',
  title: 'Lorem ipsum generator',
  summary: 'Generate placeholder text: paragraphs, sentences or words of lorem ipsum.',
  about: 'Builds sentences from the words of the classic lorem ipsum passage, which comes from Cicero’s “De finibus bonorum et malorum” (45 BC). It can start with the familiar “Lorem ipsum dolor sit amet…”.',
  keywords: ['placeholder text', 'dummy text', 'filler text', 'lipsum'],
  input: null,
  output: 'text',
  random: true,
  params: [
    { key: 'unit', type: 'select', label: 'Generate', default: 'paragraphs', options: [{ value: 'paragraphs', label: 'Paragraphs' }, { value: 'sentences', label: 'Sentences' }, { value: 'words', label: 'Words' }] },
    { key: 'count', type: 'number', label: 'How many', default: 3, min: 1, max: 1000, integer: true },
    { key: 'startWithLorem', type: 'boolean', label: 'Start with “Lorem ipsum dolor sit amet”', default: true },
  ],
  run: async (_input, params) => (await impl()).lorem(String(params.unit), Number(params.count), params.startWithLorem === true),
});

/** This category's tools, in catalogue order. */
export default [wordCount, caseConverter, textDiff, findAndReplace, sortLines, slugGenerator, loremIpsum];
