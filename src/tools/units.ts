import { defineTool, type SummaryItem } from '../core/types';
import { formatNumber } from '../core/values';

/** Metres per unit. Imperial units are exact by definition (international yard and pound agreement, 1959). */
export const LENGTH_UNITS = [
  { value: 'mm', label: 'Millimetres', metres: 0.001 },
  { value: 'cm', label: 'Centimetres', metres: 0.01 },
  { value: 'm', label: 'Metres', metres: 1 },
  { value: 'km', label: 'Kilometres', metres: 1000 },
  { value: 'in', label: 'Inches', metres: 0.0254 },
  { value: 'ft', label: 'Feet', metres: 0.3048 },
  { value: 'yd', label: 'Yards', metres: 0.9144 },
  { value: 'mi', label: 'Miles', metres: 1609.344 },
  { value: 'nmi', label: 'Nautical miles', metres: 1852 },
] as const;

export function convertLength(value: number, from: string): SummaryItem[] {
  const source = LENGTH_UNITS.find((u) => u.value === from) ?? LENGTH_UNITS[2];
  return LENGTH_UNITS.map((u) => ({ label: u.label, value: `${formatNumber((value * source.metres) / u.metres)} ${u.value}` }));
}

export const lengthConverter = defineTool({
  id: 'units.length',
  slug: 'length-converter',
  category: 'units',
  title: 'Length converter',
  summary: 'Convert between metres, kilometres, inches, feet, yards, miles and nautical miles.',
  about: 'Conversion factors are exact: an inch is 25.4 mm and a mile is 1,609.344 m by definition. Results show up to 12 significant digits.',
  keywords: ['inches to cm', 'feet to metres', 'miles to km', 'unit converter'],
  input: null,
  output: 'summary',
  params: [
    { key: 'value', type: 'number', label: 'Value', default: 1 },
    { key: 'from', type: 'select', label: 'From', default: 'm', options: LENGTH_UNITS.map(({ value, label }) => ({ value, label })) },
  ],
  run: (_input, params) => convertLength(Number(params.value), String(params.from)),
});
