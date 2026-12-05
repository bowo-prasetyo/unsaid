/**
 * Unit converters. Every linear quantity is one table of units with their
 * size in a base unit, so adding a quantity is adding a table. Factors are
 * exact definitions wherever one exists (international yard and pound
 * agreement 1959, US customary and imperial volume definitions, SI and IEC
 * prefixes). Temperature is not linear (it has offsets) and is separate.
 */
import { tm } from '../i18n/messages';
import { defineTool, ToolError, type AnyTool, type SummaryItem } from '../core/types';
import { formatNumber } from '../core/values';
import { readQuantity, readTemperature, type QuantityOptions } from './lib/quantity';
import { optionKey } from '../i18n/toolText';

export interface Unit {
  value: string;
  label: string;
  /** Size of one of this unit in the quantity's base unit. */
  factor: number;
}

/** The units' names, as a tool's words (translated under tools.<id>.words.<unit>). */
const unitWords = (units: readonly { value: string; label: string }[]) => Object.fromEntries(units.map((u) => [optionKey(u.value), u.label]));
const unitName = (toolId: string | undefined, u: { value: string; label: string }) => (toolId ? tm(`tools.${toolId}.words.${optionKey(u.value)}`, u.label) : u.label);

/** `toolId` names the units in the reader's language. */
export function convertLinear(units: readonly Unit[], value: number, from: string, toolId?: string): SummaryItem[] {
  const source = units.find((u) => u.value === from);
  if (!source) throw new ToolError(tm('tools.code.units.unknownUnit', 'Unknown unit "{{unit}}".', { unit: from }));
  return units.map((u) => ({ label: unitName(toolId, u), value: `${formatNumber((value * source.factor) / u.factor)} ${u.value}` }));
}

interface UnitToolSpec {
  name: string;
  slug: string;
  title: string;
  summary: string;
  about: string;
  keywords: readonly string[];
  units: readonly Unit[];
  defaultFrom: string;
  /** A value with its unit, for the Value field's help: "5 ft 3 in". */
  typed: string;
  /** More ways to write the units, and compound follow-ups (lib/quantity.ts). */
  reading?: QuantityOptions;
}

const valueHelp = (typed: string) => `A number in the unit below, or a value with its own unit, such as ${typed}.`;

function unitTool(spec: UnitToolSpec): AnyTool {
  return defineTool({
    id: `units.${spec.name}`,
    slug: spec.slug,
    category: 'units',
    title: spec.title,
    summary: spec.summary,
    about: `${spec.about} Results show up to 12 significant digits.`,
    keywords: spec.keywords,
    input: null,
    output: 'summary',
    words: unitWords(spec.units),
    params: [
      { key: 'value', type: 'number', label: 'Value', default: 1, help: valueHelp(spec.typed), read: (text, values) => readQuantity(text, spec.units, String(values.from), spec.reading) },
      { key: 'from', type: 'select', label: 'From', default: spec.defaultFrom, options: spec.units.map(({ value, label }) => ({ value, label: `${label} (${value})` })) },
    ],
    run: (_input, params) => convertLinear(spec.units, Number(params.value), String(params.from), `units.${spec.name}`),
  });
}

/** Metres. */
export const LENGTH_UNITS: readonly Unit[] = [
  { value: 'mm', label: 'Millimetres', factor: 0.001 },
  { value: 'cm', label: 'Centimetres', factor: 0.01 },
  { value: 'm', label: 'Metres', factor: 1 },
  { value: 'km', label: 'Kilometres', factor: 1000 },
  { value: 'in', label: 'Inches', factor: 0.0254 },
  { value: 'ft', label: 'Feet', factor: 0.3048 },
  { value: 'yd', label: 'Yards', factor: 0.9144 },
  { value: 'mi', label: 'Miles', factor: 1609.344 },
  { value: 'nmi', label: 'Nautical miles', factor: 1852 },
];

/** Kilograms. */
export const WEIGHT_UNITS: readonly Unit[] = [
  { value: 'mg', label: 'Milligrams', factor: 1e-6 },
  { value: 'g', label: 'Grams', factor: 0.001 },
  { value: 'kg', label: 'Kilograms', factor: 1 },
  { value: 't', label: 'Tonnes', factor: 1000 },
  { value: 'oz', label: 'Ounces', factor: 0.028349523125 },
  { value: 'lb', label: 'Pounds', factor: 0.45359237 },
  { value: 'st', label: 'Stones', factor: 6.35029318 },
  { value: 'sh tn', label: 'US tons', factor: 907.18474 },
  { value: 'long tn', label: 'Imperial tons', factor: 1016.0469088 },
];

/** Litres. */
export const VOLUME_UNITS: readonly Unit[] = [
  { value: 'ml', label: 'Millilitres', factor: 0.001 },
  { value: 'l', label: 'Litres', factor: 1 },
  { value: 'm³', label: 'Cubic metres', factor: 1000 },
  { value: 'tsp', label: 'US teaspoons', factor: 0.00492892159375 },
  { value: 'tbsp', label: 'US tablespoons', factor: 0.01478676478125 },
  { value: 'US fl oz', label: 'US fluid ounces', factor: 0.0295735295625 },
  { value: 'cup', label: 'US cups', factor: 0.2365882365 },
  { value: 'US pt', label: 'US pints', factor: 0.473176473 },
  { value: 'US qt', label: 'US quarts', factor: 0.946352946 },
  { value: 'US gal', label: 'US gallons', factor: 3.785411784 },
  { value: 'imp fl oz', label: 'Imperial fluid ounces', factor: 0.0284130625 },
  { value: 'imp pt', label: 'Imperial pints', factor: 0.56826125 },
  { value: 'imp gal', label: 'Imperial gallons', factor: 4.54609 },
  { value: 'in³', label: 'Cubic inches', factor: 0.016387064 },
  { value: 'ft³', label: 'Cubic feet', factor: 28.316846592 },
];

/** Square metres. */
export const AREA_UNITS: readonly Unit[] = [
  { value: 'mm²', label: 'Square millimetres', factor: 1e-6 },
  { value: 'cm²', label: 'Square centimetres', factor: 1e-4 },
  { value: 'm²', label: 'Square metres', factor: 1 },
  { value: 'ha', label: 'Hectares', factor: 1e4 },
  { value: 'km²', label: 'Square kilometres', factor: 1e6 },
  { value: 'in²', label: 'Square inches', factor: 0.00064516 },
  { value: 'ft²', label: 'Square feet', factor: 0.09290304 },
  { value: 'yd²', label: 'Square yards', factor: 0.83612736 },
  { value: 'ac', label: 'Acres', factor: 4046.8564224 },
  { value: 'mi²', label: 'Square miles', factor: 2589988.110336 },
];

/** Metres per second. */
export const SPEED_UNITS: readonly Unit[] = [
  { value: 'm/s', label: 'Metres per second', factor: 1 },
  { value: 'km/h', label: 'Kilometres per hour', factor: 1 / 3.6 },
  { value: 'mph', label: 'Miles per hour', factor: 0.44704 },
  { value: 'kn', label: 'Knots', factor: 1852 / 3600 },
  { value: 'ft/s', label: 'Feet per second', factor: 0.3048 },
];

/** Bytes. */
export const DATA_UNITS: readonly Unit[] = [
  { value: 'bit', label: 'Bits', factor: 0.125 },
  { value: 'B', label: 'Bytes', factor: 1 },
  { value: 'kB', label: 'Kilobytes', factor: 1e3 },
  { value: 'MB', label: 'Megabytes', factor: 1e6 },
  { value: 'GB', label: 'Gigabytes', factor: 1e9 },
  { value: 'TB', label: 'Terabytes', factor: 1e12 },
  { value: 'KiB', label: 'Kibibytes', factor: 1024 },
  { value: 'MiB', label: 'Mebibytes', factor: 1024 ** 2 },
  { value: 'GiB', label: 'Gibibytes', factor: 1024 ** 3 },
  { value: 'TiB', label: 'Tebibytes', factor: 1024 ** 4 },
];

export const lengthConverter = unitTool({
  name: 'length',
  slug: 'length-converter',
  title: 'Length converter',
  summary: 'Convert between metres, kilometres, inches, feet, yards, miles and nautical miles.',
  about: 'Conversion factors are exact: an inch is 25.4 mm and a mile is 1,609.344 m by definition.',
  keywords: ['inches to cm', 'feet to metres', 'miles to km', 'unit converter'],
  units: LENGTH_UNITS,
  defaultFrom: 'm',
  typed: '5 ft 3 in',
  reading: { aliases: { "'": 'ft', '′': 'ft', '’': 'ft', '"': 'in', '″': 'in', '”': 'in', foot: 'ft' }, followUps: { ft: 'in', yd: 'ft', m: 'cm' } },
});

export const weightConverter = unitTool({
  name: 'weight',
  slug: 'weight-converter',
  title: 'Weight converter',
  summary: 'Convert between grams, kilograms, tonnes, ounces, pounds, stones and tons.',
  about: 'A pound is exactly 0.45359237 kg by definition, and an ounce is a sixteenth of a pound. “Ton” is ambiguous, so US (short, 2,000 lb) and imperial (long, 2,240 lb) tons are listed separately from the metric tonne.',
  keywords: ['kg to lbs', 'pounds to kg', 'mass converter', 'grams to ounces'],
  units: WEIGHT_UNITS,
  defaultFrom: 'kg',
  typed: '1 lb 4 oz',
  reading: { aliases: { lbs: 'lb', kgs: 'kg', tonne: 't', tonnes: 't' }, followUps: { lb: 'oz', st: 'lb', kg: 'g' } },
});

export const volumeConverter = unitTool({
  name: 'volume',
  slug: 'volume-converter',
  title: 'Volume converter',
  summary: 'Convert between millilitres, litres, cups, fluid ounces, pints, gallons and cubic units.',
  about: 'US and imperial units differ, so both are listed: a US gallon is exactly 3.785411784 litres and an imperial gallon exactly 4.54609 litres. US cups are customary cups (236.59 ml), not the 240 ml “legal” cup used on nutrition labels.',
  keywords: ['litres to gallons', 'cups to ml', 'fluid ounces', 'liquid volume'],
  units: VOLUME_UNITS,
  defaultFrom: 'l',
  typed: '2 cups',
  reading: { aliases: { L: 'l', mL: 'ml', cc: 'ml', teaspoon: 'tsp', teaspoons: 'tsp', tablespoon: 'tbsp', tablespoons: 'tbsp', cups: 'cup' } },
});

export const areaConverter = unitTool({
  name: 'area',
  slug: 'area-converter',
  title: 'Area converter',
  summary: 'Convert between square metres, hectares, square feet, acres and square miles.',
  about: 'Factors follow from the exact length definitions: a square foot is exactly 0.09290304 m² and an acre exactly 4,046.8564224 m².',
  keywords: ['square feet to square metres', 'acres to hectares', 'sq ft', 'land area'],
  units: AREA_UNITS,
  defaultFrom: 'm²',
  typed: '1,200 sq ft',
  reading: { aliases: { acre: 'ac', acres: 'ac', hectare: 'ha', hectares: 'ha' } },
});

export const speedConverter = unitTool({
  name: 'speed',
  slug: 'speed-converter',
  title: 'Speed converter',
  summary: 'Convert between km/h, mph, metres per second, knots and feet per second.',
  about: 'A knot is one nautical mile (exactly 1,852 m) per hour; a mile per hour is exactly 0.44704 m/s.',
  keywords: ['km/h to mph', 'mph to kmh', 'knots', 'velocity'],
  units: SPEED_UNITS,
  defaultFrom: 'km/h',
  typed: '60 mph',
  reading: { aliases: { kph: 'km/h', kmh: 'km/h', 'mi/h': 'mph', knot: 'kn', knots: 'kn', kt: 'kn' } },
});

export const dataSizeConverter = unitTool({
  name: 'data-size',
  slug: 'data-size-converter',
  title: 'Data size converter',
  summary: 'Convert between bits, bytes, kilobytes, megabytes, gigabytes and their binary counterparts (KiB, MiB, GiB).',
  about: 'Two systems are in use, and both are listed. SI prefixes are powers of 1,000 (1 MB = 1,000,000 bytes), as disk makers and network speeds use. IEC binary prefixes are powers of 1,024 (1 MiB = 1,048,576 bytes), which many operating systems show but label “MB”. That is why a “500 GB” disk shows as about 465 GB.',
  keywords: ['mb to gb', 'gb to mb', 'bytes', 'mebibytes', 'storage size'],
  units: DATA_UNITS,
  defaultFrom: 'MB',
  typed: '1.5 GB',
  reading: { aliases: { b: 'bit', bits: 'bit', byte: 'B', bytes: 'B' } },
});

/** Each scale as [to kelvin, from kelvin]. */
const TEMPERATURE = {
  C: { label: 'Celsius', symbol: '°C', toK: (v: number) => v + 273.15, fromK: (k: number) => k - 273.15 },
  F: { label: 'Fahrenheit', symbol: '°F', toK: (v: number) => ((v - 32) * 5) / 9 + 273.15, fromK: (k: number) => ((k - 273.15) * 9) / 5 + 32 },
  K: { label: 'Kelvin', symbol: 'K', toK: (v: number) => v, fromK: (k: number) => k },
  R: { label: 'Rankine', symbol: '°R', toK: (v: number) => (v * 5) / 9, fromK: (k: number) => (k * 9) / 5 },
} as const;

export function convertTemperature(value: number, from: keyof typeof TEMPERATURE): SummaryItem[] {
  const kelvin = TEMPERATURE[from].toK(value);
  // Allow for rounding in the conversion itself, e.g. -459.67 °F.
  if (kelvin < -1e-9) throw new ToolError(tm('tools.code.units.belowAbsoluteZero', '{{value}} {{symbol}} is below absolute zero (0 K), so it cannot exist.', { value: formatNumber(value), symbol: TEMPERATURE[from].symbol }));
  const k = Math.max(kelvin, 0);
  return Object.entries(TEMPERATURE).map(([value, s]) => ({ label: unitName('units.temperature', { value, label: s.label }), value: `${formatNumber(s.fromK(k))} ${s.symbol}` }));
}

export const temperatureConverter = defineTool({
  id: 'units.temperature',
  slug: 'temperature-converter',
  category: 'units',
  title: 'Temperature converter',
  summary: 'Convert between Celsius, Fahrenheit, Kelvin and Rankine.',
  about: 'Temperature scales have different zero points, so conversion is not a simple factor: °F = °C × 9/5 + 32, and K = °C + 273.15. Values below absolute zero (0 K, −273.15 °C, −459.67 °F) are rejected. Results show up to 12 significant digits.',
  keywords: ['celsius to fahrenheit', 'fahrenheit to celsius', 'kelvin', 'c to f'],
  input: null,
  output: 'summary',
  words: unitWords(Object.entries(TEMPERATURE).map(([value, s]) => ({ value, label: s.label }))),
  params: [
    { key: 'value', type: 'number', label: 'Value', default: 20, help: valueHelp('98.6 °F'), read: (text, values) => readTemperature(text, TEMPERATURE, String(values.from)) },
    { key: 'from', type: 'select', label: 'From', default: 'C', options: Object.entries(TEMPERATURE).map(([value, s]) => ({ value, label: `${s.label} (${s.symbol})` })) },
  ],
  run: (_input, params) => convertTemperature(Number(params.value), String(params.from) as keyof typeof TEMPERATURE),
});

/** Pascals. */
export const PRESSURE_UNITS: readonly Unit[] = [
  { value: 'Pa', label: 'Pascals', factor: 1 },
  { value: 'hPa', label: 'Hectopascals', factor: 100 },
  { value: 'kPa', label: 'Kilopascals', factor: 1e3 },
  { value: 'MPa', label: 'Megapascals', factor: 1e6 },
  { value: 'bar', label: 'Bars', factor: 1e5 },
  { value: 'mbar', label: 'Millibars', factor: 100 },
  { value: 'atm', label: 'Standard atmospheres', factor: 101325 },
  { value: 'psi', label: 'Pounds per square inch', factor: (0.45359237 * 9.80665) / 0.0254 ** 2 },
  { value: 'mmHg', label: 'Millimetres of mercury', factor: 133.322387415 },
  { value: 'inHg', label: 'Inches of mercury', factor: 3386.388640341 },
  { value: 'Torr', label: 'Torr', factor: 101325 / 760 },
];

/** Joules. */
export const ENERGY_UNITS: readonly Unit[] = [
  { value: 'J', label: 'Joules', factor: 1 },
  { value: 'kJ', label: 'Kilojoules', factor: 1e3 },
  { value: 'MJ', label: 'Megajoules', factor: 1e6 },
  { value: 'cal', label: 'Calories', factor: 4.184 },
  { value: 'kcal', label: 'Kilocalories (food Calories)', factor: 4184 },
  { value: 'Wh', label: 'Watt-hours', factor: 3600 },
  { value: 'kWh', label: 'Kilowatt-hours', factor: 3.6e6 },
  { value: 'BTU', label: 'British thermal units', factor: 1055.05585262 },
  { value: 'ft·lbf', label: 'Foot-pounds', factor: 0.3048 * 0.45359237 * 9.80665 },
  { value: 'eV', label: 'Electronvolts', factor: 1.602176634e-19 },
];

/** Seconds. */
export const DURATION_UNITS: readonly Unit[] = [
  { value: 'ms', label: 'Milliseconds', factor: 0.001 },
  { value: 's', label: 'Seconds', factor: 1 },
  { value: 'min', label: 'Minutes', factor: 60 },
  { value: 'h', label: 'Hours', factor: 3600 },
  { value: 'd', label: 'Days', factor: 86400 },
  { value: 'wk', label: 'Weeks', factor: 604800 },
  { value: 'mo', label: 'Months (average)', factor: 2629746 },
  { value: 'yr', label: 'Years (average)', factor: 31556952 },
];

export const pressureConverter = unitTool({
  name: 'pressure',
  slug: 'pressure-converter',
  title: 'Pressure converter',
  summary: 'Convert between pascals, bar, atmospheres, psi, mmHg and inHg.',
  about: 'A standard atmosphere is exactly 101,325 Pa and a bar exactly 100,000 Pa; psi follows from the exact pound and inch and standard gravity (9.80665 m/s²). Tyre pressures in psi are gauge pressures, above the surrounding air.',
  keywords: ['psi to bar', 'bar to psi', 'kpa', 'tyre pressure', 'atm'],
  units: PRESSURE_UNITS,
  defaultFrom: 'bar',
  typed: '30 psi',
});

export const energyConverter = unitTool({
  name: 'energy',
  slug: 'energy-converter',
  title: 'Energy converter',
  summary: 'Convert between joules, calories, kilocalories, kilowatt-hours, BTU and electronvolts.',
  about: 'Calories are thermochemical calories (exactly 4.184 J); the “Calories” on food labels are kilocalories. The BTU is the international table BTU. An electronvolt is exactly 1.602176634 × 10⁻¹⁹ J since the 2019 SI redefinition.',
  keywords: ['kcal to kj', 'calories to joules', 'kwh', 'btu'],
  units: ENERGY_UNITS,
  defaultFrom: 'kcal',
  typed: '250 kcal',
  reading: { aliases: { Cal: 'kcal', calorie: 'cal', calories: 'cal' } },
});

export const durationConverter = unitTool({
  name: 'duration',
  slug: 'time-duration-converter',
  title: 'Time duration converter',
  summary: 'Convert between milliseconds, seconds, minutes, hours, days, weeks, months and years.',
  about: 'Months and years have different lengths, so averages over the 400-year Gregorian cycle are used: a year is 365.2425 days and a month a twelfth of that (30.436875 days). For the exact span between two dates, use the date difference tool.',
  keywords: ['seconds to hours', 'minutes to hours', 'days to weeks', 'time converter'],
  units: DURATION_UNITS,
  defaultFrom: 'h',
  typed: '1 h 30 min',
  reading: { aliases: { sec: 's', secs: 's', hr: 'h', hrs: 'h', mins: 'min', w: 'wk', week: 'wk', weeks: 'wk', y: 'yr', year: 'yr', years: 'yr', yrs: 'yr', day: 'd', days: 'd', month: 'mo', months: 'mo' }, followUps: { h: 'min', min: 's', d: 'h' } },
});

/** This category's tools, in catalogue order. */
export default [lengthConverter, weightConverter, volumeConverter, areaConverter, temperatureConverter, speedConverter, pressureConverter, energyConverter, durationConverter, dataSizeConverter];
