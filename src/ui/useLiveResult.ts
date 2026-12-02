import { useEffect, useRef, useState } from 'react';

export type LiveState<T> = { status: 'idle' } | { status: 'running'; previous?: T } | { status: 'done'; value: T } | { status: 'error'; message: string };

/**
 * Runs `compute` whenever `deps` change, debounced, cancelling the previous
 * run. Results update as the user types without running on every keystroke.
 * `compute` returns undefined when there is nothing to run.
 */
export function useLiveResult<T>(compute: (signal: AbortSignal) => Promise<T> | undefined, deps: readonly unknown[], delayMs = 120): LiveState<T> {
  const [state, setState] = useState<LiveState<T>>({ status: 'idle' });
  const last = useRef<T | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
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
          last.current = value;
          setState({ status: 'done', value });
        },
        (error: unknown) => {
          if (controller.signal.aborted) return;
          last.current = undefined;
          setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
        },
      );
    }, delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, deps);
  return state;
}
