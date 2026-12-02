/** Every tool in the app. Adding a tool means defining it and listing it here. */
import { Registry } from '../core/registry';
import { contrastChecker } from './color';
import { csvToTable, jsonToTableTool, tableToCsvTool, tableToJsonTool } from './data';
import { base64, jsonFormatter, regexTester, urlEncoder, uuidGenerator } from './developer';
import { percentageCalculator } from './math';
import { hashGenerator, passwordGenerator } from './security';
import { caseConverter, sortLines, wordCount } from './text';
import { areaConverter, dataSizeConverter, lengthConverter, speedConverter, temperatureConverter, volumeConverter, weightConverter } from './units';

export const TOOLS = [
  wordCount,
  caseConverter,
  sortLines,
  jsonFormatter,
  base64,
  urlEncoder,
  regexTester,
  uuidGenerator,
  jsonToTableTool,
  csvToTable,
  tableToCsvTool,
  tableToJsonTool,
  percentageCalculator,
  lengthConverter,
  weightConverter,
  volumeConverter,
  areaConverter,
  temperatureConverter,
  speedConverter,
  dataSizeConverter,
  contrastChecker,
  hashGenerator,
  passwordGenerator,
];

export function createRegistry(): Registry {
  return new Registry(TOOLS);
}
