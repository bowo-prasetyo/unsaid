import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../i18n/i18n';

/**
 * - running: working; `previous` is the last good result, still shown meanwhile.
 * - done: `value` is the result. When it is a failure (see `failed`), `previous` is the last good one.
 * - error: the run failed with `message`; `previous` is the last good result, if any.
 */
export type LiveState<T> =
  | { status: 'idle' }
  | { status: 'running'; previous?: T }
  | { status: 'done'; value: T; previous?: T }
  | { status: 'error'; message: string; previous?: T };

export interface LiveOptions<T> {
  /** Wait this long after the last change before running (default 120 ms). */
  delayMs?: number;
  /**
   * Wait this much longer before showing a failure (default 600 ms), so that
   * typing through a state that is briefly invalid (half-typed JSON) does
   * not flash an error, or announce one, on every keystroke. Meanwhile the
   * last good result stays on screen.
   */
  errorDelayMs?: number;
  /** A result that is itself a failure (a workflow with a failing step), treated like an error. */
  failed?: (value: T) => boolean;
}

/**
 * Runs `compute` whenever `deps` change, debounced, cancelling the previous
 * run. Results update as the user types without running on every keystroke.
 * `compute` returns undefined when there is nothing to run. It runs again when the language
 * changes, as results and errors have words in them.
 */
export function useLiveResult<T>(compute: (signal: AbortSignal) => Promise<T> | undefined, deps: readonly unknown[], options: LiveOptions<T> = {}): LiveState<T> {
  const { delayMs = 120, errorDelayMs = 600, failed } = options;
  const lang = useLanguage();
  const [state, setState] = useState<LiveState<T>>({ status: 'idle' });
  /** The last good result: kept through failures, forgotten when there is nothing to run. */
  const last = useRef<T | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    let errorTimer: ReturnType<typeof setTimeout> | undefined;
    const showFailure = (next: LiveState<T>) => {
      // Keep showing the last good result while the user may still be typing.
      errorTimer = setTimeout(() => !controller.signal.aborted && setState(next), errorDelayMs);
    };
    const timer = setTimeout(() => {
      const promise = compute(controller.signal);
      if (!promise) {
        last.current = undefined;
        setState({ status: 'idle' });
        return;
      }
      setState({ status: 'running', previous: last.current });
      promise.then(
        (value) => {
          if (controller.signal.aborted) return;
          if (failed?.(value)) return showFailure({ status: 'done', value, previous: last.current });
          last.current = value;
          setState({ status: 'done', value });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          showFailure({ status: 'error', message: error instanceof Error ? error.message : String(error), previous: last.current });
        },
      );
    }, delayMs);
    return () => {
      clearTimeout(timer);
      clearTimeout(errorTimer);
      controller.abort();
    };
  }, [...deps, lang]);
  return state;
}
