import { tm } from '../i18n/messages';
import { useEffect, useId, useRef, useState } from 'react';
import { defaultParams, paramErrors } from '../core/params';
import { runIsolated } from '../core/isolate';
import { checkSteps, compatibleTools, isCheck, passesOn, runSteps, typeAfter as typeAfterSteps, type Step, type StepResult } from '../core/pipeline';
import { decodeFragment, encodeFragment, fromDocument, toDocument, WORKFLOW_FORMAT, WORKFLOW_VERSION, WorkflowFormatError, type WorkflowDocument } from '../core/share';
import { canFeed, type TypedValue, type ValueType } from '../core/types';
import { Link } from './Link';
import { ParamForm } from './ParamForm';
import { fromText, jsonAsText } from '../tools/adapters';
import { getRegistry } from './registry';

/** The full registry: pages.ts loads every category before this page renders. */
const reg = getRegistry;
import { downloadText as download } from './download';
import { MAX_INPUT, readDraft, useDraft } from './drafts';
import { RestoredNote } from './ToolPage';
import { useTextFile, useUndo } from './textInput';
import { libraryPath, toolPath, workflowPath } from './router';
import { saveWorkflow, useLibrary } from './storage';
import { useLiveResult } from './useLiveResult';
import { Announce, Failure, sendsToUnsent, ValueActions, ValueView } from './ValueView';
import { useT } from '../i18n/i18n';
import { toolSummary, toolTitle, typeName } from '../i18n/toolText';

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

// The examples' names are messages (tm), as a loaded example's name becomes the workflow's.
const EXAMPLES: { name: () => string; input: string; steps: [string, Step['params']?][] }[] = [
  {
    name: () => tm('workflowExamples.jsonCsv', 'JSON → CSV'),
    input: '[\n  {"id": "00123", "name": "Ada", "score": 98.50},\n  {"id": "00124", "name": "Grace; Hopper", "score": 12345678901234567890}\n]',
    steps: [['data.json-to-table'], ['data.table-to-csv']],
  },
  {
    name: () => tm('workflowExamples.csvJson', 'CSV → JSON'),
    input: 'id;name;active\n00123;Ada;true\n00124;Grace;false',
    steps: [['data.csv-to-table'], ['data.table-to-json']],
  },
  {
    name: () => tm('workflowExamples.checkedCsvJson', 'Check CSV, then JSON'),
    input: 'id,name,city\n00123,Ada,"London, UK"\n00124,Grace,New York',
    steps: [['data.csv-validate'], ['data.csv-to-table'], ['data.table-to-json']],
  },
  {
    name: () => tm('workflowExamples.emails', 'Emails in text → CSV'),
    input: 'Contact ada@example.com or grace@example.org before 2026-12-31.',
    steps: [['developer.regex'], ['data.table-to-csv']],
  },
];

/** The type flowing out of step `i` (or into the first step when i = -1), when the chain up to it is valid. */
const typeAfter = (steps: readonly Step[], i: number): ValueType => typeAfterSteps(steps, i, reg());

/** Everything the builder holds: what a draft keeps, and what Undo brings back. */
interface Snapshot {
  steps: Step[];
  input: string;
  name: string;
  savedId?: string;
  /** Keep the input with the workflow when saving it to the library. */
  saveInput: boolean;
  /** Put the input in share links and exported files. Separate from saving: sharing it is a different decision. */
  shareInput: boolean;
  /** Changed since it was opened, loaded or last saved. */
  dirty: boolean;
}

const EMPTY: Snapshot = { steps: [], input: '', name: '', saveInput: false, shareInput: false, dirty: false };

const fromDoc = (doc: WorkflowDocument, savedId?: string): Snapshot => ({
  steps: doc.steps,
  input: doc.input ?? '',
  name: doc.name ?? '',
  ...(savedId ? { savedId } : {}),
  // A saved workflow with its input saves it again; sharing it on is never assumed.
  saveInput: doc.input !== undefined,
  shareInput: false,
  dirty: false,
});

/** Work that leaving or replacing would lose: changes that are not in the library. */
const unsaved = (s: Snapshot) => s.dirty && (s.steps.length > 0 || s.input !== '');

/** The draft as stored: secret settings left out, a very large input not kept (drafts.ts). */
function toDraft(s: Snapshot): unknown {
  if (s.steps.length === 0 && s.input === '' && s.name === '') return undefined;
  return { ...s, steps: toDocument(s.steps, reg()).steps, input: s.input.length > MAX_INPUT ? '' : s.input };
}

/** Read the draft back, checking it like a workflow file: unknown tools are kept, settings are sanitised. */
function readWorkflowDraft(): Snapshot | undefined {
  const raw = readDraft('workflow');
  if (typeof raw !== 'object' || raw === null) return undefined;
  const d = raw as Record<string, unknown>;
  try {
    const doc = fromDocument({ format: WORKFLOW_FORMAT, version: WORKFLOW_VERSION, steps: d.steps }, reg());
    return {
      steps: doc.steps,
      input: typeof d.input === 'string' ? d.input : '',
      name: typeof d.name === 'string' ? d.name.slice(0, 200) : '',
      ...(typeof d.savedId === 'string' ? { savedId: d.savedId } : {}),
      // Drafts from before the two were separate had one setting for both.
      saveInput: typeof d.saveInput === 'boolean' ? d.saveInput : d.shareInput === true,
      shareInput: d.shareInput === true,
      dirty: d.dirty === true,
    };
  } catch {
    return undefined;
  }
}

const titleOf = (id: string) => {
  const tool = reg().get(id);
  return tool ? toolTitle(tool) : id;
};

export function WorkflowPage() {
  const t = useT();
  const [input, setInput] = useState('');
  const [steps, setSteps] = useState<EditorStep[]>([]);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [saveInput, setSaveInput] = useState(false);
  const [shareInput, setShareInput] = useState(false);
  const [name, setName] = useState('');
  const [savedId, setSavedId] = useState<string | undefined>();
  const [dirty, setDirty] = useState(false);
  /** What the last load replaced while it had unsaved changes, for Undo. */
  const [replaced, setReplaced] = useState<Snapshot | null>(null);
  /** null until the draft has been read after hydration; true when it brought work back. */
  const [restored, setRestored] = useState<boolean | null>(null);
  const { library, loaded } = useLibrary();
  const saved = savedId ? library.workflows.find((w) => w.id === savedId) : undefined;
  const fileInput = useRef<HTMLInputElement>(null);
  const id = useId();

  const current: Snapshot = { steps: steps.map(({ tool, params }) => ({ tool, params })), input, name, ...(savedId ? { savedId } : {}), saveInput, shareInput, dirty };
  const latest = useRef(current);
  latest.current = current;

  const apply = (snap: Snapshot) => {
    setSteps(snap.steps.map((s) => editorStep(s.tool, s.params)));
    setInput(snap.input);
    setName(snap.name);
    setSavedId(snap.savedId);
    setSaveInput(snap.saveInput);
    setShareInput(snap.shareInput);
    setDirty(snap.dirty);
    setRestored(false);
  };
  /** Open something else in the builder. Unsaved changes it replaces can be brought back with Undo. */
  const replaceWith = (snap: Snapshot) => {
    setReplaced(unsaved(latest.current) ? latest.current : null);
    apply(snap);
  };

  const started = useRef(false);
  // A shared workflow arrives in the URL fragment; otherwise this tab's draft comes back.
  // Read after hydration, so the pre-rendered page matches.
  useEffect(() => {
    const fromHash = (): Snapshot | null => {
      try {
        const doc = decodeFragment(window.location.hash, reg());
        if (!doc) return null;
        // Opened from the library: saving again updates that workflow.
        const savedMatch = /[#&]saved=([^&]+)/.exec(window.location.hash);
        // The draft takes over from here, so a reload keeps later changes instead of reopening the link.
        window.history.replaceState(window.history.state, '', workflowPath());
        setMessage(null);
        return fromDoc(doc, savedMatch ? decodeURIComponent(savedMatch[1]!) : undefined);
      } catch (error) {
        setMessage({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
        return null;
      }
    };
    // Once per page: fromHash removes the fragment, so a second run (React's StrictMode) would read the draft instead.
    if (!started.current) {
      started.current = true;
      const draft = readWorkflowDraft();
      const opened = fromHash();
      if (opened) {
        setReplaced(draft && unsaved(draft) ? draft : null);
        apply(opened);
      } else if (draft) {
        apply(draft);
        setRestored(true);
      } else setRestored(false);
    }

    const onHash = () => {
      const next = fromHash();
      if (next) replaceWith(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useDraft('workflow', toDraft(current), restored !== null);

  // Closing or reloading the tab asks first while there are unsaved changes. Moving to another
  // page of the app does not ask: the draft brings the work back on return.
  // One listener for the page's life, asking about the state as it is at that moment: adding and
  // removing it as the state changed (in an effect, which runs after paint) left a moment after
  // "Saved" showed in which closing still asked.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!unsaved(latest.current)) return;
      e.preventDefault();
      e.returnValue = ''; // Older browsers need this to show the prompt.
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const checks = checkSteps(steps, reg());
  const paramProblems = steps.map((s) => {
    const tool = reg().get(s.tool);
    return tool ? paramErrors(tool.params, s.params, tool.id) : {};
  });
  const runnable = steps.length > 0 && checks.every((c) => c === null) && paramProblems.every((p) => Object.keys(p).length === 0);
  const needsInput = reg().get(steps[0]?.tool ?? '')?.input !== null;

  const state = useLiveResult<StepResult[]>(
    (signal) => (runnable && (!needsInput || input !== '') ? runSteps(input, steps, reg(), { signal, runner: runIsolated, adapters: { fromText, jsonAsText } }) : undefined),
    [input, steps, runnable, needsInput],
    { failed: (r) => r.some((step) => step.status === 'error') },
  );
  const results = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;
  // Each step's last good result, shown under its error. Keyed by step and tool, so a step that
  // changed tool never shows another tool's result. A finished run matches the current steps.
  const lastGood = useRef(new Map<string, TypedValue>());
  if (state.status === 'done') {
    state.value.forEach((r, i) => {
      if (r.status === 'ok' && steps[i]) lastGood.current.set(`${steps[i].key}:${steps[i].tool}`, r.result);
    });
  }
  const firstFailure = results?.findIndex((r) => r.status === 'error') ?? -1;

  /** Every change the user makes goes through here, so the builder knows there is something to save. */
  const edit = (change: (s: EditorStep[]) => EditorStep[]) => {
    setSteps(change);
    setDirty(true);
  };
  const update = (i: number, change: Partial<Step>) => edit((s) => s.map((step, j) => (j === i ? { ...step, ...change } : step)));
  const changeTool = (i: number, tool: string) =>
    edit((s) =>
      s.map((step, j) => {
        if (j !== i || step.tool === tool) return step;
        const earlier = { ...step.earlier, [step.tool]: step.params };
        return { ...step, tool, params: earlier[tool] ?? defaultParams(reg().get(tool)?.params ?? []), earlier };
      }),
    );
  const [toAdd, setToAdd] = useState('');
  const [added, setAdded] = useState('');
  const [where, setWhere] = useState<number | 'end'>('end');
  const addStep = () => {
    const tool = reg().get(toAdd);
    if (!tool) return;
    const index = where === 'end' || where > steps.length ? steps.length : where;
    edit((s) => [...s.slice(0, index), editorStep(tool.id), ...s.slice(index)]);
    setAdded(index < steps.length ? tm('workflow.addedBetween', 'Added step {{n}}: {{tool}}. The steps after it moved down one.', { n: index + 1, tool: toolTitle(tool) }) : tm('workflow.added', 'Added step {{n}}: {{tool}}.', { n: index + 1, tool: toolTitle(tool) }));
    setToAdd('');
    setWhere('end');
  };
  const move = (i: number, by: -1 | 1) =>
    edit((s) => {
      const next = [...s];
      [next[i], next[i + by]] = [next[i + by]!, next[i]!];
      return next;
    });
  const remove = (i: number) => edit((s) => s.filter((_, j) => j !== i));
  const undoInput = useUndo(input, (v) => {
    setInput(v);
    setDirty(true);
  }, (v) => v === '');
  const textFile = useTextFile((text, name) => {
    undoInput.replacing(text, t('toolPage.opened', { name }));
    setInput(text);
    setDirty(true);
  });

  const loadExample = (ex: (typeof EXAMPLES)[number]) => {
    replaceWith({
      steps: ex.steps.map(([tool, params]) => ({ tool, params: { ...defaultParams(reg().get(tool)!.params), ...params } })),
      input: ex.input,
      name: ex.name(),
      saveInput: false,
      shareInput: false,
      dirty: false,
    });
    setMessage(null);
  };

  const share = async () => {
    const fragment = encodeFragment(toDocument(steps, reg(), shareInput ? { input } : {}));
    const url = new URL(workflowPath(fragment), window.location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      setMessage({ kind: 'info', text: tm('workflow.linkCopied', 'Link copied. Everything is inside the link itself; nothing was uploaded.') });
    } catch {
      window.history.replaceState(window.history.state, '', url);
      setMessage({ kind: 'info', text: tm('workflow.linkInAddress', 'The link is now in the address bar: copy it from there.') });
    }
  };

  const importFile = async (file: File) => {
    try {
      const doc = fromDocument(JSON.parse(await file.text()), reg());
      replaceWith(fromDoc(doc));
      setMessage({ kind: 'info', text: tm('workflow.imported', 'Imported {{name}}.', { name: doc.name ?? file.name }) });
    } catch (error) {
      setMessage({ kind: 'error', text: error instanceof WorkflowFormatError ? error.message : tm('workflow.notWorkflow', 'Could not read {{name}}: it is not a workflow file.', { name: file.name }) });
    }
  };

  const save = async (asNew: boolean) => {
    const finalName = name.trim() || tm('workflow.untitled', 'Untitled workflow');
    const id = await saveWorkflow(finalName, toDocument(steps, reg(), { name: finalName, ...(saveInput ? { input } : {}) }), asNew ? undefined : savedId);
    setSavedId(id);
    setName(finalName);
    setDirty(false);
    setReplaced(null);
    setMessage({ kind: 'info', text: tm('workflow.saved', 'Saved “{{name}}” in your library, in this browser.', { name: finalName }) });
  };

  // Where a new step goes: at the end by default, or between two steps, or first.
  const at = where === 'end' || where > steps.length ? steps.length : where;
  const lastType = typeAfter(steps, at - 1);
  const following = steps[at] ? reg().get(steps[at].tool) : undefined;
  // A step put in between must take what comes before it and give what the next step takes.
  const addable = compatibleTools(reg(), lastType, at === 0).filter((t) => !following || (following.input !== null && canFeed(passesOn(t, lastType, at === 0), following.input)));

  return (
    <article className="workflow">
      <h1>{tm('workflow.title', 'Workflow builder')}</h1>
      <p className="lead">{tm('workflow.lead', 'Chain tools together. Each step works on the previous step’s result, and every result updates as you type.')}</p>

      <div className="actions">
        {steps.length > 0 || input !== '' || name !== '' ? (
          <>
            <button
              type="button"
              onClick={() => {
                replaceWith(EMPTY);
                setMessage(null);
              }}
            >
              {tm('workflow.new', 'New workflow')}
            </button>
            <span className="muted">{tm('workflow.orExample', 'or start from an example:')}</span>
          </>
        ) : (
          <span className="muted">{tm('workflow.examplesLabel', 'Examples:')}</span>
        )}
        {EXAMPLES.map((ex, i) => (
          <button key={i} type="button" onClick={() => loadExample(ex)}>
            {ex.name()}
          </button>
        ))}
      </div>

      {restored && <RestoredNote onDone={() => setRestored(false)} deps={[steps, input, name, saveInput, shareInput]} />}
      {replaced && (
        <p className="info" role="status">
          {replaced.name ? tm('workflow.replacedNamed', 'Your unsaved changes to “{{name}}” were replaced.', { name: replaced.name }) : tm('workflow.replaced', 'Your unsaved workflow was replaced.')}{' '}
          <button type="button" onClick={() => replaceWith(replaced)}>
            {t('textInput.undo')}
          </button>
        </p>
      )}

      {message && (
        <p className={message.kind === 'error' ? 'error' : 'info'} role={message.kind === 'error' ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      {(steps.length === 0 || needsInput) && (
        <section className="panel" aria-labelledby={`${id}-input-h`}>
          <h2 id={`${id}-input-h`}>{t('toolPage.input')}</h2>
          <label htmlFor={`${id}-input`} className="visually-hidden">
            {tm('workflow.inputLabel', 'Workflow input')}
          </label>
          <textarea
            id={`${id}-input`}
            className="input"
            rows={8}
            spellCheck={false}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setDirty(true);
            }}
            placeholder={t('toolPage.placeholder')}
            {...textFile.dropProps}
          />
          <div className="actions">{textFile.openButton}</div>
          {undoInput.offer}
          {textFile.errorView}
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
                <h2 id={`${prefix}-h`}>{tm('workflow.step', 'Step {{n}}', { n: i + 1 })}</h2>
                <label htmlFor={`${prefix}-tool`} className="visually-hidden">
                  {tm('workflow.toolFor', 'Tool for step {{n}}', { n: i + 1 })}
                </label>
                <select
                  id={`${prefix}-tool`}
                  value={step.tool}
                  onChange={(e) => changeTool(i, e.target.value)}
                >
                  {!choices.some((c) => c.id === step.tool) && <option value={step.tool}>{tm('workflow.doesNotFit', '{{tool}} (does not fit here)', { tool: titleOf(step.tool) })}</option>}
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {toolTitle(c)}
                    </option>
                  ))}
                </select>
                <div className="step-buttons">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tm('workflow.moveUp', 'Move step {{n}} up', { n: i + 1 })}>
                    ↑
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label={tm('workflow.moveDown', 'Move step {{n}} down', { n: i + 1 })}>
                    ↓
                  </button>
                  <button type="button" onClick={() => remove(i)} aria-label={tm('workflow.removeStep', 'Remove step {{n}}', { n: i + 1 })}>
                    {tm('library.remove', 'Remove')}
                  </button>
                </div>
              </div>
              {tool && (
                <p className="muted">
                  {toolSummary(tool)} <Link href={toolPath(tool.slug)}>{tm('workflow.openTool', 'Open tool')}</Link>
                </p>
              )}
              {tool && isCheck(tool) && i < steps.length - 1 && (
                <p className="muted">{tm('workflow.checkNote', 'A check: the next step gets this step’s input unchanged if it is valid, and the workflow stops here if it is not.')}</p>
              )}
              {checks[i] && (
                <p className="error" role="alert">
                  {checks[i]}
                </p>
              )}
              {tool && <ParamForm idPrefix={prefix} toolId={tool.id} defs={tool.params} values={step.params} errors={paramProblems[i]!} onChange={(params) => update(i, { params })} />}
              {result?.status === 'ok' && (
                <div className="step-result">
                  <h3 className="visually-hidden">{t('recipe.stepResult', { n: i + 1 })}</h3>
                  {result.verdict && (
                    <p className="verdict">
                      <span aria-hidden="true">✓ </span>
                      {result.verdict.text}
                    </p>
                  )}
                  <ValueView value={result.result} label={t('recipe.stepResult', { n: i + 1 })} />
                  <ValueActions value={result.result} fileName={`step-${i + 1}-${tool?.slug ?? 'result'}`} unsent={sendsToUnsent(result.result, tool?.category)} />
                </div>
              )}
              {result?.status === 'error' && (
                <Failure message={result.message} report={result.report} previous={lastGood.current.get(`${step.key}:${step.tool}`)} label={t('recipe.stepResult', { n: i + 1 })} />
              )}
              {result?.status === 'skipped' && <p className="muted">{tm('workflow.waiting', 'Waiting for the steps above.')}</p>}
            </li>
          );
        })}
      </ol>
      <Announce text={firstFailure >= 0 ? tm('workflow.errorIn', 'Error in step {{n}}: {{message}}', { n: firstFailure + 1, message: (results![firstFailure] as { message: string }).message }) : ''} />

      <section className="panel" aria-labelledby={`${id}-add-h`}>
        <h2 id={`${id}-add-h`}>{steps.length === 0 ? tm('workflow.addFirst', 'Add the first step') : tm('workflow.addStepHeading', 'Add a step')}</h2>
        {steps.length > 0 && (
          <div className="params add-where">
            <div className="field">
              <label htmlFor={`${id}-where`}>{tm('workflow.where', 'Where')}</label>
              <select
                id={`${id}-where`}
                value={String(where === 'end' || where >= steps.length ? 'end' : where)}
                onChange={(e) => {
                  setWhere(e.target.value === 'end' ? 'end' : Number(e.target.value));
                  setAdded('');
                }}
              >
                <option value="end">{tm('workflow.atEnd', 'At the end')}</option>
                <option value="0">{tm('workflow.atStart', 'At the start, before step 1')}</option>
                {steps.slice(1).map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {tm('workflow.between', 'Between step {{a}} and step {{b}}', { a: i + 1, b: i + 2 })}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {addable.length === 0 ? (
          <p className="muted">
            {at === steps.length
              ? tm('workflow.endOfChain', 'No tool takes {{type}} as input yet, so this is the end of the chain.', { type: typeName(lastType) })
              : at === 0
                ? tm('workflow.noneFirst', 'No tool fits before step 1.')
                : tm('workflow.noneBetween', 'No tool fits between step {{a}} and step {{b}}: it would have to take {{type}} and give what step {{b}} takes.', { a: at, b: at + 1, type: typeName(lastType) })}
          </p>
        ) : (
          <>
            <label htmlFor={`${id}-add`}>{tm('workflow.accepting', 'Tools that accept {{type}}', { type: typeName(lastType) })}</label>
            <div className="add-step">
              <select
                id={`${id}-add`}
                value={addable.some((c) => c.id === toAdd) ? toAdd : ''}
                onChange={(e) => {
                  setToAdd(e.target.value);
                  setAdded('');
                }}
              >
                <option value="">{tm('workflow.chooseTool', 'Choose a tool…')}</option>
                {addable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {toolTitle(c)}
                  </option>
                ))}
              </select>
              <button type="button" className="primary" disabled={!addable.some((c) => c.id === toAdd)} onClick={addStep}>
                {tm('workflow.addStep', 'Add step')}
              </button>
            </div>
          </>
        )}
        <p role="status" className="muted add-status">
          {added}
        </p>
      </section>

      <section className="panel" aria-labelledby={`${id}-share-h`}>
          <h2 id={`${id}-share-h`}>{tm('workflow.saveShare', 'Save and share')}</h2>
          {steps.length > 0 && (
            <>
          <div className="params">
            <div className="field">
              <label htmlFor={`${id}-name`}>{tm('workflow.name', 'Name')}</label>
              <input id={`${id}-name`} type="text" value={name} onChange={(e) => {
                setName(e.target.value);
                setDirty(true);
              }} placeholder={tm('workflow.untitled', 'Untitled workflow')} autoComplete="off" />
            </div>
          </div>
          <div className="field field-check">
            <input
              id={`${id}-save-input`}
              type="checkbox"
              checked={saveInput}
              onChange={(e) => {
                setSaveInput(e.target.checked);
                setDirty(true);
              }}
            />
            <label htmlFor={`${id}-save-input`}>{tm('workflow.saveInput', 'Save the input with it')}</label>
          </div>
          <div className="actions">
            <button type="button" className="primary" disabled={!loaded} onClick={() => void save(false)}>
              {saved ? tm('workflow.saveChanges', 'Save changes') : tm('workflow.saveLibrary', 'Save to library')}
            </button>
            {saved && (
              <button type="button" onClick={() => void save(true)}>
                {tm('workflow.saveNew', 'Save as new')}
              </button>
            )}
            <Link href={libraryPath()}>{tm('workflow.yourSaved', 'Your saved workflows')}</Link>
          </div>
          <p className="help">{tm('workflow.stayHere', 'Saved workflows stay in this browser.')}</p>
          <h3 className="share-heading">{tm('workflow.share', 'Share')}</h3>
          <div className="field field-check">
            <input id={`${id}-share-input`} type="checkbox" checked={shareInput} onChange={(e) => setShareInput(e.target.checked)} />
            <label htmlFor={`${id}-share-input`}>{tm('workflow.shareInput', 'Include the input in the link and the file')}</label>
          </div>
          <p className="help">{tm('workflow.shareHelp', 'Share links keep the workflow after “#”, which browsers never send to any server. Secret settings are always left out of links, files and saved workflows.')}</p>
          <div className="actions">
            <button type="button" onClick={share}>
              {tm('workflow.copyLink', 'Copy share link')}
            </button>
            <button type="button" onClick={() => download('workflow.json', JSON.stringify(toDocument(steps, reg(), { ...(name.trim() ? { name: name.trim() } : {}), ...(shareInput ? { input } : {}) }), null, 2), 'application/json')}>
              {tm('workflow.export', 'Export as file')}
            </button>
          </div>
            </>
          )}
          <div className="actions">
            <button type="button" onClick={() => fileInput.current?.click()}>
              {tm('library.import', 'Import a file…')}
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
