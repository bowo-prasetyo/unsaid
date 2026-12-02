import { defineTool, ToolError, type SummaryItem } from '../core/types';
import { formatNumber } from '../core/values';

export function percentage(mode: string, x: number, y: number): SummaryItem[] {
  const f = formatNumber;
  switch (mode) {
    case 'of':
      return [{ label: `${f(x)}% of ${f(y)}`, value: f((x / 100) * y) }];
    case 'what': {
      if (y === 0) throw new ToolError('Cannot say what percentage of 0 a number is: dividing by zero has no answer.');
      return [{ label: `${f(x)} is this percentage of ${f(y)}`, value: `${f((x / y) * 100)}%` }];
    }
    case 'change': {
      if (x === 0) throw new ToolError('A change from 0 has no percentage: every change from zero would be infinitely large.');
      const change = ((y - x) / Math.abs(x)) * 100;
      return [
        { label: `Change from ${f(x)} to ${f(y)}`, value: `${change > 0 ? '+' : ''}${f(change)}%`, note: change > 0 ? 'increase' : change < 0 ? 'decrease' : 'no change' },
        { label: 'Difference', value: `${y - x > 0 ? '+' : ''}${f(y - x)}` },
      ];
    }
    case 'add':
      return [{ label: `${f(y)} plus ${f(x)}%`, value: f(y * (1 + x / 100)) }];
    case 'subtract':
      return [{ label: `${f(y)} minus ${f(x)}%`, value: f(y * (1 - x / 100)) }];
    default:
      throw new ToolError(`Unknown calculation "${mode}".`);
  }
}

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
  run: (_input, params) => percentage(String(params.mode), Number(params.x), Number(params.y)),
});
