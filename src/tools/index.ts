/** Every tool in the app. Adding a tool means defining it and listing it here. */
import { Registry } from '../core/registry';
import { contrastChecker } from './color';
import { csvToTable, jsonToTableTool, tableToCsvTool, tableToJsonTool } from './data';
import { base64, jsonFormatter, regexTester, urlEncoder } from './developer';
import { hashGenerator, passwordGenerator } from './security';
import { caseConverter, wordCount } from './text';
import { lengthConverter } from './units';

export const TOOLS = [
  wordCount,
  caseConverter,
  jsonFormatter,
  base64,
  urlEncoder,
  regexTester,
  jsonToTableTool,
  csvToTable,
  tableToCsvTool,
  tableToJsonTool,
  lengthConverter,
  contrastChecker,
  hashGenerator,
  passwordGenerator,
];

export function createRegistry(): Registry {
  return new Registry(TOOLS);
}
