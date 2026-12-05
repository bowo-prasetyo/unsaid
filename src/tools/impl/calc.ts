/**
 * A small calculator language, parsed by hand (no eval, which the CSP
 * forbids anyway). One expression or assignment per line:
 *
 *   2 + 3 * 4          precedence as in maths: ^ before * / before + -
 *   -2^2               is -4: the power binds tighter than the minus
 *   2^3^2              is 512: powers group from the right
 *   50%                is 0.5
 *   5!                 factorial
 *   7 mod 3            remainder
 *   2pi, 3(4 + 1)      implicit multiplication
 *   r = 2              assignment; later lines can use r, and ans is the last result
 *   sin(30)            trigonometry in degrees or radians (a setting)
 */
import { tm } from '../../i18n/messages';
import { ToolError } from '../../core/types';

type Token = { type: 'num'; value: number; pos: number } | { type: 'id'; value: string; pos: number } | { type: 'op'; value: string; pos: number };

const CONSTANTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E, tau: 2 * Math.PI, τ: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2, φ: (1 + Math.sqrt(5)) / 2 };

export class CalcError extends ToolError {
  constructor(
    message: string,
    public readonly pos: number,
  ) {
    super(message);
  }
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  const re = /\s+|(\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([\p{L}_][\p{L}\p{N}_]*)|(\*\*|[-+*/^%!(),=×÷−])/uy;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) throw new CalcError(`unexpected "${src[pos]}"`, pos);
    if (m[1]) tokens.push({ type: 'num', value: Number(m[1].replace(/_/g, '')), pos });
    else if (m[2]) tokens.push({ type: 'id', value: m[2], pos });
    else if (m[3]) tokens.push({ type: 'op', value: ({ '**': '^', '×': '*', '÷': '/', '−': '-' } as Record<string, string>)[m[3]] ?? m[3], pos });
    pos = re.lastIndex;
  }
  return tokens;
}

export interface CalcContext {
  degrees: boolean;
  variables: Map<string, number>;
}

function factorial(n: number, pos: number): number {
  if (!Number.isInteger(n) || n < 0) throw new CalcError(tm('tools.code.calc.factorialWhole', 'factorial needs a whole number of at least 0'), pos);
  if (n > 170) throw new CalcError(tm('tools.code.calc.factorialLarge', 'factorial of more than 170 is too large to represent'), pos);
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

export function evaluate(src: string, ctx: CalcContext): { value: number; assigned?: string } {
  const tokens = tokenize(src);
  let i = 0;
  const peek = () => tokens[i];
  const isOp = (v: string) => peek()?.type === 'op' && peek()!.value === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new CalcError(`expected "${v}"`, peek()?.pos ?? src.length);
    i++;
  };
  const toRad = (x: number) => (ctx.degrees ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (ctx.degrees ? (x * 180) / Math.PI : x);
  // Exact values at the angles people type most, so sin(180) is 0, not 1.2e-16.
  const trig = (f: (x: number) => number) => (x: number) => {
    const r = f(toRad(x));
    return Math.abs(r) < 1e-15 ? 0 : Math.abs(r - Math.round(r)) < 1e-15 ? Math.round(r) : r;
  };
  const FUNCTIONS: Record<string, (...args: number[]) => number> = {
    sin: trig(Math.sin),
    cos: trig(Math.cos),
    tan: (x) => {
      if (ctx.degrees && ((x % 180) + 180) % 180 === 90) throw new ToolError(tm('tools.code.calc.tanUndefined', 'tan({{x}}) is undefined', { x }));
      return trig(Math.tan)(x);
    },
    asin: (x) => fromRad(Math.asin(x)),
    acos: (x) => fromRad(Math.acos(x)),
    atan: (x) => fromRad(Math.atan(x)),
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    ln: Math.log,
    log: Math.log10,
    log2: Math.log2,
    exp: Math.exp,
    abs: Math.abs,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
    sign: Math.sign,
    min: Math.min,
    max: Math.max,
  };

  const expression = (): number => {
    let v = term();
    while (isOp('+') || isOp('-')) {
      const op = tokens[i++]!.value;
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const startsFactor = () => {
    const t = peek();
    return t !== undefined && (t.type === 'num' || (t.type === 'id' && t.value !== 'mod') || (t.type === 'op' && t.value === '('));
  };
  const term = (): number => {
    let v = unary();
    while (true) {
      const t = peek();
      if (isOp('*') || isOp('/')) {
        i++;
        const r = unary();
        if (t!.value === '/' && r === 0) throw new CalcError(tm('tools.code.calc.divisionByZero', 'division by zero'), t!.pos);
        v = t!.value === '*' ? v * r : v / r;
      } else if (t?.type === 'id' && t.value === 'mod') {
        i++;
        const r = unary();
        if (r === 0) throw new CalcError(tm('tools.code.calc.remainderByZero', 'remainder of division by zero'), t.pos);
        v = ((v % r) + r) % r;
      } else if (startsFactor()) {
        v *= unary(); // implicit multiplication: 2pi, 3(4 + 1)
      } else return v;
    }
  };
  const unary = (): number => {
    if (isOp('-')) return i++, -unary();
    if (isOp('+')) return i++, unary();
    return power();
  };
  const power = (): number => {
    const base = postfix();
    if (isOp('^')) {
      const t = tokens[i++]!;
      const exponent = unary(); // right-associative, and 2^-1 works
      const r = base ** exponent;
      if (Number.isNaN(r)) throw new CalcError(tm('tools.code.calc.powerNoResult', 'this power has no real result'), t.pos);
      return r;
    }
    return base;
  };
  const postfix = (): number => {
    let v = primary();
    while (isOp('!') || isOp('%')) {
      const t = tokens[i++]!;
      v = t.value === '!' ? factorial(v, t.pos) : v / 100;
    }
    return v;
  };
  const primary = (): number => {
    const t = peek();
    if (!t) throw new CalcError(tm('tools.code.calc.endsEarly', 'expression ends too early'), src.length);
    if (t.type === 'num') return i++, t.value;
    if (t.type === 'op' && t.value === '(') {
      i++;
      const v = expression();
      expect(')');
      return v;
    }
    if (t.type === 'id') {
      i++;
      const name = t.value.toLowerCase();
      if (FUNCTIONS[name] && isOp('(')) {
        i++;
        const args = [expression()];
        while (isOp(',')) i++, args.push(expression());
        expect(')');
        const fn = FUNCTIONS[name]!;
        if (!['min', 'max'].includes(name) && args.length !== 1) throw new CalcError(tm('tools.code.calc.oneValue', '{{name}} takes one value', { name }), t.pos);
        const r = fn(...args);
        if (Number.isNaN(r)) throw new CalcError(tm('tools.code.calc.noResult', '{{call}} has no real result', { call: `${name}(${args.join(', ')})` }), t.pos);
        return r;
      }
      if (FUNCTIONS[name]) throw new CalcError(tm('tools.code.calc.needsBrackets', '{{name}} needs brackets, as in {{name}}(2)', { name }), t.pos);
      if (ctx.variables.has(t.value)) return ctx.variables.get(t.value)!;
      if (name in CONSTANTS) return CONSTANTS[name]!;
      throw new CalcError(tm('tools.code.calc.unknownName', 'unknown name "{{name}}"', { name: t.value }), t.pos);
    }
    throw new CalcError(`unexpected "${t.value}"`, t.pos);
  };

  // Assignment: name = expression
  let assigned: string | undefined;
  if (tokens[0]?.type === 'id' && tokens[1]?.type === 'op' && tokens[1].value === '=') {
    assigned = tokens[0].value;
    if (assigned.toLowerCase() in FUNCTIONS || assigned.toLowerCase() === 'mod') throw new CalcError(tm('tools.code.calc.functionName', '"{{name}}" is a function name', { name: assigned }), 0);
    i = 2;
  }
  if (tokens.length === i) throw new CalcError(tm('tools.code.calc.empty', 'expression is empty'), src.length);
  const value = expression();
  if (i < tokens.length) throw new CalcError(`unexpected "${tokens[i]!.value}"`, tokens[i]!.pos);
  if (!Number.isFinite(value)) throw new CalcError(tm('tools.code.calc.tooLarge', 'the result is too large'), 0);
  if (assigned) ctx.variables.set(assigned, value);
  ctx.variables.set('ans', value);
  return { value, assigned };
}

/** Evaluate each line; errors stay on their line so the others still work. */
export function calculate(text: string, degrees: boolean, format: (n: number) => string): string {
  const ctx: CalcContext = { degrees, variables: new Map() };
  return text
    .split(/\r?\n/)
    .map((line) => {
      const hash = line.indexOf('#');
      const src = hash < 0 ? line : line.slice(0, hash);
      const comment = hash < 0 ? '' : `  ${line.slice(hash).trim()}`;
      if (src.trim() === '') return line;
      try {
        const { value } = evaluate(src, ctx);
        return `${src.trimEnd()} = ${format(value)}${comment}`;
      } catch (error) {
        const msg = error instanceof CalcError ? tm('tools.code.calc.atColumn', '{{problem}} at column {{column}}', { problem: error.message, column: error.pos + 1 }) : error instanceof Error ? error.message : String(error);
        return `${src.trimEnd()}  ⚠ ${msg}${comment}`;
      }
    })
    .join('\n');
}
