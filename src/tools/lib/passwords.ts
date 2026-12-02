/** Character sets for the password generator, shared by its entropy hint and its implementation. */
import type { ParamValues } from '../../core/types';

export const SETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!#$%&()*+,-./:;<=>?@[]^_{|}~',
} as const;
const AMBIGUOUS = /[Il1O0o|]/g;

export function charsets(params: ParamValues): string[] {
  const sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((k) => params[k] === true).map((k) => SETS[k] as string);
  return params.avoidAmbiguous ? sets.map((s) => s.replace(AMBIGUOUS, '')) : sets;
}

