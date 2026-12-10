/**
 * Core types for the tool registry.
 *
 * Every tool is a function with a typed input and a typed output, plus a
 * small parameter schema. The tool page, the catalogue and the workflow
 * builder are all views over the same definition (docs/SPEC.md §5.1).
 */

/**
 * The kinds of value that flow between tools. Two tools can be chained when
 * the first one's output type equals the second one's input type; there are
 * no implicit conversions (docs/SPEC.md §5.2).
 */
export type ValueType = 'text' | 'table' | 'summary' | 'diff' | 'json' | 'bytes';

import type { JsonNode } from '../tools/lib/json';
export type { JsonNode };

/** Tabular data. Every row has exactly `columns.length` cells. Cells are text, so values such as 00123 stay exact. */
export interface Table {
  columns: string[];
  rows: string[][];
}

/** A short list of labelled results, e.g. word count statistics. Shown, copied and downloaded, but not chained (yet). */
export interface SummaryItem {
  label: string;
  value: string;
  /** Optional note shown next to the value, e.g. "Pass" or "Fail". */
  note?: string;
  /** Colours the note: a check that passed or failed, or a warning (valid, but some readers differ). */
  tone?: 'pass' | 'fail' | 'warn';
  /** Show the value in a monospace block, keeping line breaks (JSON, code). */
  code?: boolean;
  /** The value is a sentence or more (a validator's problem): shown under its label, as ordinary text. */
  prose?: boolean;
  /** A CSS color to show as a swatch next to the value. */
  swatch?: string;
}

/** One run of a diff: text both sides share, or text only the new or only the old side has. */
export interface DiffOp {
  op: 'equal' | 'insert' | 'delete';
  text: string;
}

/** The differences between two texts, as a list of runs that rebuild either side. */
export interface Diff {
  granularity: 'line' | 'word' | 'char';
  ops: DiffOp[];
}

/** Binary data, such as a pasted or dropped image. */
export interface Bytes {
  bytes: Uint8Array;
  /** Media type when known (detected from the content where possible), e.g. "image/png"; empty when unknown. */
  type: string;
  /** The file name it came from, if any. */
  name?: string;
}

export interface ValueMap {
  text: string;
  table: Table;
  summary: SummaryItem[];
  diff: Diff;
  /** Parsed JSON that keeps numbers exactly as written (src/tools/lib/json.ts). */
  json: JsonNode;
  bytes: Bytes;
}

/**
 * Types a tool page or a workflow can build from typed or pasted text: the
 * text itself, a table from CSV, or parsed JSON (src/tools/adapters.ts).
 */
export const FROM_TEXT: readonly ValueType[] = ['text', 'table', 'json'];

/**
 * The only implicit conversion between steps: JSON can feed a step that
 * reads text, as formatted JSON. It loses nothing (numbers are kept as
 * written), so a JSON-producing step can be followed by any text tool.
 */
export const canFeed = (from: ValueType, to: ValueType) => from === to || (from === 'json' && to === 'text');

export type ValueOf<T extends ValueType> = ValueMap[T];

/** A value together with its type, as it travels through a workflow. */
export type TypedValue = { [T in ValueType]: { type: T; value: ValueMap[T] } }[ValueType];

export type CategoryId = 'text' | 'developer' | 'data' | 'math' | 'datetime' | 'units' | 'color' | 'security' | 'images';

// ---------------------------------------------------------------------------
// Parameter schema. Small on purpose: it generates forms and validates input.
// ---------------------------------------------------------------------------

interface ParamBase {
  key: string;
  label: string;
  help?: string;
  /**
   * Secret parameters (keys, salts) are never written into share links or
   * exported workflows (docs/SPEC.md §6).
   */
  secret?: boolean;
  /** Hide the field when it does not apply to the other settings (hidden fields still keep and validate their value). */
  visibleWhen?: (values: ParamValues) => boolean;
}

export interface NumberParam extends ParamBase {
  type: 'number';
  default: number;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  /**
   * Reads text that is not a plain number, such as a value with its unit
   * ("5 ft 3 in"), into this setting's number, given the other settings.
   * Undefined when the text is not something it reads; an error says what
   * is wrong. Pure, like `run`.
   */
  read?: (text: string, values: ParamValues) => { value: number; note: string } | { error: string } | undefined;
}

export interface SelectParam extends ParamBase {
  type: 'select';
  default: string;
  options: readonly { value: string; label: string }[];
}

export interface BooleanParam extends ParamBase {
  type: 'boolean';
  default: boolean;
}

export interface TextParam extends ParamBase {
  type: 'text';
  default: string;
  placeholder?: string;
  /** Monospace input, for patterns and codes. */
  code?: boolean;
  /**
   * A multi-line text area. This is how a tool takes a second text (the text
   * to compare against, a key): it is a parameter, so in a workflow the main
   * input still flows from the previous step.
   */
  multiline?: boolean;
  /** Suggested values, offered as the user types (a datalist). Called in the browser only. */
  suggestions?: () => readonly string[];
  /** Returns an error message, or null when valid. */
  validate?: (value: string) => string | null;
}

export type ParamDef = NumberParam | SelectParam | BooleanParam | TextParam;
export type ParamValues = Record<string, number | string | boolean>;

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

export interface RunContext {
  signal: AbortSignal;
}

/** An error meant for the user, e.g. "Invalid JSON: expected ',' at line 3, column 5". */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}

export interface ToolDef<I extends ValueType | null, O extends ValueType> {
  /** Stable identifier used in saved workflows, "<category>.<name>". Never changes once published. */
  id: string;
  /** URL slug: the tool lives at /<slug>. Written the way people search ("json-formatter"). */
  slug: string;
  category: CategoryId;
  title: string;
  /** One sentence: shown in the catalogue and as the meta description. */
  summary: string;
  /** Longer explanation on the tool page: what it does exactly, and its edge cases. */
  about?: string;
  keywords?: readonly string[];
  /** Input type, or null for generators (password, unit converter) that only take parameters. */
  input: I;
  output: O;
  inputLabel?: string;
  /** Sample input for the "Try an example" button: text, CSV for tables, JSON text, or a data: URL for bytes. */
  example?: string;
  /** Settings that go with the example, applied by "Try an example" (e.g. the HMAC key from RFC 4231). */
  exampleParams?: ParamValues;
  params: readonly ParamDef[];
  /** Output is sensitive (passwords): never stored in history or put in URLs. */
  secretOutput?: boolean;
  /** Input is sensitive (passwords, tokens): never kept as a draft (src/ui/drafts.ts). */
  secretInput?: boolean;
  /** Output differs on every run (random generators): the page offers "Generate again". */
  random?: boolean;
  /**
   * Run in a disposable worker that is terminated after `timeoutMs`. For
   * tools where user input can make the work unbounded, such as a regular
   * expression that backtracks catastrophically (docs/SPEC.md §5.4).
   */
  isolate?: { timeoutMs: number };
  /**
   * Words the tool's code shows that come from data, such as unit names, by key. Translators get
   * them under tools.<id>.words.<key> (scripts/make-messages.mjs); the code looks them up with tm.
   */
  words?: Readonly<Record<string, string>>;
  /**
   * For tools that also check their input (validators): what a result means, e.g. "Well-formed XML."
   * or "Not valid CSV: see the problems below.", shown above the result and announced once. A function
   * of the result, so it is read in the page's language and agrees with what the result lists.
   */
  verdict?: (output: ValueMap[O]) => Verdict;
  /** A one-line hint computed from the parameters, e.g. a password's entropy. */
  hint?: (params: ParamValues) => string | null;
  run: (input: I extends ValueType ? ValueMap[I] : null, params: ParamValues, ctx: RunContext) => ValueMap[O] | Promise<ValueMap[O]>;
}

/** What a validator's result means: valid or not, in words. */
export interface Verdict {
  ok: boolean;
  text: string;
}

/** A tool with its types erased, as the registry stores it. */
export interface AnyTool extends Omit<ToolDef<ValueType | null, ValueType>, 'run' | 'verdict'> {
  run: (input: unknown, params: ParamValues, ctx: RunContext) => unknown;
  verdict?: (output: unknown) => Verdict;
}

/** Define a tool with full type checking of `run`, then erase its types for the registry. */
export function defineTool<I extends ValueType | null, O extends ValueType>(def: ToolDef<I, O>): AnyTool {
  return def as unknown as AnyTool;
}
