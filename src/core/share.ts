/**
 * The portable workflow format (docs/SPEC.md §4.4). The same JSON document is
 * used for exported files and, base64url-encoded, for share links in the URL
 * fragment, which browsers never send to the server.
 */
import { tm } from '../i18n/messages';
import { publicParams, sanitizeParams } from './params';
import type { ToolLookup } from './registry';
import type { Step } from './pipeline';

export const WORKFLOW_FORMAT = 'everyday-tools/workflow';
export const WORKFLOW_VERSION = 1;

export interface WorkflowDocument {
  format: typeof WORKFLOW_FORMAT;
  version: typeof WORKFLOW_VERSION;
  name?: string;
  steps: Step[];
  /** The workflow's input text. Only included when the user chooses to share it. */
  input?: string;
}

export function toDocument(steps: readonly Step[], registry: ToolLookup, options: { input?: string; name?: string } = {}): WorkflowDocument {
  return {
    format: WORKFLOW_FORMAT,
    version: WORKFLOW_VERSION,
    ...(options.name ? { name: options.name } : {}),
    steps: steps.map((s) => {
      const tool = registry.get(s.tool);
      return { tool: s.tool, params: tool ? publicParams(tool.params, s.params) : s.params };
    }),
    ...(options.input !== undefined ? { input: options.input } : {}),
  };
}

export class WorkflowFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkflowFormatError';
  }
}

/**
 * Parse and validate a workflow document from untrusted JSON. Unknown tools
 * are kept (the checker reports them) so a document from a newer version
 * still opens; parameters are sanitised against the tool's schema.
 */
export function fromDocument(data: unknown, registry: ToolLookup): WorkflowDocument {
  if (typeof data !== 'object' || data === null) throw new WorkflowFormatError(tm('tools.share.notObject', 'Not a workflow: expected a JSON object.'));
  const doc = data as Record<string, unknown>;
  if (doc.format !== WORKFLOW_FORMAT) throw new WorkflowFormatError(tm('tools.share.notWorkflow', 'Not a workflow file.'));
  if (doc.version !== WORKFLOW_VERSION) throw new WorkflowFormatError(tm('tools.share.version', 'Unsupported workflow version {{version}}.', { version: String(doc.version) }));
  if (!Array.isArray(doc.steps) || doc.steps.length > 100) throw new WorkflowFormatError(tm('tools.share.steps', 'A workflow needs a list of at most 100 steps.'));
  const steps: Step[] = doc.steps.map((raw: unknown) => {
    const s = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    if (typeof s.tool !== 'string') throw new WorkflowFormatError(tm('tools.share.stepTool', 'Every step needs a tool.'));
    const tool = registry.get(s.tool);
    const params = typeof s.params === 'object' && s.params !== null ? (s.params as Record<string, unknown>) : {};
    return { tool: s.tool, params: tool ? sanitizeParams(tool.params, params) : {} };
  });
  return {
    format: WORKFLOW_FORMAT,
    version: WORKFLOW_VERSION,
    ...(typeof doc.name === 'string' ? { name: doc.name.slice(0, 200) } : {}),
    steps,
    ...(typeof doc.input === 'string' ? { input: doc.input } : {}),
  };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Encode for the URL fragment: "#w=<base64url JSON>". */
export function encodeFragment(doc: WorkflowDocument): string {
  return `w=${toBase64Url(new TextEncoder().encode(JSON.stringify(doc)))}`;
}

/** Decode a fragment produced by encodeFragment; returns null when the fragment holds no workflow. */
export function decodeFragment(fragment: string, registry: ToolLookup): WorkflowDocument | null {
  const match = /(?:^#?|&)w=([A-Za-z0-9_-]+)/.exec(fragment);
  if (!match) return null;
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(match[1]!)));
  } catch {
    throw new WorkflowFormatError(tm('tools.share.damaged', 'This link is damaged: the workflow in it could not be read.'));
  }
  return fromDocument(json, registry);
}
