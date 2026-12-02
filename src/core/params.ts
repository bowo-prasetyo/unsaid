import type { ParamDef, ParamValues } from './types';

export function defaultParams(defs: readonly ParamDef[]): ParamValues {
  return Object.fromEntries(defs.map((d) => [d.key, d.default]));
}

/** Validate one value; returns an error message or null. */
export function validateParam(def: ParamDef, value: unknown): string | null {
  switch (def.type) {
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${def.label} must be a number`;
      if (def.integer && !Number.isInteger(value)) return `${def.label} must be a whole number`;
      if (def.min !== undefined && value < def.min) return `${def.label} must be at least ${def.min}`;
      if (def.max !== undefined && value > def.max) return `${def.label} must be at most ${def.max}`;
      return null;
    }
    case 'select':
      return typeof value === 'string' && def.options.some((o) => o.value === value)
        ? null
        : `${def.label} must be one of ${def.options.map((o) => o.value).join(', ')}`;
    case 'boolean':
      return typeof value === 'boolean' ? null : `${def.label} must be on or off`;
    case 'text':
      if (typeof value !== 'string') return `${def.label} must be text`;
      return def.validate ? def.validate(value) : null;
  }
}

/** Validate without throwing; returns a map of key -> message. */
export function paramErrors(defs: readonly ParamDef[], values: Partial<ParamValues>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const def of defs) {
    const error = validateParam(def, values[def.key] ?? def.default);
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
