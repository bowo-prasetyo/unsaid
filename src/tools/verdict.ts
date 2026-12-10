import type { SummaryItem, Verdict } from '../core/types';

/**
 * A validator's verdict from the tones of its labelled results, so the words above the result
 * always agree with the list: any "fail" item makes it invalid, any "warn" item a warning.
 */
export function verdictFromTones(items: readonly SummaryItem[], words: { valid: () => string; warnings: () => string; invalid: () => string }): Verdict {
  if (items.some((i) => i.tone === 'fail')) return { ok: false, text: words.invalid() };
  return { ok: true, text: items.some((i) => i.tone === 'warn') ? words.warnings() : words.valid() };
}
