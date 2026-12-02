/**
 * Drafts: what someone has typed on a page, kept so that going Back, coming
 * back from another page or reloading does not lose it.
 *
 * Drafts live in sessionStorage: this tab only, gone when the tab is closed,
 * never sent anywhere. They are never shared or exported. Secret settings and
 * secret inputs (passwords, tokens) are never kept, and an input too large to
 * keep comfortably (over MAX_INPUT characters) is left out rather than
 * filling the browser's storage. Every read and write tolerates storage that
 * is unavailable (private modes, blocked site data): the page then works as
 * before, without drafts.
 */
import { useEffect, useRef } from 'react';
import { defaultParams, publicParams, sanitizeParams } from '../core/params';
import type { AnyTool, ParamValues } from '../core/types';

const PREFIX = 'unsaid:draft:';
/** Larger inputs are not kept: sessionStorage holds about 5 MB per site. */
export const MAX_INPUT = 1_000_000;

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readDraft(key: string): unknown {
  try {
    const text = storage()?.getItem(PREFIX + key);
    return text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

/** Store a draft, or remove it when `value` is undefined. */
export function writeDraft(key: string, value: unknown): void {
  try {
    if (value === undefined) storage()?.removeItem(PREFIX + key);
    else storage()?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: the page keeps working, the draft is just not kept.
    try {
      storage()?.removeItem(PREFIX + key);
    } catch {
      /* nothing more to do */
    }
  }
}

/** Remove every draft in this tab (the library's "Clear all data"). */
export function clearDrafts(): void {
  const s = storage();
  if (!s) return;
  try {
    for (const key of Object.keys(s)) if (key.startsWith(PREFIX)) s.removeItem(key);
  } catch {
    /* unavailable: nothing was kept */
  }
}

/**
 * Keep `value` as the draft under `key`, a moment after it last changed, and
 * at once when the page is left or hidden, so nothing typed is lost to the
 * delay. Not before `ready`, so the empty first render of a pre-rendered page
 * does not overwrite the draft it is about to restore.
 */
export function useDraft(key: string, value: unknown, ready: boolean, delayMs = 250): void {
  const latest = useRef({ key, value, ready });
  latest.current = { key, value, ready };
  const pending = useRef(false);
  const flush = () => {
    if (!pending.current || !latest.current.ready) return;
    pending.current = false;
    writeDraft(latest.current.key, latest.current.value);
  };
  useEffect(() => {
    if (!ready) return;
    pending.current = true;
    const timer = setTimeout(flush, delayMs);
    return () => clearTimeout(timer);
  }, [key, JSON.stringify(value) ?? '', ready]);
  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush(); // Leaving for another page of the app.
    };
  }, []);
}

/** A tool page's draft: its input (unless secret or too large) and its settings without secret ones. */
export interface ToolDraft {
  input: string;
  params: ParamValues;
}

const sameParams = (a: ParamValues, b: ParamValues) => Object.keys(a).every((k) => Object.is(a[k], b[k]));

/** What to store for a tool page, or undefined when there is nothing worth keeping. */
export function toolDraft(tool: AnyTool, input: string, params: ParamValues): ToolDraft | undefined {
  const kept = tool.secretInput || tool.input === 'bytes' || tool.input === null || input.length > MAX_INPUT ? '' : input;
  const publicValues = publicParams(tool.params, params);
  const defaults = publicParams(tool.params, defaultParams(tool.params));
  if (kept === '' && sameParams(publicValues, defaults)) return undefined;
  return { input: kept, params: publicValues };
}

/** Read a tool page's draft back, checking it like any untrusted input: settings are sanitised against the tool's schema. */
export function readToolDraft(tool: AnyTool): ToolDraft | undefined {
  const raw = readDraft(`tool:${tool.id}`);
  if (typeof raw !== 'object' || raw === null) return undefined;
  const { input, params } = raw as { input?: unknown; params?: unknown };
  return {
    input: typeof input === 'string' && !tool.secretInput ? input : '',
    params: sanitizeParams(tool.params, typeof params === 'object' && params !== null ? (params as Record<string, unknown>) : {}),
  };
}
