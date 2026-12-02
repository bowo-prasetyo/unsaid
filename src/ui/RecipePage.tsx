import { useEffect, useId, useRef, useState } from 'react';
import { runIsolated } from '../core/isolate';
import { runSteps, type StepResult } from '../core/pipeline';
import type { CatalogueEntry } from '../core/registry';
import { encodeFragment, toDocument } from '../core/share';
import { fromText, jsonAsText } from '../tools/adapters';
import { MAX_INPUT, readDraft, useDraft } from './drafts';
import { Link } from './Link';
import { ResultJump } from './ResultJump';
import { useTextFile, useUndo } from './textInput';
import { UnsentLinkNote } from './sister';
import { categoryTitle } from './meta';
import { catalogue, loadedTool } from './registry';
import { homePath, toolPath, workflowPath } from './router';
import { toggleFavourite, useLibrary } from './storage';
import { RestoredNote } from './ToolPage';
import { useLiveResult } from './useLiveResult';
import { Announce, Failure, sendsToUnsent, ValueActions, ValueView } from './ValueView';
import { receiveFile, takeReceiveToken } from '../family/handoff';

/** A recipe: a ready-made workflow with its own page. Its tools' definitions are loaded before it renders (App.tsx). */
export function RecipePage({ entry }: { entry: CatalogueEntry }) {
  const recipe = entry.recipe!;
  const [input, setInput] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const { library, loaded } = useLibrary();
  const favourite = library.favourites.includes(entry.id);
  const id = useId();
  const lookup = { get: (toolId: string) => loadedTool(toolId) };
  const resultPanel = useRef<HTMLElement>(null);
  const inputBox = useRef<HTMLTextAreaElement>(null);
  const undo = useUndo(input, setInput, (v) => v === '');
  const textFile = useTextFile((text, name) => {
    undo.replacing(text, `Opened ${name}.`);
    setInput(text);
  });

  // A file handed over by Unsent ("Open in Unsaid"), asked for by the token in this page's address (src/family/handoff.ts).
  const takeFile = useRef(textFile);
  takeFile.current = textFile;
  useEffect(() => {
    const token = takeReceiveToken();
    if (!token) return;
    let live = true;
    void receiveFile('unsaid', token).then((file) => {
      if (!live) return;
      if (file) void takeFile.current.take(file);
      else takeFile.current.showError('The file couldn’t be brought over from Unsent (its tab may have been closed). Open it here instead.');
    });
    return () => {
      live = false;
    };
  }, []);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  // The input comes back after Back, another page or a reload, in this tab (drafts.ts).
  const [restored, setRestored] = useState<boolean | null>(null);
  useEffect(() => {
    const draft = readDraft(`recipe:${entry.id}`);
    const text = typeof draft === 'object' && draft !== null ? (draft as { input?: unknown }).input : undefined;
    if (typeof text === 'string' && text !== '') setInput(text);
    setRestored(typeof text === 'string' && text !== '');
  }, [entry.id]);
  useDraft(`recipe:${entry.id}`, input === '' || input.length > MAX_INPUT ? undefined : { input }, restored !== null);

  const state = useLiveResult<StepResult[]>(
    (signal) => (input === '' ? undefined : runSteps(input, recipe.steps, lookup, { signal, runner: runIsolated, adapters: { fromText, jsonAsText } })),
    [input],
    { failed: (r) => r.some((step) => step.status === 'error') },
  );
  const results = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;
  const failedAt = results?.findIndex((r) => r.status === 'error') ?? -1;
  const last = results?.at(-1);
  const finalOf = (r?: StepResult[]) => {
    const end = r?.at(-1);
    return end?.status === 'ok' ? end.result : undefined;
  };
  const previous = state.status === 'done' || state.status === 'error' ? finalOf(state.previous) : undefined;
  const failure =
    state.status === 'error'
      ? state.message
      : failedAt >= 0
        ? `Step ${failedAt + 1} (${catalogue.get(recipe.steps[failedAt]!.tool)?.title}): ${(results![failedAt] as { message: string }).message}`
        : null;
  const workflowLink = workflowPath(encodeFragment(toDocument(recipe.steps, lookup, { name: entry.title })));

  return (
    <article className="tool">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={homePath()}>All tools</Link> <span aria-hidden="true">›</span> {categoryTitle(entry.category)}
      </nav>
      <div className="title-row">
        <h1>
          {entry.title} <span className="badge">Workflow</span>
        </h1>
        <button type="button" className="favourite" aria-pressed={favourite} disabled={!loaded} onClick={() => void toggleFavourite(entry.id)}>
          <span aria-hidden="true">{favourite ? '★' : '☆'}</span> {favourite ? 'Favourite' : 'Add to favourites'}
        </button>
      </div>
      <p className="lead">{entry.summary}</p>

      <div className="workspace">
        <section className="panel" aria-labelledby={`${id}-in`}>
          <h2 id={`${id}-in`}>Input</h2>
          <label htmlFor={`${id}-input`} className="visually-hidden">
            {recipe.inputLabel}
          </label>
          <textarea
            ref={inputBox}
            id={`${id}-input`}
            className="input"
            rows={10}
            spellCheck={false}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Paste, type or drop ${recipe.inputLabel.toLowerCase()} here`}
            {...textFile.dropProps}
          />
          <div className="actions">
            <button
              type="button"
              onClick={() => {
                undo.replacing(recipe.example, 'Replaced with the example.');
                setInput(recipe.example);
              }}
            >
              Try an example
            </button>
            {textFile.openButton}
            {input !== '' && (
              <button
                type="button"
                onClick={() => {
                  undo.replacing('', 'Input cleared.');
                  setInput('');
                  inputBox.current?.focus();
                }}
              >
                Clear
              </button>
            )}
          </div>
          {undo.offer}
          {textFile.errorView}
          {restored && <RestoredNote onDone={() => setRestored(false)} deps={[input]} />}
        </section>

        <section ref={resultPanel} className="panel" aria-labelledby={`${id}-out`} aria-busy={state.status === 'running'}>
          <h2 ref={resultHeading} id={`${id}-out`} tabIndex={-1}>
            Result
          </h2>
          {failure !== null ? (
            <Failure message={failure} previous={previous} label={`${entry.title} result`} />
          ) : last?.status === 'ok' ? (
            <>
              <ValueView value={last.result} label={`${entry.title} result`} />
              <ValueActions value={last.result} fileName={entry.slug} unsent={sendsToUnsent(last.result, entry.category)} />
            </>
          ) : (
            <p className="muted">The result appears here as you type.</p>
          )}
          <Announce text={failure !== null ? `Error: ${failure}` : ''} />
        </section>
        <ResultJump panel={resultPanel} heading={resultHeading} active={failure !== null || last?.status === 'ok'} error={failure !== null} />
      </div>

      <section className="about" aria-labelledby={`${id}-how`}>
        <h2 id={`${id}-how`}>How it works</h2>
        <ol className="recipe-steps">
          {recipe.steps.map((s, i) => {
            const tool = catalogue.get(s.tool);
            const r = results?.[i];
            return (
              <li key={i}>
                {tool ? <Link href={toolPath(tool.slug)}>{tool.title}</Link> : s.tool}
                {tool && <span className="muted"> · {tool.summary}</span>}
                {showSteps && r?.status === 'ok' && (
                  <div className="step-result">
                    <ValueView value={r.result} label={`Result of step ${i + 1}`} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="actions">
          {results && (
            <button type="button" aria-pressed={showSteps} onClick={() => setShowSteps((v) => !v)}>
              {showSteps ? 'Hide' : 'Show'} each step’s result
            </button>
          )}
          <Link href={workflowLink}>Open in the workflow builder to change it</Link>
        </div>
        <h2>About this workflow</h2>
        <p>{recipe.about}</p>
      </section>
      <UnsentLinkNote slug={entry.slug} />
    </article>
  );
}
