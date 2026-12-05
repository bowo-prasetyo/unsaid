import { tm } from '../i18n/messages';
import { paramLabel } from '../i18n/toolText';
import type { ParamDef, ParamValues } from './types';

export function defaultParams(defs: readonly ParamDef[]): ParamValues {
  return Object.fromEntries(defs.map((d) => [d.key, d.default]));
}

/** Validate one value; returns an error message or null. `toolId` names the setting in the reader's language. */
export function validateParam(def: ParamDef, value: unknown, toolId?: string): string | null {
  const label = toolId ? paramLabel(toolId, def) : def.label;
  switch (def.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return tm('tools.params.number', '{{label}} must be a number', { label });
      if (def.integer && !Number.isInteger(value)) return tm('tools.params.whole', '{{label}} must be a whole number', { label });
      if (def.min !== undefined && value < def.min) return tm('tools.params.min', '{{label}} must be at least {{min}}', { label, min: def.min });
      if (def.max !== undefined && value > def.max) return tm('tools.params.max', '{{label}} must be at most {{max}}', { label, max: def.max });
      return null;
    }
    case 'select':
      return typeof value === 'string' && def.options.some((o) => o.value === value)
        ? null
        : tm('tools.params.oneOf', '{{label}} must be one of {{values}}', { label, values: def.options.map((o) => o.value).join(', ') });
    case 'boolean':
      return typeof value === 'boolean' ? null : tm('tools.params.onOff', '{{label}} must be on or off', { label });
    case 'text':
      if (typeof value !== 'string') return tm('tools.params.text', '{{label}} must be text', { label });
      return def.validate ? def.validate(value) : null;
  }
}

/** Validate without throwing; returns a map of key -> message, in the reader's language when `toolId` is given. */
export function paramErrors(defs: readonly ParamDef[], values: Partial<ParamValues>, toolId?: string): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const def of defs) {
    const error = validateParam(def, values[def.key] ?? def.default, toolId);
    if (error) errors[def.key] = error;
  }
  return errors;
}

/**
 * Merge values over the defaults. Unknown keys are dropped and invalid values
 * fall back to the default, so workflows saved by an older version keep
 * loading after a parameter changes.
 */
export function sanitizeParams(defs: readonly ParamDef[], values: Partial<Record<string, unknown>> = {}): ParamValues {
  const out: ParamValues = {};
  for (const def of defs) {
    const value = values[def.key];
    out[def.key] = value !== undefined && validateParam(def, value) === null ? (value as ParamValues[string]) : def.default;
  }
  return out;
}

/** Parameters with the secret ones removed, for share links and exports. */
export function publicParams(defs: readonly ParamDef[], values: ParamValues): ParamValues {
  const secret = new Set(defs.filter((d) => d.secret).map((d) => d.key));
  return Object.fromEntries(Object.entries(values).filter(([k]) => !secret.has(k)));
}
