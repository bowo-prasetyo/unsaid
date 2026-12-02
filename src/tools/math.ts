import { defineTool } from '../core/types';
import { formatNumber } from '../core/values';

/** The implementations, loaded on first use so the catalogue stays small (docs/SPEC.md §5.5). */
const impl = () => import('./impl/math');

export const percentageCalculator = defineTool({
  id: 'math.percentage',
  slug: 'percentage-calculator',
  category: 'math',
  title: 'Percentage calculator',
  summary: 'Work out X% of Y, what percentage X is of Y, the percentage change between two numbers, or add and subtract a percentage.',
  about:
    'Percentage change is measured against the starting value: from 50 to 75 is +50%, and from 75 back to 50 is −33.33%. A change from a negative starting value is measured against its size, so a rise is always shown as an increase. Results show up to 12 significant digits.',
  keywords: ['percent', 'percent change', 'percent increase', 'discount', 'tax', 'tip'],
  input: null,
  output: 'summary',
  params: [
    {
      key: 'mode',
      type: 'select',
      label: 'Calculation',
      default: 'of',
      options: [
        { value: 'of', label: 'What is X% of Y?' },
        { value: 'what', label: 'X is what percentage of Y?' },
        { value: 'change', label: 'Percentage change from X to Y' },
        { value: 'add', label: 'Y plus X% (e.g. adding tax)' },
        { value: 'subtract', label: 'Y minus X% (e.g. a discount)' },
      ],
    },
    { key: 'x', type: 'number', label: 'X', default: 15 },
    { key: 'y', type: 'number', label: 'Y', default: 80 },
  ],
  run: async (_input, params) => (await impl()).percentage(String(params.mode), Number(params.x), Number(params.y)),
});

export const calculator = defineTool({
  id: 'math.calculator',
  slug: 'calculator',
  category: 'math',
  title: 'Calculator',
  summary: 'A scientific calculator you type into: one calculation per line, with variables, functions and percentages.',
  about:
    'Each line is worked out and its result shown after “=”. Powers bind tighter than a minus sign, as in maths (−2^2 is −4), and group from the right (2^3^2 is 512). “50%” is 0.5, “5!” is a factorial, “7 mod 3” a remainder. Write “r = 2” to name a value and use it on later lines; “ans” is the previous result. Functions: sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, sqrt, cbrt, ln, log (base 10), log2, exp, abs, round, floor, ceil, sign, min, max. Constants: pi, e, tau, phi. Text after # is a comment. Results show up to 12 significant digits.',
  keywords: ['scientific calculator', 'math expression', 'online calculator', 'evaluate'],
  input: 'text',
  output: 'text',
  inputLabel: 'Calculations',
  example: '2 + 3 * 4\nr = 2.5  # radius\npi r^2\nsin(30) + 15%\n10!\nans / 1e6',
  params: [{ key: 'angles', type: 'select', label: 'Angles', default: 'deg', options: [{ value: 'deg', label: 'Degrees' }, { value: 'rad', label: 'Radians' }] }],
  run: async (text, params) => {
    const { calculate } = await import('./impl/calc');
    return calculate(text, params.angles === 'deg', (n) => formatNumber(n).replace(/,/g, ''));
  },
});

export const statisticsCalculator = defineTool({
  id: 'math.statistics',
  slug: 'statistics-calculator',
  category: 'math',
  title: 'Statistics calculator',
  summary: 'Paste numbers to get the mean, median, mode, standard deviation, variance, quartiles and range.',
  about:
    'Both standard deviations are shown and labelled: the sample one (dividing by n − 1) estimates a larger population from your data; the population one (dividing by n) describes exactly the values given. Quartiles use linear interpolation, the same as Excel’s QUARTILE.INC and R’s default. Numbers can be separated by spaces, line breaks, commas or semicolons; choose a decimal comma for numbers written like 3,5.',
  keywords: ['mean', 'median', 'mode', 'standard deviation', 'average', 'variance'],
  input: 'text',
  output: 'summary',
  inputLabel: 'Numbers',
  example: '4, 8, 15, 16, 23, 42\n8 15 4',
  params: [{ key: 'decimal', type: 'select', label: 'Decimal separator', default: 'point', options: [{ value: 'point', label: 'Point (3.5)' }, { value: 'comma', label: 'Comma (3,5)' }] }],
  run: async (text, params) => {
    const { parseNumbers, statistics } = await impl();
    return statistics(parseNumbers(text, params.decimal === 'comma'));
  },
});

/** This category's tools, in catalogue order. */
export default [calculator, percentageCalculator, statisticsCalculator];
