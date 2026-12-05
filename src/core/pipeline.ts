/**
 * Workflows: a linear chain of tools. The workflow's input is text; each
 * step's input type must equal the previous step's output type
 * (docs/SPEC.md §5.3).
 */
import { tm } from '../i18n/messages';
import { toolTitle, typeName } from '../i18n/toolText';
import { sanitizeParams } from './params';
import type { Registry, ToolLookup } from './registry';
import { canFeed, FROM_TEXT, ToolError, type AnyTool, type ParamValues, type TypedValue, type ValueType } from './types';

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
    previous = tool.output;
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
  | { status: 'ok'; result: TypedValue; ms: number }
  | { status: 'error'; message: string }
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
      current = await runner(tool, tool.input === null ? null : value, params, options.signal);
      currentType = tool.output;
      results.push({ status: 'ok', result: { type: tool.output, value: current } as TypedValue, ms: performance.now() - started });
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
