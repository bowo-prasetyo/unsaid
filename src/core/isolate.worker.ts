/// <reference lib="webworker" />
import { createRegistry } from '../tools';
import type { IsolateRequest, IsolateResponse } from './isolate';
import { ToolError, type ParamValues } from './types';
import { PSEUDO, setCodeLanguage, type Messages } from '../i18n/messages';
import { setLocale } from '../i18n/locale';

const registry = createRegistry();

self.onmessage = async (event: MessageEvent<IsolateRequest>) => {
  const { toolId, input, params, lang, messages, locale } = event.data;
  let response: IsolateResponse;
  try {
    setLocale(locale);
    setCodeLanguage(lang, messages as Messages | undefined, lang === PSEUDO ? (await import('../i18n/pseudo')).pseudo : undefined);
    const tool = registry.get(toolId);
    if (!tool) throw new Error(`Unknown tool ${toolId}`);
    const value = await tool.run(input, params as ParamValues, { signal: new AbortController().signal });
    response = { ok: true, value };
  } catch (error) {
    response = { ok: false, message: error instanceof Error ? error.message : String(error), userError: error instanceof ToolError };
  }
  self.postMessage(response);
};
