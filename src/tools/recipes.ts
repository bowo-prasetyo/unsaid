/**
 * Recipes: ready-made workflows that are catalogue entries of their own,
 * with a page at /<slug> like any tool (docs/SPEC.md §4.3). They are plain
 * data: a chain of existing tools with fixed settings. "Open in the workflow
 * builder" lets people change them.
 */
import type { Step } from '../core/pipeline';
import type { CategoryId } from '../core/types';

export interface RecipeDef {
  slug: string;
  category: CategoryId;
  title: string;
  summary: string;
  about: string;
  keywords?: string[];
  inputLabel: string;
  example: string;
  steps: Step[];
}

const EMAIL = '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+';
const URL = 'https?://[^\\s<>"\']+[^\\s<>"\'.,;:!?)\\]]';

export const RECIPES: RecipeDef[] = [
  {
    slug: 'csv-to-json',
    category: 'data',
    title: 'CSV to JSON',
    summary: 'Convert CSV (or tab-separated text) to a JSON list of objects, one per row.',
    about:
      'Reads the CSV with the CSV viewer (delimiter detected, quoted fields handled, first row as the header), then writes each row as a JSON object with Table to JSON. Numbers, true and false become JSON values; codes with leading zeros such as 00123 stay text.',
    keywords: ['csv to json converter', 'tsv to json', 'spreadsheet to json'],
    inputLabel: 'CSV',
    example: 'id,name,active\n00123,Ada,true\n00124,Grace,false',
    steps: [
      { tool: 'data.csv-to-table', params: { delimiter: 'auto', header: true } },
      { tool: 'data.table-to-json', params: { detectTypes: true } },
    ],
  },
  {
    slug: 'json-to-csv',
    category: 'data',
    title: 'JSON to CSV',
    summary: 'Convert a JSON list of objects to CSV, ready for a spreadsheet.',
    about: 'Every key becomes a column, in the order it first appears; nested values are kept as compact JSON in their cell; numbers are kept exactly as written. Fields that contain commas, quotes or line breaks are quoted as RFC 4180 describes.',
    keywords: ['json to csv converter', 'json to excel', 'json to spreadsheet'],
    inputLabel: 'JSON',
    example: '[\n  {"id": "00123", "name": "Ada, Countess", "score": 98.50},\n  {"id": "00124", "name": "Grace", "tags": ["navy"]}\n]',
    steps: [
      { tool: 'data.json-to-table', params: {} },
      { tool: 'data.table-to-csv', params: { delimiter: 'comma' } },
    ],
  },
  {
    slug: 'xml-to-csv',
    category: 'data',
    title: 'XML to CSV',
    summary: 'Turn the repeated records in an XML document into CSV rows.',
    about:
      'Converts the XML to JSON, picks the repeated elements with a path, makes a table and writes CSV. Each element directly inside the root is one row, whether there is one or many; open the recipe in the workflow builder to pick a different level, for example catalog[*].book[*]. Attributes become columns named @name.',
    keywords: ['xml to excel', 'xml to spreadsheet', 'xml converter'],
    inputLabel: 'XML',
    example: '<catalog>\n  <book id="b1"><title>Emma</title><price>8.95</price></book>\n  <book id="b2"><title>Dune</title><price>12.50</price></book>\n</catalog>',
    steps: [
      { tool: 'data.xml-to-json', params: { alwaysLists: true } },
      { tool: 'data.json-query', params: { path: '*[*].*[*]' } },
      { tool: 'data.json-to-table', params: {} },
      { tool: 'data.table-to-csv', params: { delimiter: 'comma' } },
    ],
  },
  {
    slug: 'yaml-to-csv',
    category: 'data',
    title: 'YAML to CSV',
    summary: 'Convert a YAML list of records to CSV.',
    about: 'Reads the YAML (YAML 1.2, so yes and no stay text), turns the list of records into a table, then writes CSV. Integers of any size stay exact.',
    keywords: ['yml to csv', 'yaml to spreadsheet'],
    inputLabel: 'YAML',
    example: '- name: Ada\n  born: 1815\n- name: Grace\n  born: 1906',
    steps: [
      { tool: 'data.yaml-to-json', params: { indent: '2' } },
      { tool: 'data.json-to-table', params: {} },
      { tool: 'data.table-to-csv', params: { delimiter: 'comma' } },
    ],
  },
  {
    slug: 'xml-to-yaml',
    category: 'data',
    title: 'XML to YAML',
    summary: 'Convert XML to readable YAML, with attributes as “@name” keys.',
    about: 'Converts the XML to JSON (attributes as @name, repeated elements as lists, every value as text), then writes it as YAML, quoting values that YAML would otherwise read differently.',
    keywords: ['xml to yml', 'xml converter'],
    inputLabel: 'XML',
    example: '<config env="prod">\n  <port>08080</port>\n  <debug>false</debug>\n</config>',
    steps: [
      { tool: 'data.xml-to-json', params: { alwaysLists: false } },
      { tool: 'data.json-to-yaml', params: { indent: '2' } },
    ],
  },
  {
    slug: 'csv-to-xml',
    category: 'data',
    title: 'CSV to XML',
    summary: 'Convert CSV (or tab-separated text) to XML, with one element per row.',
    about:
      'Reads the CSV with the CSV viewer (delimiter detected, quoted fields handled, first row as the header), then writes each row as an <item> element with Table to XML, one child element per column. Headers that cannot be XML names are adjusted (“first name” becomes first_name). Every value stays text, so codes with leading zeros such as 00123 keep them.',
    keywords: ['csv to xml converter', 'tsv to xml', 'spreadsheet to xml'],
    inputLabel: 'CSV',
    example: 'id,first name,city\n00123,Ada,"London, UK"\n00124,Grace,New York',
    steps: [
      { tool: 'data.csv-to-table', params: { delimiter: 'auto', header: true } },
      { tool: 'data.table-to-xml', params: { declaration: true, root: 'root', row: 'item' } },
    ],
  },
  {
    slug: 'csv-to-yaml',
    category: 'data',
    title: 'CSV to YAML',
    summary: 'Convert CSV (or tab-separated text) to a YAML list, one mapping per row.',
    about:
      'Reads the CSV with the CSV viewer, writes each row as a JSON object with Table to JSON, then writes YAML. Numbers, true and false become YAML values; codes with leading zeros such as 00123 are quoted, so they stay text when the YAML is read back.',
    keywords: ['csv to yml', 'csv to yaml converter', 'spreadsheet to yaml'],
    inputLabel: 'CSV',
    example: 'id,name,active\n00123,Ada,true\n00124,Grace,false',
    steps: [
      { tool: 'data.csv-to-table', params: { delimiter: 'auto', header: true } },
      { tool: 'data.table-to-json', params: { detectTypes: true } },
      { tool: 'data.json-to-yaml', params: { indent: '2' } },
    ],
  },
  {
    slug: 'extract-email-addresses',
    category: 'text',
    title: 'Extract email addresses',
    summary: 'Find every email address in a block of text and list each one once.',
    about: 'Matches addresses with a deliberately simple pattern (something@domain.tld), keeps only the matched address, and removes duplicates ignoring case. It finds addresses in text; it does not check that they exist.',
    keywords: ['email extractor', 'find emails', 'pull emails from text'],
    inputLabel: 'Text',
    example: 'Contact ada@example.com or Grace@Example.org.\nCc: ada@example.com, team+tools@example.co.uk',
    steps: [
      { tool: 'developer.regex', params: { pattern: EMAIL, ignoreCase: true, multiline: false, dotAll: false, unicode: true } },
      { tool: 'data.table-query', params: { columns: 'Match', filterColumn: '', operator: 'contains', value: '', sortColumn: '', sortOrder: 'asc', limit: 0 } },
      { tool: 'data.table-to-csv', params: { delimiter: 'tab', header: false } },
      { tool: 'text.lines', params: { order: 'keep', natural: true, caseSensitive: false, unique: true, trim: true, removeEmpty: true } },
    ],
  },
  {
    slug: 'extract-urls',
    category: 'text',
    title: 'Extract URLs',
    summary: 'Find every web address (http and https) in a block of text and list each one once.',
    about: 'Matches http:// and https:// addresses and leaves out punctuation that usually ends a sentence rather than the address (a final full stop, comma or closing bracket). Duplicates are removed.',
    keywords: ['link extractor', 'find links', 'url extractor'],
    inputLabel: 'Text',
    example: 'Docs are at https://example.com/docs, and the API at https://api.example.com/v2?x=1.\nSee (https://example.com/docs) again.',
    steps: [
      { tool: 'developer.regex', params: { pattern: URL, ignoreCase: true, multiline: false, dotAll: false, unicode: true } },
      { tool: 'data.table-query', params: { columns: 'Match', filterColumn: '', operator: 'contains', value: '', sortColumn: '', sortOrder: 'asc', limit: 0 } },
      { tool: 'data.table-to-csv', params: { delimiter: 'tab', header: false } },
      { tool: 'text.lines', params: { order: 'keep', natural: true, caseSensitive: true, unique: true, trim: true, removeEmpty: true } },
    ],
  },
];
