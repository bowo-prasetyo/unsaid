/** Mathematics tool implementations, loaded when one of these tools first runs. */
import { tm } from '../../i18n/messages';
import { ToolError, type SummaryItem } from "../../core/types";
import { formatNumber } from "../../core/values";

export function percentage(mode: string, x: number, y: number): SummaryItem[] {
  const f = formatNumber;
  switch (mode) {
    case 'of':
      return [{ label: tm('tools.code.math.of', '{{x}}% of {{y}}', { x: f(x), y: f(y) }), value: f((x / 100) * y) }];
    case 'what': {
      if (y === 0) throw new ToolError(tm('tools.code.math.sayWhatPercentage', 'Cannot say what percentage of 0 a number is: dividing by zero has no answer.'));
      return [{ label: tm('tools.code.math.percentage', '{{x}} is this percentage of {{y}}', { x: f(x), y: f(y) }), value: `${f((x / y) * 100)}%` }];
    }
    case 'change': {
      if (x === 0) throw new ToolError(tm('tools.code.math.changeHasPercentage', 'A change from 0 has no percentage: every change from zero would be infinitely large.'));
      const change = ((y - x) / Math.abs(x)) * 100;
      return [
        { label: tm('tools.code.math.change', 'Change from {{x}} to {{y}}', { x: f(x), y: f(y) }), value: `${change > 0 ? '+' : ''}${f(change)}%`, note: change > 0 ? tm('tools.code.math.increase', 'increase') : change < 0 ? tm('tools.code.math.decrease', 'decrease') : tm('tools.code.math.noChange', 'no change') },
        { label: tm('tools.code.math.difference', 'Difference'), value: `${y - x > 0 ? '+' : ''}${f(y - x)}` },
      ];
    }
    case 'add':
      return [{ label: tm('tools.code.math.plus', '{{y}} plus {{x}}%', { y: f(y), x: f(x) }), value: f(y * (1 + x / 100)) }];
    case 'subtract':
      return [{ label: tm('tools.code.math.minus', '{{y}} minus {{x}}%', { y: f(y), x: f(x) }), value: f(y * (1 - x / 100)) }];
    default:
      throw new ToolError(tm('tools.code.math.unknownCalculation', 'Unknown calculation "{{mode}}".', { mode }));
  }
}

/** Numbers from free text: separated by spaces, line breaks, commas or semicolons (or only by spaces and semicolons when the decimal separator is a comma). */
export function parseNumbers(text: string, decimalComma: boolean): number[] {
  const tokens = text.split(decimalComma ? /[\s;]+/ : /[\s,;]+/).filter(Boolean);
  return tokens.map((t, i) => {
    const s = decimalComma ? t.replace(/\./g, '').replace(',', '.') : t;
    const n = Number(s);
    if (s.trim() === '' || !Number.isFinite(n)) throw new ToolError(tm('tools.code.math.valueNumber', '“{{text}}” (value {{n}}) is not a number.', { text: t, n: i + 1 }));
    return n;
  });
}

/** Quantile by linear interpolation between closest ranks (Excel QUARTILE.INC, R type 7). */
export function quantile(sorted: number[], p: number): number {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo]! + (h - lo) * ((sorted[Math.min(lo + 1, sorted.length - 1)] ?? sorted[lo]!) - sorted[lo]!);
}

export function statistics(values: number[]): SummaryItem[] {
  const n = values.length;
  if (n === 0) throw new ToolError(tm('tools.code.math.enterSomeNumbers', 'Enter some numbers.'));
  // Neumaier summation and Welford's algorithm keep rounding errors small.
  let sum = 0;
  let c = 0;
  let mean = 0;
  let m2 = 0;
  values.forEach((x, i) => {
    const t = sum + x;
    c += Math.abs(sum) >= Math.abs(x) ? sum - t + x : x - t + sum;
    sum = t;
    const delta = x - mean;
    mean += delta / (i + 1);
    m2 += delta * (x - mean);
  });
  sum += c;
  const sorted = [...values].sort((a, b) => a - b);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const modes = [...counts].filter(([, k]) => k === top).map(([v]) => v);
  const f = formatNumber;
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const sampleNote = tm('tools.code.math.needsTwo', 'Needs at least 2 values');
  return [
    { label: tm('tools.code.math.count', 'Count'), value: f(n) },
    { label: tm('tools.code.math.sum', 'Sum'), value: f(sum) },
    { label: tm('tools.code.math.mean', 'Mean'), value: f(mean) },
    { label: tm('tools.code.math.median', 'Median'), value: f(quantile(sorted, 0.5)) },
    { label: tm('tools.code.math.mode', 'Mode'), value: top === 1 ? tm('tools.code.math.none', 'none') : `${modes.slice(0, 10).map((m) => f(m)).join(', ')}${modes.length > 10 ? '…' : ''}`, note: top === 1 ? tm('tools.code.math.appearsOnce', 'every value appears once') : tm('tools.code.math.appears', 'appears {{n}} times', { n: top }) },
    { label: tm('tools.code.math.minimum', 'Minimum'), value: f(sorted[0]!) },
    { label: tm('tools.code.math.maximum', 'Maximum'), value: f(sorted[n - 1]!) },
    { label: tm('tools.code.math.range', 'Range'), value: f(sorted[n - 1]! - sorted[0]!) },
    n > 1 ? { label: tm('tools.code.math.standardDeviationSample', 'Standard deviation (sample)'), value: f(Math.sqrt(m2 / (n - 1))), note: tm('tools.code.math.dividesN', 'divides by n − 1') } : { label: tm('tools.code.math.standardDeviationSample', 'Standard deviation (sample)'), value: '—', note: sampleNote },
    { label: tm('tools.code.math.standardDeviationPopulation', 'Standard deviation (population)'), value: f(Math.sqrt(m2 / n)), note: tm('tools.code.math.dividesN2', 'divides by n') },
    n > 1 ? { label: tm('tools.code.math.varianceSample', 'Variance (sample)'), value: f(m2 / (n - 1)) } : { label: tm('tools.code.math.varianceSample', 'Variance (sample)'), value: '—', note: sampleNote },
    { label: tm('tools.code.math.variancePopulation', 'Variance (population)'), value: f(m2 / n) },
    { label: tm('tools.code.math.firstQuartileQ', 'First quartile (Q1)'), value: f(q1) },
    { label: tm('tools.code.math.thirdQuartileQ', 'Third quartile (Q3)'), value: f(q3) },
    { label: tm('tools.code.math.interquartileRange', 'Interquartile range'), value: f(q3 - q1) },
  ];
}
