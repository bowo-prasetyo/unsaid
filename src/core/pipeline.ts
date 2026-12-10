/**
 * Workflows: a linear chain of tools. The workflow's input is text; each
 * step's input type must equal the previous step's output type
 * (docs/SPEC.md §5.3).
 */
import { tm } from '../i18n/messages';
import { toolTitle, typeName } from '../i18n/toolText';
import { sanitizeParams } from './params';
import type { Registry, ToolLookup } from './registry';
import { canFeed, FROM_TEXT, ToolError, type AnyTool, type ParamValues, type TypedValue, type ValueType, type Verdict } from './types';

export interface Step {
  tool: string;
  params: ParamValues;
}

/** Runs one tool. The UI swaps in a runner that isolates tools that ask for it (see isolate.ts). */
export type ToolRunner = (tool: AnyTool, input: unknown, params: ParamValues, signal: AbortSignal) => Promise<unknown>;

export const runDirect: ToolRunner = async (tool, input, params, signal) => tool.run(input, params, { signal });

/** The type a workflow starts with: what the user types or pastes. */
export const WORKFLOW_INPUT: ValueType = 'text';

/**
 * A check: a validator, whose result is a report with a verdict. In a workflow it passes on what it
 * was given, unchanged, when the verdict is valid (warnings included), and stops the workflow when
 * it is not (docs/SPEC.md §4.3).
 */
export const isCheck = (tool: Pick<AnyTool, 'output' | 'verdict'>): boolean => tool.output === 'summary' && tool.verdict !== undefined;

/**
 * The type a step passes on, given the type before it. A check passes on what it was given: as the
 * first step, what it read from the workflow's text (a table or JSON); later, the previous step's
 * value as it was, before any conversion to the text the check reads.
 */
export function passesOn(tool: Pick<AnyTool, 'input' | 'output' | 'verdict'>, before: ValueType, first: boolean): ValueType {
  if (!isCheck(tool) || tool.input === null) return tool.output;
  return first ? tool.input : before;
}

/** The type flowing out of step `i` (or into the first step when i = -1), as far as the chain is known. */
export function typeAfter(steps: readonly Step[], i: number, registry: ToolLookup): ValueType {
  let type: ValueType = WORKFLOW_INPUT;
  for (let j = 0; j <= i; j++) {
    const tool = registry.get(steps[j]!.tool);
    if (tool) type = passesOn(tool, type, j === 0);
  }
  return type;
}

/**
 * Type-check a chain. Returns one entry per step: an error message, or null
 * when the step is valid. A step after an invalid one is checked against the
 * invalid step's declared output, so one mistake reports one error.
 */
export function checkSteps(steps: readonly Step[], registry: ToolLookup): (string | null)[] {
  let previous: ValueType | null = WORKFLOW_INPUT;
  return steps.map((step, i) => {
    const tool = registry.get(step.tool);
    if (!tool) {
      previous = null;
      return tm('tools.pipeline.unknownTool', 'Unknown tool "{{tool}}"', { tool: step.tool });
    }
    const expected = previous;
    previous = expected === null && i > 0 && isCheck(tool) ? null : passesOn(tool, expected ?? WORKFLOW_INPUT, i === 0);
    if (tool.input === null) return i === 0 ? null : tm('tools.pipeline.noInput', '{{tool}} takes no input, so it can only be the first step', { tool: toolTitle(tool) });
    if (i === 0)
      return FROM_TEXT.includes(tool.input)
        ? null
        : tm('tools.pipeline.notFirst', '{{tool}} needs {{type}}, which cannot be typed as text, so it cannot be the first step', { tool: toolTitle(tool), type: typeName(tool.input) });
    if (expected === null) return null;
    if (!canFeed(expected, tool.input))
      return tm('tools.pipeline.mismatch', '{{tool}} needs {{type}} but the previous step gives {{given}}', { tool: toolTitle(tool), type: typeName(tool.input), given: typeName(expected) });
    return null;
  });
}

/** Tools that can follow a step producing `type` (or start a workflow when `first`). */
export function compatibleTools(registry: Registry, type: ValueType, first: boolean): AnyTool[] {
  return registry.list().filter((t) => (first ? t.input === null || FROM_TEXT.includes(t.input) : t.input !== null && canFeed(type, t.input)));
}

/** How a workflow turns its text input into the first step's input, and JSON into text between steps. */
export interface Adapters {
  fromText: (type: ValueType, text: string) => Promise<unknown>;
  jsonAsText: (value: never) => string;
}

export type StepResult =
  /** verdict: set for a check, whose result is its report. */
  | { status: 'ok'; result: TypedValue; ms: number; verdict?: Verdict }
  /** report: a check's report, when the check is what stopped the workflow. */
  | { status: 'error'; message: string; report?: TypedValue }
  /** Not run because an earlier step failed or the chain is invalid. */
  | { status: 'skipped' };

/** Run every step in order, recording each one's result so the UI can show a preview per step. */
export async function runSteps(
  input: string,
  steps: readonly Step[],
  registry: ToolLookup,
  options: { signal: AbortSignal; runner?: ToolRunner; adapters?: Adapters },
): Promise<StepResult[]> {
  const runner = options.runner ?? runDirect;
  const errors = checkSteps(steps, registry);
  const results: StepResult[] = [];
  let current: unknown = input;
  let currentType: ValueType = WORKFLOW_INPUT;
  let failed = false;
  for (const [i, step] of steps.entries()) {
    const tool = registry.get(step.tool);
    if (failed || !tool || errors[i]) {
      results.push(errors[i] && !failed ? { status: 'error', message: errors[i]! } : { status: 'skipped' });
      failed = true;
      continue;
    }
    const started = performance.now();
    try {
      const params = sanitizeParams(tool.params, step.params);
      let value = current;
      if (tool.input !== null && tool.input !== currentType) {
        if (!options.adapters) throw new ToolError(tm('tools.pipeline.needs', '{{tool}} needs {{type}}', { tool: toolTitle(tool), type: typeName(tool.input) }));
        value = i === 0 ? await options.adapters.fromText(tool.input, current as string) : options.adapters.jsonAsText(current as never);
      }
      const out = await runner(tool, tool.input === null ? null : value, params, options.signal);
      const result = { type: tool.output, value: out } as TypedValue;
      if (isCheck(tool)) {
        const verdict = tool.verdict!(out);
        if (!verdict.ok) {
          results.push({ status: 'error', message: tm('tools.pipeline.checkFailed', '{{verdict}} The workflow stops here.', { verdict: verdict.text }), report: result });
          failed = true;
          continue;
        }
        // What was checked goes on: the value as read from the workflow's text, or as the previous step gave it.
        if (i === 0) current = value;
        currentType = passesOn(tool, currentType, i === 0);
        results.push({ status: 'ok', result, ms: performance.now() - started, verdict });
        continue;
      }
      current = out;
      currentType = tool.output;
      results.push({ status: 'ok', result, ms: performance.now() - started });
    } catch (error) {
      if (options.signal.aborted) throw error;
      results.push({ status: 'error', message: errorMessage(error) });
      failed = true;
    }
  }
  return results;
}

/** A message fit for the user. Unexpected errors keep their message but are marked as such. */
export function errorMessage(error: unknown): string {
  if (error instanceof ToolError) return error.message;
  if (error instanceof Error) return tm('tools.pipeline.unexpected', 'Unexpected error: {{message}}', { message: error.message });
  return tm('tools.pipeline.unexpectedBare', 'Unexpected error');
}
