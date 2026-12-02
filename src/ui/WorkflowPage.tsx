import { useEffect, useId, useRef, useState } from 'react';
import { defaultParams, paramErrors } from '../core/params';
import { runIsolated } from '../core/isolate';
import { checkSteps, compatibleTools, runSteps, WORKFLOW_INPUT, type Step, type StepResult } from '../core/pipeline';
import { decodeFragment, encodeFragment, fromDocument, toDocument, WorkflowFormatError } from '../core/share';
import type { ValueType } from '../core/types';
import { Link } from './Link';
import { ParamForm } from './ParamForm';
import { fromText, jsonAsText } from '../tools/adapters';
import { getRegistry } from './registry';

/** The full registry: pages.ts loads every category before this page renders. */
const reg = getRegistry;
import { downloadText as download } from './download';
import { libraryPath, toolPath, workflowPath } from './router';
import { saveWorkflow, useLibrary } from './storage';
import { useLiveResult } from './useLiveResult';
import { ValueActions, ValueView } from './ValueView';

interface EditorStep extends Step {
  /** Stable React key: steps can be reordered. */
  key: number;
  /**
   * Settings of the other tools this step has had, so trying another tool
   * and coming back (as arrowing through the list does) keeps them.
   * Never saved or shared.
   */
  earlier?: Record<string, Step['params']>;
}

let nextKey = 1;
const editorStep = (tool: string, params?: Step['params']): EditorStep => {
  const def = reg().get(tool);
  return { key: nextKey++, tool, params: params ?? (def ? defaultParams(def.params) : {}) };
};

const EXAMPLES: { name: string; input: string; steps: [string, Step['params']?][] }[] = [
  {
    name: 'JSON → CSV',
    input: '[\n  {"id": "00123", "name": "Ada", "score": 98.50},\n  {"id": "00124", "name": "Grace; Hopper", "score": 12345678901234567890}\n]',
    steps: [['data.json-to-table'], ['data.table-to-csv']],
  },
  {
    name: 'CSV → JSON',
    input: 'id;name;active\n00123;Ada;true\n00124;Grace;false',
    steps: [['data.csv-to-table'], ['data.table-to-json']],
  },
  {
    name: 'Emails in text → CSV',
    input: 'Contact ada@example.com or grace@example.org before 2026-12-31.',
    steps: [['developer.regex'], ['data.table-to-csv']],
  },
];

/** The type flowing out of step `i` (or into the first step when i = -1), when the chain up to it is valid. */
function typeAfter(steps: readonly Step[], i: number): ValueType {
  let type: ValueType = WORKFLOW_INPUT;
  for (let j = 0; j <= i; j++) type = reg().get(steps[j]!.tool)?.output ?? type;
  return type;
}


export function WorkflowPage() {
  const [input, setInput] = useState('');
  const [steps, setSteps] = useState<EditorStep[]>([]);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [shareInput, setShareInput] = useState(false);
  const [name, setName] = useState('');
  const [savedId, setSavedId] = useState<string | undefined>();
  const { library, loaded } = useLibrary();
  const saved = savedId ? library.workflows.find((w) => w.id === savedId) : undefined;
  const fileInput = useRef<HTMLInputElement>(null);
  const id = useId();

  // A shared workflow arrives in the URL fragment. Read it after hydration, so the pre-rendered page matches.
  useEffect(() => {
    const load = () => {
      try {
        const doc = decodeFragment(window.location.hash, reg());
        if (!doc) return;
        setSteps(doc.steps.map((s) => editorStep(s.tool, s.params)));
        if (doc.input !== undefined) setInput(doc.input);
        // Opened from the library: saving again updates that workflow.
        const savedMatch = /[#&]saved=([^&]+)/.exec(window.location.hash);
        setSavedId(savedMatch ? decodeURIComponent(savedMatch[1]!) : undefined);
        setName(doc.name ?? '');
        if (doc.input !== undefined) setShareInput(true);
        setMessage(null);
      } catch (error) {
        setMessage({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
      }
    };
    load();
    window.addEventListener('hashchange', load);
    return () => window.removeEventListener('hashchange', load);
  }, []);

  const checks = checkSteps(steps, reg());
  const paramProblems = steps.map((s) => {
    const tool = reg().get(s.tool);
    return tool ? paramErrors(tool.params, s.params) : {};
  });
  const runnable = steps.length > 0 && checks.every((c) => c === null) && paramProblems.every((p) => Object.keys(p).length === 0);
  const needsInput = reg().get(steps[0]?.tool ?? '')?.input !== null;

  const state = useLiveResult<StepResult[]>(
    (signal) => (runnable && (!needsInput || input !== '') ? runSteps(input, steps, reg(), { signal, runner: runIsolated, adapters: { fromText, jsonAsText } }) : undefined),
    [input, steps, runnable, needsInput],
  );
  const results = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;

  const update = (i: number, change: Partial<Step>) => setSteps((s) => s.map((step, j) => (j === i ? { ...step, ...change } : step)));
  const changeTool = (i: number, tool: string) =>
    setSteps((s) =>
      s.map((step, j) => {
        if (j !== i || step.tool === tool) return step;
        const earlier = { ...step.earlier, [step.tool]: step.params };
        return { ...step, tool, params: earlier[tool] ?? defaultParams(reg().get(tool)?.params ?? []), earlier };
      }),
    );
  const [toAdd, setToAdd] = useState('');
  const [added, setAdded] = useState('');
  const addStep = () => {
    const tool = reg().get(toAdd);
    if (!tool) return;
    setSteps((s) => [...s, editorStep(tool.id)]);
    setAdded(`Added step ${steps.length + 1}: ${tool.title}.`);
    setToAdd('');
  };
  const move = (i: number, by: -1 | 1) =>
    setSteps((s) => {
      const next = [...s];
      [next[i], next[i + by]] = [next[i + by]!, next[i]!];
      return next;
    });

  const loadExample = (ex: (typeof EXAMPLES)[number]) => {
    setSteps(ex.steps.map(([tool, params]) => editorStep(tool, params ? { ...defaultParams(reg().get(tool)!.params), ...params } : undefined)));
    setInput(ex.input);
    setSavedId(undefined);
    setName(ex.name);
    setMessage(null);
  };

  const share = async () => {
    const fragment = encodeFragment(toDocument(steps, reg(), shareInput ? { input } : {}));
    const url = new URL(workflowPath(fragment), window.location.href).href;
    window.history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      setMessage({ kind: 'info', text: 'Link copied. Everything is inside the link itself; nothing was uploaded.' });
    } catch {
      setMessage({ kind: 'info', text: 'The link is now in the address bar: copy it from there.' });
    }
  };

  const importFile = async (file: File) => {
    try {
      const doc = fromDocument(JSON.parse(await file.text()), reg());
      setSteps(doc.steps.map((s) => editorStep(s.tool, s.params)));
      if (doc.input !== undefined) setInput(doc.input);
      setMessage({ kind: 'info', text: `Imported ${doc.name ?? file.name}.` });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof WorkflowFormatError ? error.message : `Could not read ${file.name}: it is not a workflow file.` });
    }
  };

  const save = async (asNew: boolean) => {
    const finalName = name.trim() || 'Untitled workflow';
    const id = await saveWorkflow(finalName, toDocument(steps, reg(), { name: finalName, ...(shareInput ? { input } : {}) }), asNew ? undefined : savedId);
    setSavedId(id);
    setName(finalName);
    setMessage({ kind: 'info', text: `Saved “${finalName}” in your library, in this browser.` });
  };

  const lastType = typeAfter(steps, steps.length - 1);
  const addable = compatibleTools(reg(), lastType, steps.length === 0);

  return (
    <article className="workflow">
      <h1>Workflow builder</h1>
      <p className="lead">Chain tools together. Each step works on the previous step’s result, and every result updates as you type.</p>

      <div className="actions">
        <span className="muted">Examples:</span>
        {EXAMPLES.map((ex) => (
          <button key={ex.name} type="button" onClick={() => loadExample(ex)}>
            {ex.name}
          </button>
        ))}
      </div>

      {message && (
        <p className={message.kind === 'error' ? 'error' : 'info'} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      {(steps.length === 0 || needsInput) && (
        <section className="panel" aria-labelledby={`${id}-input-h`}>
          <h2 id={`${id}-input-h`}>Input</h2>
          <label htmlFor={`${id}-input`} className="visually-hidden">
            Workflow input
          </label>
          <textarea id={`${id}-input`} className="input" rows={8} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Paste or type text here" />
        </section>
      )}

      <ol className="steps">
        {steps.map((step, i) => {
          const tool = reg().get(step.tool);
          const result = results?.[i];
          const choices = compatibleTools(reg(), typeAfter(steps, i - 1), i === 0);
          const prefix = `${id}-s${step.key}`;
          return (
            <li key={step.key} className="panel step" aria-labelledby={`${prefix}-h`}>
              <div className="step-head">
                <h2 id={`${prefix}-h`}>Step {i + 1}</h2>
                <label htmlFor={`${prefix}-tool`} className="visually-hidden">
                  Tool for step {i + 1}
                </label>
                <select
                  id={`${prefix}-tool`}
                  value={step.tool}
                  onChange={(e) => changeTool(i, e.target.value)}
                >
                  {!choices.some((t) => t.id === step.tool) && <option value={step.tool}>{tool?.title ?? step.tool} (does not fit here)</option>}
                  {choices.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <div className="step-buttons">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`}>
                    ↑
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label={`Move step ${i + 1} down`}>
                    ↓
                  </button>
                  <button type="button" onClick={() => setSteps((s) => s.filter((_, j) => j !== i))} aria-label={`Remove step ${i + 1}`}>
                    Remove
                  </button>
                </div>
              </div>
              {tool && (
                <p className="muted">
                  {tool.summary} <Link href={toolPath(tool.slug)}>Open tool</Link>
                </p>
              )}
              {checks[i] && (
                <p className="error" role="alert">
                  {checks[i]}
                </p>
              )}
              {tool && <ParamForm idPrefix={prefix} defs={tool.params} values={step.params} errors={paramProblems[i]!} onChange={(params) => update(i, { params })} />}
              {result?.status === 'ok' && (
                <div className="step-result">
                  <h3 className="visually-hidden">Result of step {i + 1}</h3>
                  <ValueView value={result.result} label={`Result of step ${i + 1}`} />
                  <ValueActions value={result.result} fileName={`step-${i + 1}-${tool?.slug ?? 'result'}`} />
                </div>
              )}
              {result?.status === 'error' && (
                <p className="error" role="alert">
                  {result.message}
                </p>
              )}
              {result?.status === 'skipped' && <p className="muted">Waiting for the steps above.</p>}
            </li>
          );
        })}
      </ol>

      <section className="panel" aria-labelledby={`${id}-add-h`}>
        <h2 id={`${id}-add-h`}>{steps.length === 0 ? 'Add the first step' : 'Add a step'}</h2>
        {addable.length === 0 ? (
          <p className="muted">No tool takes a {lastType} as input yet, so this is the end of the chain.</p>
        ) : (
          <>
            <label htmlFor={`${id}-add`}>Tools that accept {lastType === 'text' ? 'text' : `a ${lastType}`}</label>
            <div className="add-step">
              <select
                id={`${id}-add`}
                value={addable.some((t) => t.id === toAdd) ? toAdd : ''}
                onChange={(e) => {
                  setToAdd(e.target.value);
                  setAdded('');
                }}
              >
                <option value="">Choose a tool…</option>
                {addable.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <button type="button" className="primary" disabled={!addable.some((t) => t.id === toAdd)} onClick={addStep}>
                Add step
              </button>
            </div>
          </>
        )}
        <p role="status" className="muted add-status">
          {added}
        </p>
      </section>

      <section className="panel" aria-labelledby={`${id}-share-h`}>
          <h2 id={`${id}-share-h`}>Save and share</h2>
          {steps.length > 0 && (
            <>
          <div className="params">
            <div className="field">
              <label htmlFor={`${id}-name`}>Name</label>
              <input id={`${id}-name`} type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Untitled workflow" autoComplete="off" />
            </div>
          </div>
          <div className="field field-check">
            <input id={`${id}-share-input`} type="checkbox" checked={shareInput} onChange={(e) => setShareInput(e.target.checked)} />
            <label htmlFor={`${id}-share-input`}>Include the input text</label>
          </div>
          <div className="actions">
            <button type="button" className="primary" disabled={!loaded} onClick={() => void save(false)}>
              {saved ? 'Save changes' : 'Save to library'}
            </button>
            {saved && (
              <button type="button" onClick={() => void save(true)}>
                Save as new
              </button>
            )}
            <Link href={libraryPath()}>Your saved workflows</Link>
          </div>
          <p className="help">Saved workflows stay in this browser. Share links keep the workflow after “#”, which browsers never send to any server. Secret settings are always left out of both.</p>
          <div className="actions">
            <button type="button" onClick={share}>
              Copy share link
            </button>
            <button type="button" onClick={() => download('workflow.json', JSON.stringify(toDocument(steps, reg(), { ...(name.trim() ? { name: name.trim() } : {}), ...(shareInput ? { input } : {}) }), null, 2), 'application/json')}>
              Export as file
            </button>
          </div>
            </>
          )}
          <div className="actions">
            <button type="button" onClick={() => fileInput.current?.click()}>
              Import a file…
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importFile(file);
                e.target.value = '';
              }}
            />
          </div>
        </section>
    </article>
  );
}
