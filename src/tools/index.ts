/** Every tool in the app. Adding a tool means defining it and listing it here. */
import { Registry } from '../core/registry';
import { colorConverter, contrastChecker } from './color';
import { csvToTable, jsonToTableTool, jsonToYamlTool, tableQuery, tableToCsvTool, tableToJsonTool, yamlToJsonTool } from './data';
import { dateDifferenceTool, timestampConverter, timeZoneConverter } from './datetime';
import { base64, jsonFormatter, jwtDecoder, numberBaseConverter, regexTester, urlEncoder, uuidGenerator } from './developer';
import { calculator, percentageCalculator, statisticsCalculator } from './math';
import { hashGenerator, hmacGenerator, passwordGenerator } from './security';
import { caseConverter, findAndReplace, loremIpsum, slugGenerator, sortLines, textDiff, wordCount } from './text';
import {
  areaConverter,
  dataSizeConverter,
  durationConverter,
  energyConverter,
  lengthConverter,
  pressureConverter,
  speedConverter,
  temperatureConverter,
  volumeConverter,
  weightConverter,
} from './units';

export const TOOLS = [
  // Text
  wordCount,
  caseConverter,
  textDiff,
  findAndReplace,
  sortLines,
  slugGenerator,
  loremIpsum,
  // Developer
  jsonFormatter,
  base64,
  urlEncoder,
  regexTester,
  jwtDecoder,
  uuidGenerator,
  numberBaseConverter,
  // Data
  jsonToTableTool,
  csvToTable,
  tableQuery,
  tableToCsvTool,
  tableToJsonTool,
  yamlToJsonTool,
  jsonToYamlTool,
  // Mathematics
  calculator,
  percentageCalculator,
  statisticsCalculator,
  // Date and time
  dateDifferenceTool,
  timeZoneConverter,
  timestampConverter,
  // Units
  lengthConverter,
  weightConverter,
  volumeConverter,
  areaConverter,
  temperatureConverter,
  speedConverter,
  pressureConverter,
  energyConverter,
  durationConverter,
  dataSizeConverter,
  // Color
  colorConverter,
  contrastChecker,
  // Security
  hashGenerator,
  hmacGenerator,
  passwordGenerator,
];

export function createRegistry(): Registry {
  return new Registry(TOOLS);
}
