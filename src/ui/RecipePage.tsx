import { useId, useState } from 'react';
import { runIsolated } from '../core/isolate';
import { runSteps, type StepResult } from '../core/pipeline';
import type { CatalogueEntry } from '../core/registry';
import { encodeFragment, toDocument } from '../core/share';
import { fromText, jsonAsText } from '../tools/adapters';
import { Link } from './Link';
import { categoryTitle } from './meta';
import { catalogue, loadedTool } from './registry';
import { homePath, toolPath, workflowPath } from './router';
import { toggleFavourite, useLibrary } from './storage';
import { useLiveResult } from './useLiveResult';
import { ValueActions, ValueView } from './ValueView';

/** A recipe: a ready-made workflow with its own page. Its tools' definitions are loaded before it renders (App.tsx). */
export function RecipePage({ entry }: { entry: CatalogueEntry }) {
  const recipe = entry.recipe!;
  const [input, setInput] = useState('');
  const [showSteps, setShowSteps] = useState(false);
  const { library, loaded } = useLibrary();
  const favourite = library.favourites.includes(entry.id);
  const id = useId();
  const lookup = { get: (toolId: string) => loadedTool(toolId) };

  const state = useLiveResult<StepResult[]>(
    (signal) => (input === '' ? undefined : runSteps(input, recipe.steps, lookup, { signal, runner: runIsolated, adapters: { fromText, jsonAsText } })),
    [input],
  );
  const results = state.status === 'done' ? state.value : state.status === 'running' ? state.previous : undefined;
  const failedAt = results?.findIndex((r) => r.status === 'error') ?? -1;
  const last = results?.at(-1);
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
          <textarea id={`${id}-input`} className="input" rows={10} spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Paste or type ${recipe.inputLabel.toLowerCase()} here`} />
          <div className="actions">
            <button type="button" onClick={() => setInput(recipe.example)}>
              Try an example
            </button>
            {input !== '' && (
              <button type="button" onClick={() => setInput('')}>
                Clear
              </button>
            )}
          </div>
        </section>

        <section className="panel" aria-labelledby={`${id}-out`} aria-busy={state.status === 'running'}>
          <h2 id={`${id}-out`}>Result</h2>
          {state.status === 'error' ? (
            <p className="error" role="alert">
              {state.message}
            </p>
          ) : failedAt >= 0 ? (
            <p className="error" role="alert">
              Step {failedAt + 1} ({catalogue.get(recipe.steps[failedAt]!.tool)?.title}): {(results![failedAt] as { message: string }).message}
            </p>
          ) : last?.status === 'ok' ? (
            <>
              <ValueView value={last.result} label={`${entry.title} result`} />
              <ValueActions value={last.result} fileName={entry.slug} />
            </>
          ) : (
            <p className="muted">The result appears here as you type.</p>
          )}
        </section>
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
    </article>
  );
}
