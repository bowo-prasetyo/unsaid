/**
 * Runs a tool in a disposable Web Worker that is terminated when it takes
 * too long or the run is cancelled. Used for tools that declare `isolate`,
 * where user input can make the work unbounded (a regular expression that
 * backtracks catastrophically would otherwise freeze the tab).
 * docs/SPEC.md §5.4.
 */
import { runDirect, type ToolRunner } from './pipeline';
import { ToolError } from './types';
import { codeLanguage, tm } from '../i18n/messages';
import { locale } from '../i18n/locale';

export interface IsolateRequest {
  toolId: string;
  input: unknown;
  params: Record<string, unknown>;
  /** The interface language, and its translations of the tools' messages, so errors are in it. */
  lang: string;
  messages?: unknown;
  /** The locale numbers in messages are written for. */
  locale: string;
}

export type IsolateResponse = { ok: true; value: unknown } | { ok: false; message: string; userError: boolean };

export const runIsolated: ToolRunner = (tool, input, params, signal) => {
  if (!tool.isolate || typeof Worker === 'undefined') return runDirect(tool, input, params, signal);
  const { timeoutMs } = tool.isolate;
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./isolate.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
    };
    const onAbort = () => {
      finish();
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      finish();
      reject(new ToolError(tm('tools.isolate.timeout', 'Stopped after {{seconds}} s: this would take too long. A pattern with nested repetition, such as (a+)+, can take forever on some inputs.', { seconds: timeoutMs / 1000 })));
    }, timeoutMs);
    signal.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = (event: MessageEvent<IsolateResponse>) => {
      finish();
      const data = event.data;
      if (data.ok) resolve(data.value);
      else reject(data.userError ? new ToolError(data.message) : new Error(data.message));
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || 'The worker failed to start'));
    };
    const { lang, messages } = codeLanguage();
    worker.postMessage({ toolId: tool.id, input, params, lang, messages: messages?.tools ? { tools: messages.tools } : undefined, locale: locale() } satisfies IsolateRequest);
  });
};
